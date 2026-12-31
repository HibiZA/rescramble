import { canvas, ctx, viewBounds } from './canvas.js';
import { pressed, endInputFrame, taps, touch, pointer, clearQueued } from './input.js';
import { createPlayer, SHIPS } from './entities.js';
import { createWorld, startRun, nextLandscape, finishOffer, countPicks, offerBonus } from './level.js';
import { resetPhysicsState } from './physics.js';
import { clearEffects, updateEffects } from './effects.js';
import { stepWorld } from './sim.js';
import { rollUpgrades, applyUpgrade, cardsLeft, UPGRADE_BY_ID } from './upgrades.js';
import { loadProgress, updateProgress, addSalvage, buySkill, changeProgress, loadPure, savePure, loadThreat, saveThreat, maxThreat, loadName, saveName } from './progress.js';
import { saveRun, loadRun, clearRun, holdsRun, strangeRun } from './savedrun.js';
import { SKILL_BY_ID, applySkill, skillSet, canBuy, wallet, prices } from './skills.js';
import { rollRoutes, addRoute } from './routes.js';
import { VISITORS, rollVisitor, dealOpen } from './visitors.js';
import { RUN, THREAT } from './gameconfig.js';
import { GameScene } from './gfx/scene.js';
import * as ui from './ui.js';
import * as bay from './ui-hangar.js';
import {
  sfxMenuSelect, sfxUpgrade, sfxDenied, sfxSkill, sfxRepair, sfxReroll, sfxRoute, sfxLaunch, sfxVictory, sfxVisitor, sfxCurse, setHangar, setEngine, setBiome, resumeAudio, startMusic, stopMusic, setMusicIntensity, setMuted, setVolumes, isMuted,
} from './audio.js';
import { submitScore, fetchScores, requestToken } from './leaderboard.js';
import { account } from './storage.js';
import { cloudStatus, watchCloud, syncNow, flushCloud, wasRunTaken } from './cloud.js';
import { openAccount } from './ui-account.js';
import { openSettings } from './ui-settings.js';
import { windowOpen } from './dialog.js';
import { settings, change, onSetting } from './settings.js';
import { checkVersion, updateReady, loadUpdate } from './version.js';

const TICK = 1000 / 60;     // fixed 60hz physics
const LAUNCH_TIME = 0.9;    // seconds from the pad to the open sky
const showFps = new URLSearchParams(location.search).has('fps');

let scene = null;
let state = 'menu';         // menu, playing, upgrade, victory, hangar, launch, tree, paused, help, gameover, name, scores
let helpFrom = 'menu';
let helpPage = 0;
let coopMode = false;
let players = [];
let world = null;
let startTimer = 0;
let deathTimer = -1;
let slowMo = 1;
let accumulator = 0;
let lastFrame = performance.now();
let time = 0;               // seconds, for UI animation
let stateAge = 0;           // seconds since the state changed
let fps = 0, fpsFrames = 0, fpsLast = performance.now();

let progress = loadProgress();
let selectedShip = 0;
let shipSwap = 1;           // seconds since the menu ship changed
let offers = [];
let offerIndex = 1;
let offerFrom = 'playing';  // where the card pick returns to
let pure = loadPure();      // next run without the skill tree
let threat = loadThreat(progress); // how hard the next run is, opened by winning
let saved = null;           // run waiting in the hangar, shown on the menu
let stay = null;            // this hangar stop: { routes, dealt }
let routeIndex = 0;
let treeFrom = 'menu';
let treeSkill = 'headStart';
let treePage = 0;           // 0 the tree, 1 ship skills
let dealIndex = 0;
let deals = [];             // what the visitor offers
let dealResult = '';        // what came of it
let scrapArmed = -9;       // when the first press on 'scrap this run' came
let bought = null;          // last skill bought, for the flash
let run = null;             // summary of the finished run
let nameInput = '';
let menuScores = [];
let boardScores = [];
let boardStatus = 'idle';
let boardMode = 'skills';

let menuNote = { text: '', at: -99 }; // said once on the menu
const tell = (text) => { menuNote = { text, at: time }; };

function setState(next) {
  if (next === 'menu') { saved = loadRun(); checkVersion(); } // either may have changed since the menu was last open
  state = next; stateAge = 0;
}
const modeName = (isPure) => isPure ? 'pure' : 'skills';
function refreshMenuScores() {
  const mode = modeName(pure);
  return fetchScores(mode).then(s => { if (mode === modeName(pure)) menuScores = s || []; });
}
const unlocked = () => progress.unlockedShips.includes(selectedShip);

function startGame(coop) {
  bankSalvage(); // from a run given up halfway
  if (strangeRun()) { goToMenu(); tell('A run from your other device is waiting in the hangar.'); return; }
  clearRun();
  saved = null;
  progress = loadProgress();
  resetPhysicsState();
  clearEffects();
  requestToken(); // session token for the leaderboard
  coopMode = coop;
  players = [createPlayer(0, coop ? 160 : 226, 130, selectedShip)];
  if (coop) players.push(createPlayer(1, 292, 130, 0));
  world = createWorld({ skills: skillSet(progress.skills), pure, threat });
  world.owner = account();
  startRun(world, players);
  takeOff();
}

// Into the canyon, from the menu or out of the hangar
function takeOff() {
  scene.enterLandscape(world.route.landscape);
  deathTimer = -1;
  slowMo = 1;
  accumulator = 0;
  startTimer = 60;
  setHangar(false);
  startMusic();
  setMusicIntensity(1);
  setState('playing');
}

// Salvage is yours the moment you pick it up. This writes it down.
function bankSalvage() {
  if (!world || world.salvage === world.banked) return;
  // To whoever was flying, even if somebody else has signed in from another tab since
  addSalvage(world.salvage - world.banked, world.owner);
  progress = loadProgress();
  world.banked = world.salvage;
}
// Not the same pilot any more: this run ends here, its salvage goes to its owner
function pilotLeft() {
  if (!world || (world.owner ? world.owner.id : '') === (account() ? account().id : '')) return false;
  goToMenu();
  return true;
}
window.addEventListener('pagehide', () => { bankSalvage(); flushCloud(); });
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  bankSalvage();
  flushCloud();
  if (state === 'playing' && deathTimer < 0) setState('paused'); // a call, another app, another tab
});

// Something came in from the server, or somebody signed in or out
watchCloud((fresh) => {
  if (!fresh || pilotLeft()) return;
  progress = loadProgress();
  threat = Math.min(threat, maxThreat(progress));
  if (state === 'menu') saved = loadRun();
});

function spend(amount) {
  world.spent += amount;
  progress = addSalvage(-amount);
}

// ── Hangar ──
function landscapeCleared() {
  bankSalvage();
  clearEffects();
  for (const p of players) if (!p.alive) { p.alive = true; p.lives = 1; } // the crew pulls a lost wingmate out
  const cleared = world.sector + 1;
  if (cleared !== RUN.landscapes) { enterHangar(); return; }
  world.won = true;
  world.salvage += RUN.winSalvage;
  bankSalvage();
  players.find(p => p.alive).score += RUN.winScore;
  progress = changeProgress(p => { p.wins++; p.bestLandscape = Math.max(p.bestLandscape, cleared); });
  run = { score: totalScore(), cleared, visited: world.visited, wins: progress.wins, bonus: RUN.winSalvage, harder: progress.wins <= THREAT.max && !world.pure };
  hangarSound();
  sfxVictory();
  stay = { routes: rollRoutes(world), dealt: false, visitor: rollVisitor(world, players) };
  keepRun(true); // a win is safe even if the window closes now
  setState('victory');
}

function enterHangar() {
  stay = { routes: rollRoutes(world), dealt: false, visitor: rollVisitor(world, players) };
  routeIndex = 0;
  hangarSound();
  keepRun(true);
  setState('hangar');
}
function hangarSound() {
  startMusic();
  setMusicIntensity(0);
  setBiome(world.route.landscape);
  setHangar(true);
}
const keepRun = (fresh) => {
  // Somebody else's run came in while this one was in the air. There is one hangar: theirs is closed, and counted.
  const other = fresh ? strangeRun() : null;
  if (other && other.id !== opened) progress = updateProgress(other.players, other.world).progress;
  saveRun({ world, players, coop: coopMode, hangar: stay }, fresh);
};
let opened = ''; // the saved run that was continued last, it is ours to replace
// Another tab has opened this run since: it lives there now
function stillOurs() {
  if (holdsRun()) return true;
  sfxDenied();
  goToMenu();
  tell('That run is open on another device or in another tab.');
  return false;
}
function repair() {
  if (!stillOurs()) return;
  const p = players.filter(o => o.alive && o.lives < o.maxLives).sort((a, b) => a.lives - b.lives)[0], cost = prices(world).repair;
  if (!p || wallet(world, progress) < cost) { sfxDenied(); return; }
  spend(cost);
  p.lives++;
  world.repairs++;
  sfxRepair();
  keepRun();
}

function buyCard() {
  if (!stillOurs()) return;
  const cost = prices(world).dealer;
  if (!world.skills.dealer || stay.dealt || !cardsLeft(world) || wallet(world, progress) < cost) { sfxDenied(); return; }
  spend(cost);
  stay.dealt = true;
  offerBonus(world);
  openOffer('hangar');
}

// ── Visitors ──
const guest = () => stay.visitor && !stay.visitor.done ? VISITORS[stay.visitor.id] : null;

function meetVisitor() {
  deals = guest().deals({
    world, players, stay, luck: stay.visitor.luck, ahead: world.sector + 2, lead: players.find(p => p.alive),
    wallet: () => wallet(world, progress), pay: spend,
    gain: (n) => { world.salvage += n; bankSalvage(); },
    offer: () => { offerBonus(world); openOffer('hangar'); },
  });
  dealIndex = 0;
  dealResult = '';
  sfxVisitor();
  setState('visitor');
}

function takeDeal(i) {
  if (!stillOurs()) return;
  const deal = deals[i];
  if (!dealOpen(deal, wallet(world, progress))) { sfxDenied(); return; }
  stay.visitor.done = true;
  setState('hangar'); // a deal may open a card pick from here
  dealResult = deal.take() || '';
  if (deal.bad) sfxCurse(); else sfxMenuSelect();
  keepRun();
  if (dealResult) setState('visitor');
}

function turnBack() {
  sfxDenied();
  goToMenu();
  tell('Another device is already flying that run.');
}
let departure = 'clear'; // clear, asking the server, or taken: another device is already flying this run
function launch() {
  if (!stillOurs()) return;
  clearRun();
  if (account()) {
    departure = 'asking';
    wasRunTaken();
    const flight = world;
    syncNow().then(() => {
      departure = wasRunTaken() ? 'taken' : 'clear';
      // The answer came after take-off: better a short flight than the same run twice
      if (departure === 'taken' && world === flight && state !== 'launch') turnBack();
    });
  } else departure = 'clear';
  sfxLaunch();
  setState('launch');
}

function leaveHangar() {
  resetPhysicsState(world.ticks);
  clearEffects();
  nextLandscape(world, players, stay.routes[routeIndex]);
  takeOff();
}

// Back to a run that was left in the hangar
function continueRun() {
  saved = loadRun(); // as it is now, not as it was when the menu opened
  if (!saved) { sfxDenied(); return; }
  opened = saved.id;
  ({ world, players, coop: coopMode, hangar: stay } = saved);
  saved = null;
  routeIndex = 0;
  progress = loadProgress();
  // Retry after this run means this ship and these rules again
  world.owner = account();
  selectedShip = players[0].shipType || 0;
  pure = world.pure;
  if (!pure) threat = Math.min(world.threat, maxThreat(progress));
  if (!world.pure) for (const id of progress.skills) if (!world.skills[id]) applySkill(id, world, players); // bought from the menu since
  addRoute(world, stay);
  hangarSound();
  keepRun(true);
  syncNow(); // so other devices know it is being flown here
  setState('hangar');
  if (stay.offer) { offerBonus(world); openOffer('hangar', stay.offer); } // paid for, not picked yet
}

// Giving up the saved run takes two presses, and what it achieved still counts
function scrapSaved() {
  sfxMenuSelect();
  if (time - scrapArmed > 4) { scrapArmed = time; return; }
  scrapArmed = -9;
  saved = loadRun();
  if (saved) { progress = updateProgress(saved.players, saved.world).progress; clearRun(saved); }
  saved = null;
}

// ── Skill tree ──
function openTree() {
  treeFrom = state; bought = null; treePage = 0;
  if (SKILL_BY_ID[treeSkill].ship !== undefined) treeSkill = 'headStart';
  sfxMenuSelect(); setState('tree');
}
function turnPage(page) {
  if (page === treePage) return;
  treePage = page;
  treeSkill = page ? bay.firstShipSkill(world && treeFrom === 'hangar' ? players[0].shipType || 0 : selectedShip) : 'headStart';
  sfxMenuSelect();
}

function buySelected() {
  if (!canBuy(SKILL_BY_ID[treeSkill], loadProgress())) { sfxDenied(); return; }
  progress = buySkill(treeSkill);
  bought = { id: treeSkill, at: time };
  sfxSkill();
  if (treeFrom === 'hangar' && !world.pure) { applySkill(treeSkill, world, players); addRoute(world, stay); keepRun(); }
}

function goToMenu() {
  bankSalvage();
  stopMusic();
  setHangar(false);
  clearEffects();
  scene.enterLandscape(0);
  world = null;
  saved = loadRun();
  progress = loadProgress();
  refreshMenuScores();
  setState('menu');
}

const turnCamera = () => change('view', settings.view === 'chase' ? 'cockpit' : 'chase');
function applySetting(key) {
  if (key === 'sound') setMuted(!settings.sound);
  else if (key === 'music' || key === 'effects') setVolumes(settings.music / 100, settings.effects / 100);
  else if (key === 'view') scene.chase = settings.view === 'chase';
  else if (key === 'graphics') scene.stage.setMode(settings.graphics);
  else if (key === 'shake') scene.stage.shakeAmount = settings.shake / 100;
  else if (key === 'softFlashes') scene.flashes = settings.softFlashes ? 0.25 : 1;
}

function openHelp() { helpFrom = state; helpPage = 0; setState('help'); }

const totalScore = () => players.reduce((s, p) => s + p.score, 0);

// ended: the pilot stopped in the hangar instead of being shot down
function finishRun(ended = false) {
  bankSalvage();
  clearRun();
  stopMusic();
  setHangar(false);
  const result = updateProgress(players, world);
  progress = result.progress;
  const boss = world.boss;
  run = {
    score: totalScore(),
    ended, won: world.won, cleared: world.sector + (world.bossDown ? 1 : 0), salvage: world.salvage, mode: modeName(world.pure),
    level: world.difficulty, kills: world.enemiesKilled, time: world.gameTimer,
    ship: SHIPS[players[0].shipType || 0].name,
    cause: ended ? (world.won ? 'RUN COMPLETE' : 'RUN ENDED') : world.deathCause, bestCombo: world.combo.best, grazes: world.stats.grazes, perfects: world.stats.perfects,
    boss: boss && boss.alive && boss.entered ? { ratio: boss.hp / boss.maxHp } : null,
    prevTime: result.previous.bestTime, prevScore: result.previous.highScore, unlocks: result.newUnlocks,
  };
  slowMo = 1;
  setState('gameover');
}

function tickPlaying() {
  if (startTimer > 0) startTimer--;
  stepWorld(world, players, coopMode);
  if (world.shake > 0) scene.shake(world.shake);

  if (deathTimer < 0 && players.every(p => !p.alive)) {
    deathTimer = 40;
    slowMo = 0.25;
    world.bombSlowMo = 0; // death overrides ability slow-mo
    setMusicIntensity(0);
  }
  if (deathTimer < 0) {
    if (world.bombSlowMo > 0) slowMo = --world.bombSlowMo > 0 ? 0.4 : 1;
    if (world.offerReady) openOffer('playing');
    else if (world.cleared) landscapeCleared();
  } else {
    slowMo = Math.min(1, slowMo + 0.02);
    if (--deathTimer <= 0) finishRun();
  }
}

// cards: ids of an offer that was already on the table
function openOffer(from, cards, picks = countPicks(world)) {
  offerFrom = from;
  offers = cards ? cards.map(id => UPGRADE_BY_ID[id]) : rollUpgrades(world, players, Math.min(4, Math.max(world.skills.widerChoice ? 4 : 3, picks + 1)));
  // One card always stays on the table, so nobody is forced to take a curse. What is left comes in a second offer.
  world.picksLeft = Math.max(1, Math.min(picks, offers.length - 1));
  world.picksOwed = picks - world.picksLeft;
  rememberOffer();
  offerIndex = 1;
  sfxUpgrade();
  setState('upgrade');
}

// A bought card is saved with its choices, so reloading does not deal new ones
function rememberOffer() {
  if (offerFrom !== 'hangar') return;
  stay.offer = offers.map(o => o.id);
  keepRun();
}

function takeOffer(i) {
  const card = offers[i];
  applyUpgrade(world, players, card);
  if (card.cursed) sfxCurse(); else sfxUpgrade();
  if (--world.picksLeft > 0 && offers.length > 1) {
    offers.splice(i, 1);
    offerIndex = Math.min(offerIndex, offers.length - 1);
    setState('upgrade');
    return;
  }
  if (world.picksOwed > 0) { openOffer(offerFrom, null, world.picksOwed); return; }
  finishOffer(world);
  if (offerFrom === 'hangar') { stay.offer = null; keepRun(); setState('hangar'); return; }
  world.banner = { text: card.name, sub: 'INSTALLED', color: '#7dffc4', timer: 70 };
  setState('playing');
}

function swapOffer() {
  if (world.rerolls <= 0) { sfxDenied(); return; }
  world.rerolls--;
  const last = new Set(offers.map(o => o.id));
  // Prefer cards that were not just on the table
  for (let i = 0; i < 8; i++) { offers = rollUpgrades(world, players, offers.length); if (!offers.some(o => last.has(o.id))) break; }
  rememberOffer();
  sfxReroll();
  setState('upgrade');
}

async function submitRun() {
  const name = nameInput.trim();
  saveName(name);
  boardScores = [];
  boardStatus = 'loading';
  setState('scores');
  boardMode = run.mode;
  const stored = await submitScore(name, run.score, run.level, run.kills, run.ship, run.mode);
  boardStatus = stored ? 'saved' : 'failed';
  await showBoard(boardMode);
}
async function showBoard(mode) {
  boardMode = mode;
  const scores = await fetchScores(mode);
  if (mode === boardMode) boardScores = scores;
}

function openNameEntry() {
  nameInput = nameInput || loadName();
  if (touch.used) { // no hardware keyboard, use the browser's own prompt
    const typed = window.prompt('Your name', nameInput);
    if (!typed) return;
    nameInput = typed.replace(/[^a-zA-Z0-9 _\-.]/g, '').slice(0, 12);
    if (nameInput.trim()) submitRun();
    return;
  }
  setState('name');
}

window.addEventListener('keydown', (e) => {
  if (state !== 'name') return;
  if (e.key === 'Backspace') { nameInput = nameInput.slice(0, -1); e.preventDefault(); }
  else if (/^[a-zA-Z0-9 _\-.]$/.test(e.key) && nameInput.length < 12) nameInput += e.key;
});

for (const type of ['keydown', 'pointerup', 'touchend']) window.addEventListener(type, resumeAudio);

// ── Input per state ──
function handleInput() {
  if (windowOpen()) return;
  const left = pressed('KeyA', 'ArrowLeft'), right = pressed('KeyD', 'ArrowRight');
  if (pressed('KeyM') && state !== 'name') change('sound', !settings.sound);
  if (pressed('KeyV') && (state === 'playing' || state === 'paused')) turnCamera();

  switch (state) {
    case 'menu': {
      if (pressed('KeyL') || ui.hit(taps, ui.accountRect())) { sfxMenuSelect(); openAccount(); break; }
      if (pressed('KeyT') || ui.hit(taps, ui.menuRects.tree)) { openTree(); break; }
      if (pressed('KeyP') || ui.hit(taps, ui.menuRects.mode)) { pure = !pure; savePure(pure); menuScores = []; refreshMenuScores(); sfxMenuSelect(); break; }
      if (pressed('KeyO') || ui.hit(taps, ui.settingsRect())) { sfxMenuSelect(); openSettings({ quiet: true }); break; }
      if (pressed('KeyH') || ui.hit(taps, ui.menuRects.help)) { openHelp(); break; }
      if (saved) {
        if (pressed('Enter') || ui.hit(taps, ui.menuRects.start)) { sfxMenuSelect(); continueRun(); }
        else if (pressed('KeyN') || ui.hit(taps, ui.menuRects.scrap)) scrapSaved();
        break;
      }
      const harder = pressed('KeyW', 'ArrowUp'), easier = pressed('KeyS', 'ArrowDown'), top = maxThreat(progress);
      if (top && !pure && (harder || easier || ui.hit(taps, ui.menuRects.threat))) {
        threat = easier ? Math.max(0, threat - 1) : harder ? Math.min(top, threat + 1) : (threat + 1) % (top + 1);
        saveThreat(threat); sfxMenuSelect();
      }
      const step = (right || ui.hit(taps, ui.menuRects.next) ? 1 : 0) - (left || ui.hit(taps, ui.menuRects.prev) ? 1 : 0);
      if (step) { selectedShip = (selectedShip + step + SHIPS.length) % SHIPS.length; shipSwap = 0; sfxMenuSelect(); }
      const coop = pressed('Digit2', 'Numpad2');
      if (coop || pressed('Enter') || ui.hit(taps, ui.menuRects.start)) {
        if (unlocked()) { sfxMenuSelect(); startGame(coop); } else sfxDenied();
      }
      break;
    }
    case 'hangar': {
      if (guest()) { if (stateAge > 0.7) meetVisitor(); break; } // a moment to see the hangar first
      const n = stay.routes.length, before = routeIndex;
      if (left) routeIndex = (routeIndex + n - 1) % n;
      if (right) routeIndex = (routeIndex + 1) % n;
      for (let i = 0; i < n; i++) if (pressed(`Digit${i + 1}`, `Numpad${i + 1}`) || ui.hit(taps, bay.routeRect(i, n))) routeIndex = i;
      if (routeIndex !== before) sfxRoute();
      if (stateAge < (coopMode ? 1 : 0.35)) break; // player two fires with Enter
      if (pressed('Enter') || ui.hit(taps, bay.hangarRects.launch)) launch();
      else if (pressed('KeyT') || ui.hit(taps, bay.hangarRects.tree)) openTree();
      else if (pressed('KeyF') || ui.hit(taps, bay.hangarRects.repair)) repair();
      else if (world.skills.dealer && (pressed('KeyC') || ui.hit(taps, bay.hangarRects.dealer))) buyCard();
      else if (pressed('Escape') || ui.hit(taps, bay.hangarRects.menu)) goToMenu();
      else if (pressed('KeyX') || ui.hit(taps, bay.hangarRects.end)) { if (stillOurs()) finishRun(true); }
      break;
    }
    case 'visitor': {
      if (stateAge < 0.35) break;
      if (dealResult) { if (pressed('Enter', 'Escape', 'Space') || taps.length) { dealResult = ''; setState('hangar'); } break; }
      const n = deals.length, up = left || pressed('KeyW', 'ArrowUp'), down = right || pressed('KeyS', 'ArrowDown');
      if (up || down) { dealIndex = (dealIndex + (down ? 1 : n - 1)) % n; sfxMenuSelect(); }
      const over = deals.findIndex((_, i) => ui.hit([pointer], bay.dealRect(i)));
      if (over >= 0 && pointer.moved && over !== dealIndex) { dealIndex = over; sfxMenuSelect(); }
      pointer.moved = false;
      let pick = pressed('Enter') ? dealIndex : pressed('Escape') ? n - 1 : -1; // the last deal is always no
      for (let i = 0; i < n; i++) if (pressed(`Digit${i + 1}`, `Numpad${i + 1}`) || ui.hit(taps, bay.dealRect(i))) pick = i;
      if (pick >= 0) takeDeal(pick);
      break;
    }
    case 'launch':
      if (stateAge < LAUNCH_TIME) break;
      // No answer after a while means no connection, and that must not keep anybody on the ground
      if (departure === 'taken') turnBack();
      else if (departure === 'clear' || stateAge > 3) leaveHangar();
      break;
    case 'victory':
      if (stateAge < 0.8) break; // let it land
      if (pressed('Enter') || ui.hit(taps, bay.victoryRects.go)) { routeIndex = 0; sfxMenuSelect(); setState('hangar'); }
      else if (pressed('KeyX') || ui.hit(taps, bay.victoryRects.end)) { if (stillOurs()) finishRun(true); }
      break;
    case 'tree': {
      const up = pressed('KeyW', 'ArrowUp'), down = pressed('KeyS', 'ArrowDown'), last = treeSkill;
      if (left || right || up || down) treeSkill = bay.moveInTree(treeSkill, (right ? 1 : 0) - (left ? 1 : 0), left || right ? 0 : (down ? 1 : 0) - (up ? 1 : 0));
      if (pressed('KeyQ') || ui.hit(taps, bay.treeRects.pages[0])) turnPage(0);
      else if (pressed('KeyE') || ui.hit(taps, bay.treeRects.pages[1])) turnPage(1);
      for (const id in SKILL_BY_ID) if (bay.onPage(SKILL_BY_ID[id], treePage) && ui.hit(taps, bay.nodeRect(SKILL_BY_ID[id]))) treeSkill = id;
      if (treeSkill !== last) sfxMenuSelect();
      if (pressed('Enter') || ui.hit(taps, bay.treeRects.buy)) buySelected();
      else if (pressed('Escape', 'KeyT') || ui.hit(taps, bay.treeRects.back)) setState(treeFrom);
      break;
    }
    case 'playing':
      if (deathTimer >= 0) { if (pressed('KeyR')) { finishRun(); startGame(coopMode); } }
      else if (pressed('Escape') || (touch.used && ui.hit(taps, ui.pauseRect()))) setState('paused');
      break;
    case 'upgrade': {
      const n = offers.length;
      if (left) { offerIndex = (offerIndex + n - 1) % n; sfxMenuSelect(); }
      if (right) { offerIndex = (offerIndex + 1) % n; sfxMenuSelect(); }
      const over = offers.findIndex((_, i) => ui.hit([pointer], ui.cardRect(i, n)));
      if (over >= 0 && pointer.moved) { if (over !== offerIndex) sfxMenuSelect(); offerIndex = over; }
      pointer.moved = false;
      if (stateAge < 0.35) break; // don't let a panic press choose for you
      let pick = pressed('Enter') ? offerIndex : -1;
      for (let i = 0; i < n; i++) {
        if (pressed(`Digit${i + 1}`, `Numpad${i + 1}`) || ui.hit(taps, ui.cardRect(i, n))) pick = i;
      }
      if (pick >= 0) takeOffer(pick);
      else if (world.rerolls > 0 && (pressed('KeyR') || ui.hit(taps, ui.rerollRect()))) swapOffer();
      break;
    }
    case 'paused':
      if (pressed('Escape') || ui.hit(taps, ui.pausedRects.resume)) setState('playing');
      else if (pressed('KeyR') || ui.hit(taps, ui.pausedRects.restart)) startGame(coopMode);
      else if (pressed('KeyH') || ui.hit(taps, ui.pausedRects.help)) openHelp();
      else if (pressed('KeyX') || ui.hit(taps, ui.pausedRects.end)) finishRun(true);
      else if (pressed('KeyO') || ui.hit(taps, ui.pausedRects.settings)) { sfxMenuSelect(); openSettings(); }
      else if (ui.hit(taps, ui.pausedRects.view)) turnCamera();
      else if (ui.hit(taps, ui.pausedRects.sound)) change('sound', !settings.sound);
      break;
    case 'help':
      if ((right || ui.hit(taps, ui.helpRects.next)) && helpPage < ui.HELP_PAGES - 1) { helpPage++; sfxMenuSelect(); }
      else if ((left || ui.hit(taps, ui.helpRects.prev)) && helpPage > 0) { helpPage--; sfxMenuSelect(); }
      else if (pressed('Escape', 'KeyH') || ui.hit(taps, ui.helpRects.close)) setState(helpFrom);
      break;
    case 'gameover':
      if (pressed('KeyR') || (stateAge > 0.4 && ui.hit(taps, ui.overRects.retry))) startGame(coopMode);
      else if (pressed('KeyT') || (stateAge > 0.4 && ui.hit(taps, ui.overRects.tree))) openTree();
      else if (pressed('Enter') || (stateAge > 0.4 && ui.hit(taps, ui.overRects.save))) openNameEntry();
      else if (pressed('Escape') || (stateAge > 0.4 && ui.hit(taps, ui.overRects.menu))) goToMenu();
      break;
    case 'name':
      if (pressed('Enter') && nameInput.trim()) { sfxMenuSelect(); submitRun(); }
      else if (pressed('Escape')) setState('gameover');
      break;
    case 'scores':
      if (left || right || ui.hit(taps, ui.boardRects.other)) { sfxMenuSelect(); showBoard(boardMode === 'pure' ? 'skills' : 'pure'); }
      if (pressed('KeyR') || ui.hit(taps, ui.overRects.retry)) startGame(coopMode);
      else if (pressed('Escape', 'Enter') || ui.hit(taps, ui.boardRects.menu)) goToMenu();
      break;
  }
}

// Opening a link has to happen inside the click itself or browsers block it
canvas.addEventListener('click', () => {
  if (state === 'help' && ui.hit(taps, ui.helpRects.link)) window.open('https://github.com/HibiZA/rescramble', '_blank', 'noopener');
});

const DIM = { menu: 0.12, tree: 0.6, visitor: 0.45, upgrade: 0.55, paused: 0.55, gameover: 0.6, name: 0.72, scores: 0.72, help: 0.4 };

function frame() {
  const now = performance.now();
  const dt = Math.min((now - lastFrame) / 1000, 0.1);
  lastFrame = now;
  time += dt;
  stateAge += dt;
  shipSwap += dt;
  fpsFrames++;
  if (now - fpsLast >= 1000) { fps = fpsFrames; fpsFrames = 0; fpsLast = now; }

  handleInput();
  endInputFrame();
  // A newer build is out. Only on the menu: nothing is in the air, and no score or message gets lost
  if (state === 'menu' && updateReady() && !windowOpen() && boardStatus !== 'loading' && time - menuNote.at > 8) loadUpdate();
  if (state !== 'playing') clearQueued();

  // Fixed timestep: physics runs at 60hz regardless of display refresh rate
  accumulator += dt * 1000 * slowMo;
  while (accumulator >= TICK) {
    accumulator -= TICK;
    if (state === 'playing') tickPlaying();
    else if (state === 'gameover') updateEffects();
  }

  const inHangar = state === 'hangar' || state === 'launch' || state === 'victory' || state === 'visitor' || (state === 'tree' && treeFrom === 'hangar') || (state === 'upgrade' && offerFrom === 'hangar');
  const showMenu = !world || state === 'menu' || ((state === 'help' && helpFrom === 'menu') || (state === 'tree' && treeFrom === 'menu'));
  const moving = inHangar || state === 'playing' || state === 'menu' || state === 'gameover' || showMenu;
  scene.render({
    mode: showMenu ? 'menu' : inHangar ? 'hangar' : 'game', world, players, coop: coopMode, dt,
    alpha: state === 'playing' ? accumulator / TICK : 1,
    timeScale: moving ? (state === 'playing' ? slowMo : 0.6) : 0.12,
    ship: inHangar ? players[0].shipType || 0 : selectedShip, unlocked: inHangar || unlocked(), shipSwap, dim: DIM[state] || 0,
    logo: state === 'menu', landscape: world ? world.route.landscape : 0, launch: state === 'launch' ? Math.min(1, stateAge / LAUNCH_TIME) : 0,
  });

  // Cockpit sound bed follows the flying
  const pilot = state === 'playing' && players.find(p => p.alive);
  if (pilot) {
    const move = Math.min(1, Math.hypot(pilot.vx, pilot.valt) / 8);
    setEngine({ on: true, speed: Math.min(1, 0.45 + world.difficulty * 0.008 + (pilot.speedBoost > 0 ? 0.2 : 0)), strain: move, overdrive: pilot.overdrive > 0 });
    setBiome(world.route.landscape);
  } else setEngine({ on: false });
  canvas.style.cursor = state === 'playing' ? 'none' : 'default';

  const b = viewBounds();
  ctx.clearRect(b.left, b.top, b.right - b.left, b.bottom - b.top);
  switch (state) {
    case 'menu': ui.renderMenu(time, selectedShip, progress, menuScores, saved, pure, maxThreat(progress) ? threat : null, time - scrapArmed < 4, time - menuNote.at < 8 ? menuNote.text : ''); ui.renderAccount(account(), cloudStatus(), time); break;
    case 'hangar': bay.renderHangar(world, players, stay, routeIndex, progress, prices(world), time); break;
    case 'visitor': bay.renderVisitor(VISITORS[stay.visitor.id], deals, dealIndex, dealResult, wallet(world, progress), time, stateAge); break;
    case 'tree': bay.renderTree(progress, treePage, treeSkill, bought && { id: bought.id, age: time - bought.at }, treeFrom === 'hangar' ? world.pure : pure, time); break;
    case 'victory': bay.renderVictory(run, time, stateAge); break;
    case 'playing': ui.renderHud(world, players, coopMode, time, startTimer, { project: (x, y, alt) => scene.project(x, y, alt) }); break;
    case 'upgrade': ui.renderUpgradePick(offers, offerIndex, world, time, stateAge); break;
    case 'paused': ui.renderPaused(time, isMuted(), scene.chase); break;
    case 'help': ui.renderHelp(helpPage, isMuted()); break;
    case 'gameover': ui.renderGameOver(run, progress, time, stateAge); break;
    case 'name': ui.renderNameEntry(run, nameInput, time); break;
    case 'scores': ui.renderLeaderboard(run, boardMode, boardScores, boardStatus, nameInput.trim(), time); break;
  }
  if (showFps || settings.fps) ui.renderFps(fps);
  requestAnimationFrame(frame);
}

// Live state for automated tests and the browser console (import('/src/main.js'))
export const inspect = {
  get state() { return state; }, get stateAge() { return stateAge; }, get world() { return world; }, get players() { return players; },
  get scene() { return scene; }, get run() { return run; }, get offers() { return offers; }, get stay() { return stay; }, get deals() { return deals; }, get progress() { return progress; }, get saved() { return saved; }, get cloud() { return cloudStatus(); }, get account() { return account(); }, get fps() { return fps; },
};

async function boot() {
  checkVersion();
  // Canvas text does not wait for fonts by itself
  await Promise.race([
    Promise.all([document.fonts.load('600 16px Oxanium'), document.fonts.load('700 16px Oxanium')]).catch(() => {}),
    new Promise(r => setTimeout(r, 2500)),
  ]);
  await new Promise(r => requestAnimationFrame(() => setTimeout(r))); // let the loading text appear first
  if (updateReady() && loadUpdate()) return; // an old page: do not even start
  try {
    scene = new GameScene(document.getElementById('gl'));
  } catch (err) {
    console.error(err);
    document.getElementById('loading').remove();
    document.getElementById('nogl').hidden = false;
    return;
  }
  onSetting(applySetting);
  saved = loadRun();
  syncNow();
  refreshMenuScores();
  lastFrame = performance.now();
  frame();
  document.getElementById('loading').remove();
}
boot();

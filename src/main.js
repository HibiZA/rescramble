import { canvas, ctx, viewBounds } from './canvas.js';
import { pressed, endInputFrame, taps, touch, pointer, clearQueued } from './input.js';
import { createPlayer, SHIPS } from './entities.js';
import { createWorld, finishOffer } from './level.js';
import { resetPhysicsState } from './physics.js';
import { clearEffects, updateEffects } from './effects.js';
import { stepWorld } from './sim.js';
import { rollUpgrades, applyUpgrade } from './upgrades.js';
import { loadProgress, updateProgress, loadName, saveName } from './progress.js';
import { GameScene } from './gfx/scene.js';
import * as ui from './ui.js';
import {
  sfxMenuSelect, sfxUpgrade, sfxDenied, setEngine, setBiome, resumeAudio, startMusic, stopMusic, setMusicIntensity, toggleMute, isMuted,
} from './audio.js';
import { submitScore, fetchScores, requestToken } from './leaderboard.js';

const TICK = 1000 / 60;     // fixed 60hz physics
const showFps = new URLSearchParams(location.search).has('fps');

let scene = null;
let state = 'menu';         // menu, playing, upgrade, paused, help, gameover, name, scores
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
let run = null;             // summary of the finished run
let nameInput = '';
let menuScores = [];
let boardScores = [];
let boardStatus = 'idle';

function setState(next) { state = next; stateAge = 0; }
const refreshMenuScores = () => fetchScores().then(s => { menuScores = s || []; });
const unlocked = () => progress.unlockedShips.includes(selectedShip);

function startGame(coop) {
  resetPhysicsState();
  clearEffects();
  requestToken(); // session token for the leaderboard
  coopMode = coop;
  players = [createPlayer(0, coop ? 160 : 226, 130, selectedShip)];
  if (coop) players.push(createPlayer(1, 292, 130, 0));
  world = createWorld();
  deathTimer = -1;
  slowMo = 1;
  accumulator = 0;
  startTimer = 60;
  startMusic();
  setMusicIntensity(1);
  setState('playing');
}

function goToMenu() {
  stopMusic();
  clearEffects();
  refreshMenuScores();
  setState('menu');
}

function openHelp() { helpFrom = state; helpPage = 0; setState('help'); }

function finishRun() {
  stopMusic();
  const result = updateProgress(players, world);
  progress = result.progress;
  const boss = world.boss;
  run = {
    score: players.reduce((s, p) => s + p.score, 0),
    level: world.difficulty, kills: world.enemiesKilled, time: world.gameTimer,
    ship: SHIPS[players[0].shipType || 0].name,
    cause: world.deathCause, bestCombo: world.combo.best, grazes: world.stats.grazes, perfects: world.stats.perfects,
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
    if (world.offerReady) openOffer();
  } else {
    slowMo = Math.min(1, slowMo + 0.02);
    if (--deathTimer <= 0) finishRun();
  }
}

function openOffer() {
  offers = rollUpgrades(world);
  offerIndex = 1;
  sfxUpgrade();
  setState('upgrade');
}

function takeOffer(i) {
  applyUpgrade(world, players, offers[i]);
  finishOffer(world);
  world.banner = { text: offers[i].name, sub: 'INSTALLED', color: '#7dffc4', timer: 70 };
  sfxUpgrade();
  setState('playing');
}

async function submitRun() {
  const name = nameInput.trim();
  saveName(name);
  boardScores = [];
  boardStatus = 'loading';
  setState('scores');
  const saved = await submitScore(name, run.score, run.level, run.kills, run.ship);
  boardScores = (await fetchScores()) || [];
  boardStatus = saved ? 'saved' : 'failed';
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
  const left = pressed('KeyA', 'ArrowLeft'), right = pressed('KeyD', 'ArrowRight');
  if (pressed('KeyM') && state !== 'name') toggleMute();
  if (pressed('KeyV') && (state === 'playing' || state === 'paused')) scene.chase = !scene.chase;

  switch (state) {
    case 'menu': {
      const step = (right || ui.hit(taps, ui.menuRects.next) ? 1 : 0) - (left || ui.hit(taps, ui.menuRects.prev) ? 1 : 0);
      if (step) { selectedShip = (selectedShip + step + SHIPS.length) % SHIPS.length; shipSwap = 0; sfxMenuSelect(); }
      const coop = pressed('Digit2', 'Numpad2');
      if (coop || pressed('Enter') || ui.hit(taps, ui.menuRects.start)) {
        if (unlocked()) { sfxMenuSelect(); startGame(coop); } else sfxDenied();
      } else if (pressed('KeyH') || ui.hit(taps, ui.menuRects.help)) openHelp();
      break;
    }
    case 'playing':
      if (deathTimer >= 0) { if (pressed('KeyR')) { finishRun(); startGame(coopMode); } }
      else if (pressed('Escape')) setState('paused');
      break;
    case 'upgrade': {
      if (left) { offerIndex = (offerIndex + 2) % 3; sfxMenuSelect(); }
      if (right) { offerIndex = (offerIndex + 1) % 3; sfxMenuSelect(); }
      const over = [0, 1, 2].find(i => ui.hit([pointer], ui.cardRect(i)));
      if (over !== undefined && pointer.moved) { if (over !== offerIndex) sfxMenuSelect(); offerIndex = over; }
      pointer.moved = false;
      if (stateAge < 0.35) break; // don't let a panic press choose for you
      let pick = pressed('Enter') ? offerIndex : -1;
      for (let i = 0; i < 3; i++) {
        if (pressed(`Digit${i + 1}`, `Numpad${i + 1}`) || ui.hit(taps, ui.cardRect(i))) pick = i;
      }
      if (pick >= 0) takeOffer(pick);
      break;
    }
    case 'paused':
      if (pressed('Escape')) setState('playing');
      else if (pressed('KeyR')) startGame(coopMode);
      else if (pressed('KeyH')) openHelp();
      break;
    case 'help':
      if ((right || ui.hit(taps, ui.helpRects.next)) && helpPage < ui.HELP_PAGES - 1) { helpPage++; sfxMenuSelect(); }
      else if ((left || ui.hit(taps, ui.helpRects.prev)) && helpPage > 0) { helpPage--; sfxMenuSelect(); }
      else if (pressed('Escape', 'KeyH') || ui.hit(taps, ui.helpRects.close)) setState(helpFrom);
      break;
    case 'gameover':
      if (pressed('KeyR') || (stateAge > 0.4 && ui.hit(taps, ui.overRects.retry))) startGame(coopMode);
      else if (pressed('Enter') || (stateAge > 0.4 && ui.hit(taps, ui.overRects.save))) openNameEntry();
      else if (pressed('Escape') || (stateAge > 0.4 && ui.hit(taps, ui.overRects.menu))) goToMenu();
      break;
    case 'name':
      if (pressed('Enter') && nameInput.trim()) { sfxMenuSelect(); submitRun(); }
      else if (pressed('Escape')) setState('gameover');
      break;
    case 'scores':
      if (pressed('KeyR') || ui.hit(taps, ui.overRects.retry)) startGame(coopMode);
      else if (pressed('Escape', 'Enter') || ui.hit(taps, ui.overRects.menu)) goToMenu();
      break;
  }
}

// Opening a link has to happen inside the click itself or browsers block it
canvas.addEventListener('click', () => {
  if (state === 'help' && ui.hit(taps, ui.helpRects.link)) window.open('https://github.com/HibiZA/rescramble', '_blank', 'noopener');
});

const DIM = { menu: 0.12, upgrade: 0.55, paused: 0.55, gameover: 0.6, name: 0.72, scores: 0.72, help: 0.4 };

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
  if (state !== 'playing') clearQueued();

  // Fixed timestep: physics runs at 60hz regardless of display refresh rate
  accumulator += dt * 1000 * slowMo;
  while (accumulator >= TICK) {
    accumulator -= TICK;
    if (state === 'playing') tickPlaying();
    else if (state === 'gameover') updateEffects();
  }

  const showMenu = !world || state === 'menu' || (state === 'help' && helpFrom === 'menu');
  const moving = state === 'playing' || state === 'menu' || state === 'gameover' || showMenu;
  scene.render({
    mode: showMenu ? 'menu' : 'game', world, players, coop: coopMode, dt,
    alpha: state === 'playing' ? accumulator / TICK : 1,
    timeScale: moving ? (state === 'playing' ? slowMo : 0.6) : 0.12,
    ship: selectedShip, unlocked: unlocked(), shipSwap, dim: DIM[state] || 0,
  });

  // Cockpit sound bed follows the flying
  const pilot = state === 'playing' && players.find(p => p.alive);
  if (pilot) {
    const move = Math.min(1, Math.hypot(pilot.vx, pilot.valt) / 8);
    setEngine({ on: true, speed: Math.min(1, 0.45 + world.difficulty * 0.008 + (pilot.speedBoost > 0 ? 0.2 : 0)), strain: move, overdrive: pilot.overdrive > 0 });
    setBiome(Math.floor((world.difficulty - 1) / 10) % 4);
  } else setEngine({ on: false });
  canvas.style.cursor = state === 'playing' ? 'none' : 'default';

  const b = viewBounds();
  ctx.clearRect(b.left, b.top, b.right - b.left, b.bottom - b.top);
  switch (state) {
    case 'menu': ui.renderMenu(time, selectedShip, progress, menuScores); break;
    case 'playing': ui.renderHud(world, players, coopMode, time, startTimer, { project: (x, y, alt) => scene.project(x, y, alt) }); break;
    case 'upgrade': ui.renderUpgradePick(offers, offerIndex, world, time, stateAge); break;
    case 'paused': ui.renderPaused(); break;
    case 'help': ui.renderHelp(helpPage, isMuted()); break;
    case 'gameover': ui.renderGameOver(run, time, stateAge); break;
    case 'name': ui.renderNameEntry(run, nameInput, time); break;
    case 'scores': ui.renderLeaderboard(run, boardScores, boardStatus, nameInput.trim(), time); break;
  }
  if (showFps) ui.renderFps(fps);
  requestAnimationFrame(frame);
}

// Live state for automated tests and the browser console (import('/src/main.js'))
export const inspect = {
  get state() { return state; }, get world() { return world; }, get players() { return players; },
  get scene() { return scene; }, get run() { return run; }, get offers() { return offers; }, get fps() { return fps; },
};

async function boot() {
  // Canvas text does not wait for fonts by itself
  await Promise.race([
    Promise.all([document.fonts.load('600 16px Oxanium'), document.fonts.load('700 16px Oxanium')]).catch(() => {}),
    new Promise(r => setTimeout(r, 2500)),
  ]);
  await new Promise(r => requestAnimationFrame(() => setTimeout(r))); // let the loading text appear first
  try {
    scene = new GameScene(document.getElementById('gl'));
  } catch (err) {
    console.error(err);
    document.getElementById('loading').remove();
    document.getElementById('nogl').hidden = false;
    return;
  }
  refreshMenuScores();
  lastFrame = performance.now();
  frame();
  document.getElementById('loading').remove();
}
boot();

// ═══════════════════════════════════════════════════════
// VISITORS - sometimes somebody is waiting in the hangar
// Each has a deal with a catch, and you can always say no.
// v is what a deal can touch: { world, players, lead, ahead,
// luck, stay, wallet(), pay(n), gain(n), offer(cards) }.
// take() returns what happened, or nothing when it opens a card
// pick. luck was drawn when they arrived, so reloading the page
// does not change the outcome.
// ═══════════════════════════════════════════════════════

import { UPGRADE_BY_ID, curseFor, cardsLeft, applyUpgrade } from './upgrades.js';
import { withWarlord } from './routes.js';
import { shieldLimit } from './skills.js';
import { VISITOR } from './gameconfig.js';

const no = (label = 'Not today') => ({ label, detail: 'Nothing happens.', take: () => 'They shrug and walk back into the dark.' });
const everyone = (v, fn) => { for (const p of v.players) if (p.alive) fn(p); };
const lastCard = (v) => Object.keys(v.world.mods).filter(id => !UPGRADE_BY_ID[id].cursed).pop();

export const VISITORS = {
  trader: {
    name: 'THE TRADER', color: '#7dffc4', says: 'Cards. Good ones. Don\'t ask where they\'re from.',
    deals: (v) => [
      { label: 'Buy a card', cost: 30 * v.ahead, detail: 'Pick one of the cards on offer.', can: cardsLeft(v.world), take: () => { v.pay(30 * v.ahead); v.offer(); } },
      { label: 'Sell a card', detail: lastCard(v) ? `Lose ${UPGRADE_BY_ID[lastCard(v)].name}, get ${45 * v.ahead} salvage.` : 'You have none to sell.', can: !!lastCard(v),
        take: () => { const id = lastCard(v); delete v.world.mods[id]; v.gain(45 * v.ahead); return `${UPGRADE_BY_ID[id].name} is gone. You are ${45 * v.ahead} salvage richer.`; } },
      no(),
    ],
  },
  mechanic: {
    name: 'THE MECHANIC', color: '#5fd8ff', says: 'I can make her tougher. Or lighter. Not both.',
    deals: (v) => [
      { label: 'Thicker hull', detail: 'One more life, now and as your limit. Your fuel tank gets 20% smaller.', take: () => { everyone(v, p => { p.maxLives++; p.lives++; p.maxFuel = Math.round(p.maxFuel * 0.8); p.fuel = p.maxFuel; }); return 'She sits lower on the pad now. Solid.'; } },
      { label: 'Longer range', detail: 'A 35% bigger tank. Costs one life, and lowers your limit.', can: v.lead.lives > 1, take: () => { everyone(v, p => { if (p.maxLives > 1) p.maxLives--; p.lives = Math.max(1, Math.min(p.lives - 1, p.maxLives)); p.maxFuel = Math.round(p.maxFuel * 1.35); p.fuel = p.maxFuel; }); return 'Half the armour is on the floor. The tank is huge.'; } },
      no('Leave her as she is'),
    ],
  },
  crate: {
    name: 'A SEALED CRATE', color: '#ffb84a', says: 'It was on the pad when you landed. It is ticking, or that is the hangar clock.',
    deals: (v) => [
      { label: 'Open it', detail: 'More likely something good than something bad.', take: () => {
        if (v.luck < 0.6 && cardsLeft(v.world)) { v.offer(); return null; }
        if (v.luck < 0.6) { v.gain(60 * v.ahead); return `Packed with scrap. ${60 * v.ahead} salvage.`; }
        if (v.lead.lives > 1) { everyone(v, p => { p.lives = Math.max(1, p.lives - 1); }); return 'It was not the clock. You lose a life.'; }
        return 'Empty, except for a note: "Lucky."';
      } },
      { label: 'Sell it unopened', detail: `${22 * v.ahead} salvage, no questions.`, take: () => { v.gain(22 * v.ahead); return 'Somebody else\'s problem now.'; } },
      no('Leave it alone'),
    ],
  },
  collector: {
    name: 'THE COLLECTOR', color: '#ff3d6a', says: 'I only deal in things nobody else dares to fly with.',
    when: (w, players) => !!curseFor(w, players),
    gift: (w, players) => curseFor(w, players).id,
    deals: (v) => { const c = UPGRADE_BY_ID[v.stay.visitor.gift]; return [
      { label: `Take ${c.name}`, detail: `${c.desc} ${c.price}`, bad: true, bonus: 40 * v.ahead, take: () => { applyUpgrade(v.world, v.players, c); v.gain(40 * v.ahead); return `${c.name} is yours. So are ${40 * v.ahead} salvage and the consequences.`; } },
      no('Back away slowly'),
    ]; },
  },
  gambler: {
    name: 'THE GAMBLER', color: '#ffe14d', says: 'One toss. Nobody gets hurt. Well, nobody I like.',
    deals: (v) => [
      { label: 'Bet small', cost: 25 * v.ahead, detail: `Even odds of winning ${50 * v.ahead}.`, take: () => { v.pay(25 * v.ahead); if (v.luck < 0.5) { v.gain(50 * v.ahead); return `You win ${50 * v.ahead} salvage.`; } return 'You lose. They look sorry, almost.'; } },
      { label: 'Bet a life', detail: 'Even odds of a card worth having. Otherwise the life is gone.', can: v.lead.lives > 1 && cardsLeft(v.world), bad: true, take: () => { if (v.luck < 0.5) { v.offer(); return null; } everyone(v, p => { p.lives = Math.max(1, p.lives - 1); }); return 'Wrong side up. You lose a life.'; } },
      no('Keep your hands in your pockets'),
    ],
  },
  rival: {
    name: 'YOUR RIVAL', color: '#ff9a6a', says: 'Bet you can\'t take the next one when I\'ve woken it up properly.',
    deals: (v) => [
      { label: 'You\'re on', detail: 'The next boss is half again as tough, on every route. It drops one more card and pays more.', bad: true,
        take: () => { v.stay.rival = true; v.stay.routes = v.stay.routes.map(withWarlord); return 'They grin. Somewhere ahead, something wakes up.'; } },
      no('Some other time'),
    ],
  },
  crew: {
    name: 'A STRANDED PILOT', color: '#a8dcff', says: 'My ship is fine. My nerves are not. Fly with me?',
    when: (w) => !w.escort,
    deals: (v) => [
      { label: 'Fly together', cost: 20 * v.ahead, detail: 'They fight beside you until the next boss is dead.', take: () => { v.pay(20 * v.ahead); v.world.escort = true; return 'They are already strapping in.'; } },
      { label: 'Ask for supplies', detail: 'Three ability charges and two shields.', take: () => { everyone(v, p => { p.bombs = Math.min(5, p.bombs + 3); p.shieldHP = Math.min(shieldLimit(v.world), p.shieldHP + 2); }); return 'They hand over what they have, and look relieved.'; } },
      no('Wish them luck'),
    ],
  },
};

// Who is here this time, or null. Nobody comes twice until everybody has been.
export function rollVisitor(world, players) {
  if (Math.random() > VISITOR.chance) return null;
  const able = Object.keys(VISITORS).filter(id => !VISITORS[id].when || VISITORS[id].when(world, players));
  const fresh = able.filter(id => !world.met.includes(id)), pool = fresh.length ? fresh : able;
  if (!pool.length) return null;
  const id = pool[Math.random() * pool.length | 0];
  world.met = fresh.length ? [...world.met, id] : [id];
  return { id, luck: Math.random(), gift: VISITORS[id].gift ? VISITORS[id].gift(world, players) : null, done: false };
}
export const dealOpen = (deal, money) => deal.can !== false && !(deal.cost > money);

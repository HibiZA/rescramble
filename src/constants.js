// ── Core Constants (non-balance) ──
// Game balance values are in gameconfig.js

// Flight corridor. x runs left to right, alt is height above the canyon floor and
// y is distance: enemies enter at y = 0 and fly toward the player at PLAYER_Y.
export const WORLD_W = 480;
export const WORLD_ALT = 260;
export const PLAYER_Y = 560;
export const BACK_Y = PLAYER_Y + 80; // behind the cockpit, things are gone

// HUD layout box, scaled to fit the screen
export const HUD_W = 480;
export const HUD_H = 640;

// Colors
export const C = {
  bg: '#06061a',
  player1: '#00ffcc',
  player2: '#ff66cc',
  enemySmall: '#ff4466',
  enemyMed: '#ff8833',
  enemyBig: '#cc44ff',
  powerup: '#44ffaa',
  text: '#aabbee',
  title: '#00ffcc',
  particle: ['#00ffcc', '#ff66cc', '#ffee44', '#cc44ff', '#44ffaa', '#ff3355'],
  ui: '#88aadd',
  score: '#ffee44',
  badge: '#666688',
};

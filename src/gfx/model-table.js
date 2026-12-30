// Every model the scene can draw, from all the places they are sculpted
import { MODELS as BASE } from './models.js';
import { BOSS_MODELS } from './boss-art.js';
import { DANGER_MODELS } from './danger-art.js';

export const MODELS = { ...BASE, ...BOSS_MODELS, ...DANGER_MODELS };

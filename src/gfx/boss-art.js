// The three later bosses: whiteout, cindermaw and the mirror. The dreadnought is drawn in scene.js.
// Each has a file of its own. They bring their own surfaces (boss-parts.js), so nothing
// here joins the shared model table.
import { BOSS_BY_LANDSCAPE } from '../gameconfig.js';
import { Kit } from './boss-parts.js';
import { Whiteout, WHITEOUT_PARTS } from './boss-whiteout.js';
import { Cindermaw, CINDERMAW_PARTS } from './boss-cindermaw.js';
import { Mirror, MIRROR_PARTS } from './boss-mirror.js';

export const BOSS_MODELS = {};
const PREFIX = { whiteout: 'white', cindermaw: 'cinder', mirror: 'mirror' };
const ART = { whiteout: Whiteout, cindermaw: Cindermaw, mirror: Mirror };

export class BossArt {
  constructor(scene) {
    this.scene = scene;
    this.kit = new Kit(scene, { ...WHITEOUT_PARTS, ...CINDERMAW_PARTS, ...MIRROR_PARTS });
    this.boss = null;
  }

  // One more part. The scene calls this while a menu or the hangar shows, so flying never waits for it.
  prepare() { return this.kit.step(); }
  // About to fly here: whatever its boss still needs is made now, behind the launch flash
  expect(landscape) {
    const kind = BOSS_BY_LANDSCAPE[landscape];
    if (PREFIX[kind]) this.kit.require(PREFIX[kind]);
  }

  // world: optional, only to aim cold beams and lava at the very spots its attacks have marked
  draw(boss, world = null) {
    if (boss !== this.boss) {
      this.kit.require(PREFIX[boss.kind]);
      this.boss = boss;
      this.art = new ART[boss.kind](this, boss);
    }
    this.art.draw(boss, world);
    this.kit.flush(this.scene.time);
  }
}

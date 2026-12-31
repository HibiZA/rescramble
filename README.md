# RESCRAMBLE

A third-person 3D space shooter in the browser, inspired by *Scramble* (1981), the Konami arcade classic that had you weaving through caves, dodging missiles and managing fuel. You fly a canyon at speed with the camera right behind your ship. It is a roguelite: fly four landscapes, beat four bosses, and spend the salvage you bring home on a permanent skill tree.

Rendered with [three.js](https://threejs.org). Every ship, boss, tree and canyon wall is built in code, and every sound is synthesised: there are no model, texture or audio files.

## How to Play

| | Mouse and keyboard | Touch |
|---|---|---|
| **Fly** | Move the mouse, or `WASD` / arrows | Left thumb |
| **Fire** | Left click or `Space` | Right thumb |
| **Ability** | Right click or `B` | `B` button |
| **Barrel roll** | `Shift`, `Q` / `E` or middle click | `ROLL` button |
| **Cockpit view** | `V` | |
| **On a phone** | | Upright or sideways: held sideways, every screen has a wide layout of its own. "Add to Home Screen" in the browser menu opens the game without the browser's bars |
| **Settings** | `O` on the menu or while paused: volumes, picture quality, camera, steering, invert, automatic fire, left-handed, screen shake, flashes | Settings button |
| **Pause / Help / Mute** | `Esc` / `H` / `M` | Pause button, top right |
| **Hangar** | Arrows or click a route, `Enter` launch, `T` skills, `F` repair, `X` end the run | Tap |
| **Retry** | `R` after you die, or while paused | Retry button |
| **Co-op** | `2` from the menu (`WASD`+`Space`, arrows+`Enter`, right `Shift` to roll) | |

Shots bend slightly toward whatever is under the crosshair. A pale ring around an incoming shot means it will just miss, a red one means move.

### The Rules

- Enemies come in waves that get harder over time
- Killing enemies gives you score and restores fuel
- Fuel drains constantly and faster each level. Running dry costs a life and switches you to a reserve tank
- Powerups drop from kills: spread, rapid, rockets, shields, speed, ability charges
- Spread and rapid fire level up with each pickup (up to LV3 and LV2)
- A swarm hits at levels 5, 15, 25... and a boss at 10, 20, 30...
- After each one you get a breather and pick a card. Cards last until the run ends
- Hazards strip all your upgrades on contact
- After every boss you return to the hangar
- Your progress is saved in the browser, and so is a run that is waiting in the hangar. An account is optional (`L` on the menu): it keeps both on the server, for use on every device
- Two online leaderboards: with and without skills

### The Run

| | |
|---|---|
| **Landscapes** | Dust Canyon first, then the other three in the order you choose. Clear all four to win, then carry on into endless mode |
| **Hangar** | Refuels you for free. Repair lives, open the skill tree, and pick the next route |
| **Routes** | Each has a condition such as thin air, more saws or a tougher boss. Harder ones pay more salvage |
| **Salvage** | Dropped by enemies, bosses and shortcuts. You keep it when you die |
| **Skill tree** | 27 permanent skills in three branches: weapons, ship and salvage. Mostly new options: new cards, a fourth card, rerolls, a second wind. Another 15 belong to the ships, three each |
| **Visitors** | Some hangar stops have somebody waiting with a deal: a trader, a mechanic, a gambler and others. There is always a way to say no |
| **Threat** | Every win opens a harder level, up to 5, with more salvage and score |
| **Without skills** | `P` on the menu. Every card is open, no skill counts, separate leaderboard |

### The Landscapes

| | Danger | Boss |
|---|---|---|
| **Dust Canyon** | Sandstorms push you around and hide enemies | **Dreadnought**: walls, aimed shots and hoops. Hit its core when it opens |
| **Frost Rift** | Ice falls through marked columns of sky | **Whiteout**: freezes parts of the sky. Break its armour first |
| **Ember Gorge** | Geysers: fly over or around them. They burn enemies too | **Cindermaw**: charges down the canyon and bursts out of the ground below you. Hit it while it charges |
| **Crystal Hollow** | Crystals split every shot, yours and theirs | **The Mirror**: three images, one real. Its beam has a gap, or roll through it |

Halfway through a landscape you may run into a freighter under attack (save it and its escort flies with you) or a gold raider worth a lot of salvage.

Run tuning is in `RUN`, `ENDLESS`, `THREAT` and `SKILL` in `src/gameconfig.js`, skills in `src/skills.js`, routes in `src/routes.js`.

### Mechanics

| Mechanic | How it works here |
|----------|-------------------|
| **Combo meter** | Kills raise a multiplier up to x5. Hits hold the 2s timer, losing a life ends it |
| **Pick one of three** | 19 cards, offered after every swarm and boss. 8 of them have to be unlocked in the skill tree. Now and then a cursed card turns up: stronger than anything else, at a price |
| **Synergy** | Upgrades have tags and react to each other: oil makes fire do triple damage, lightning ignites oil, burning kills explode bigger |
| **One resource, two uses** | Abilities use a stored charge first, then burn 25% of the fuel that keeps you alive |
| **Risk and reward** | Let a shot graze past you to gain fuel and keep your combo |
| **Telegraphed danger** | Enemies glow before firing, hoops mark a saw's path, bosses show where each attack will land, then open their core for double damage |
| **Perfect timing** | A barrel roll knocks shots away. Roll within 100 ms of impact and they fly back for heavy damage, with bonus fuel |
| **Hidden shortcut** | Gold sparks and a chime on one side give away a gap in the canyon wall: a loot tunnel that comes out one level ahead |
| **Power spike** | Overdrive: a rare star makes you invincible for 10s while enemies scatter and you ram them |
| **Tension and release** | Build, peak, rest. Fuel burns slower while you rest |
| **So close** | The game over screen shows where you died, your best, and the next goal |
| **Instant retry** | `R` puts you back in the game right away |

The simulation is a corridor with three axes: `x` across, `alt` up, `y` distance ahead. All tuning values are in `src/gameconfig.js`. Upgrades are defined in `src/upgrades.js`.

## Ships

Each ship plays differently. You start with the **Scout** and unlock the rest by hitting milestones.

| Ship | Starts with | Passive | Ability | Unlock |
|------|------|---------|---------|--------|
| **Scout** | Graze Coil | -20% fuel burn | EMP Blast — clears bullets, damages all enemies | Default |
| **Falcon** | Shock Roll | +50% speed, kills grant speed burst | Sonic Dash — invincible dash that damages on contact | Score 5,000+ |
| **Fortress** | Barrier | +1 bullet damage, +2 shields, slower | Wall — shield row blocks bullets for 5s | Reach LV15 |
| **Striker** | Payload | Starts with Spread 2 + Rapid 1, only 2 lives | Mega Burst — 20 bullets in all directions | 500+ total kills |
| **Phantom** | Tesla | Kills pause fuel drain for 0.5s | Void — freeze all enemies for 3s | Reach LV25 |

## Running Locally

```bash
npm install
npm run dev
```

Opens a local dev server. The game runs in the browser. Add `?fps` to the URL to show the frame rate.

## Building for Production

```bash
npm run build
```

`build.mjs` bundles and minifies `src/main.js` with esbuild into `dist/game-<id>.js`. The id comes from the contents, so there is no version to bump by hand and no cache can serve an old bundle for a new page. `dist/version.json` holds the same id: a game that is still open compares it with its own and reloads on the menu when a newer build is out.

`index.prod.html`, `how-to-play.html`, `sitemap.xml` and `robots.txt` are what search engines read. If the controls, ships or bosses change, change the guide too. An address that does not exist answers 404.

## Docker

```bash
docker-compose up -d --build
```

Three containers:
- **rescramble** — Nginx serving the static game
- **backend** — Node/Express API with SQLite leaderboard
- **caddy** — Reverse proxy with auto-HTTPS

The backend stores its data in a persistent Docker volume (`scores_data`), in two files: `scores.db` for the leaderboard and `accounts.db` for accounts and saves. **Back up `accounts.db`, and never commit it**: it holds password hashes. Nginx proxies `/api/` to the backend container. Set `ALLOWED_ORIGINS` on the backend to the address the game is served from, or signing in is refused.

### Backups

`ops/backup.sh` copies both files to `/mnt/extra/backups/rescramble`, checks the copies and deletes those older than 30 days. It runs daily from cron. `ops/backup.sh --check` says whether the newest one is recent and readable, `ops/restore.sh <folder>` puts one back.

`privacy.html` tells players what is stored and for how long. If you change what is stored, logged or backed up, change it too.

### Accounts and Saves

- An email address and a password. The server cannot send mail, so addresses are not verified and a recovery code, shown once, is the way back in without the password
- The address is only used to sign in. It is never shown to other players
- Passwords are hashed with scrypt, sessions and recovery codes are stored as hashes, the session cookie cannot be read by scripts
- The browser keeps the working copy, so the game plays the same offline and without an account
- When two devices have both been used, their progress is added together (`src/merge.js`): salvage, kills and wins add up, records keep the better one, skills are kept from both
- The code is in `server/accounts.js`, `src/cloud.js` and `src/ui-account.js`

## Tech

- Vanilla JavaScript (ES6 modules)
- three.js: instanced procedural models, GPU-displaced terrain with marched sun shadows, per-pixel rock and hull detail, bloom (`src/gfx/`)
- 2D canvas overlay for the crosshair, instruments and menus (`src/ui.js`)
- Oxanium font, bundled under the SIL Open Font License
- Web Audio API: synthesised sound effects and an adaptive score (`src/audio.js`, `src/audio/`)
- Node.js + Express + better-sqlite3 (leaderboard API)
- localStorage for local progression, synced to the server for signed-in players
- esbuild for bundling
- Nginx + Caddy + Docker for deployment

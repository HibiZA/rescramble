// ═══════════════════════════════════════════════════════
// DROPS - adaptive weapon, fuel and overdrive drops
// ═══════════════════════════════════════════════════════

import { PLAYER, POWERUPS, FUEL, OVERDRIVE, RUN, SKILL, CROWD } from './gameconfig.js';
import { routeValue } from './routes.js';
import { createPowerUp } from './entities.js';

export function rollDrops(world, enemy, players, scorer) {
  const player = scorer || players.find(p => p.alive) || players[0];
  checkPowerupDrop(world, enemy, player);
  applyFuelOnKill(player, world, enemy);
  if (world.salvageStock >= 1 && !enemy.isFuelRock && !enemy.isStationary && enemy.y < 430) { // never behind you
    world.salvageStock--;
    dropSalvage(world, enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, enemy.alt);
  }
}

// ── Salvage ── pays for the skill tree and hangar repairs
export function dropSalvage(world, x, y, alt, mult = 1, big = false) {
  const chunk = createPowerUp(x, y, alt, 'salvage');
  const worth = RUN.salvageValue * (1 + world.sector * RUN.salvageGrowth) * mult * routeValue(world, 'pay') * (world.skills.scavenger ? SKILL.scavenger : 1);
  // Fractions become a chance, so small bonuses count from the first landscape on
  chunk.value = Math.floor(worth) + (Math.random() < worth % 1 ? 1 : 0) || 1;
  chunk.big = big;
  world.powerups.push(chunk);
}

// ── Adaptive weapon drop algorithm ──
// Factors:
//   1. Weapon loadout: fewer weapons = higher chance (catch-up mechanic)
//   2. Difficulty scaling: higher difficulty = slightly more drops (keeps pace with harder enemies)
//   3. Drought timer: longer since last drop = increasing pressure
//   4. Enemy value: bigger enemies have higher base drop chance
//   5. Random jitter for unpredictability
// Weapons: spread, rocket, rapid (3 total). Bombs/shields also in the pool.

let _weaponDroughtKills = 0; // kills since last weapon drop

function checkPowerupDrop(world, enemy, scorer) {
  _weaponDroughtKills++;
  const x = enemy.x + enemy.w / 2;
  const y = enemy.y + enemy.h / 2;

  let weaponCount = 0;
  if (scorer) {
    weaponCount += (scorer.spreadLevel || 0) / PLAYER.spreadMaxLevel;
    if (scorer.hasRocket) weaponCount++;
    weaponCount += (scorer.rapidLevel || 0) / PLAYER.rapidMaxLevel;
    if (scorer.shieldHP > 0) weaponCount += 0.5;
    if (scorer.bombs > 1) weaponCount += 0.3;
  }
  // 0 = naked, 3+ = fully loaded

  // Factor 1: Weapon poverty (fewer weapons = more drops)
  // 0 weapons: 0.08 base. 1: 0.04. 2: 0.02. 3: 0.008
  const poverty = Math.max(0.008, 0.08 * Math.pow(0.5, weaponCount));

  // Factor 2: Difficulty scaling
  // Higher difficulty = slightly more generous (compensate for harder enemies)
  const diffBonus = Math.min(world.difficulty * 0.002, 0.03);

  // Factor 3: Drought (kills since last weapon drop)
  // After 30 kills with no drop, start boosting. Caps at +0.06
  const droughtBoost = _weaponDroughtKills > 30
    ? Math.min((_weaponDroughtKills - 30) / 500, 0.06) : 0;

  // Factor 4: Enemy value (bigger enemies = better loot chance)
  let valueMult = 1.0;
  if (enemy.enemyType === 'big' || enemy.enemyType === 'spawner') valueMult = 2.5;
  else if (enemy.enemyType === 'medium' || enemy.enemyType === 'shielded') valueMult = 1.5;
  else if (enemy.enemyType === 'small' || enemy.enemyType === 'kamikaze') valueMult = 0.8;

  // Factor 5: Jitter
  const jitter = 1 + (Math.random() - 0.5) * 0.5;

  let chance = (poverty + diffBonus + droughtBoost) * valueMult * jitter * (CROWD.drops[world.sector] || 1) * routeValue(world, 'drops') * (world.skills.quartermaster ? SKILL.quartermaster : 1);

  // Clamp
  chance = Math.max(0.005, Math.min(0.25, chance));

  // Suppress when fully loaded (3+ weapons)
  if (weaponCount >= 3) chance *= 0.3;

  if (Math.random() < chance) {
    const kind = rollOverdrive(world, scorer) ? 'overdrive' : pickWeaponKind(scorer);
    world.powerups.push(createPowerUp(x, y, enemy.alt, kind));
    _weaponDroughtKills = 0;
  }
}

// ── Overdrive: rare, but never missing for too long ──
let _dropsSinceOverdrive = 0;

function rollOverdrive(world, player) {
  if (world.difficulty < OVERDRIVE.minDifficulty || (player && player.overdrive > 0)) return false;
  _dropsSinceOverdrive++;
  if (_dropsSinceOverdrive < (world.skills.overclock ? SKILL.overclockPity : OVERDRIVE.pityDrops) && Math.random() >= OVERDRIVE.dropChance) return false;
  _dropsSinceOverdrive = 0;
  return true;
}

// ── Weighted powerup kind selection ──
// Upgrades you already have are less likely to drop again.
export function pickWeaponKind(player) {
  if (Math.random() < POWERUPS.bombDropChance) return 'bomb';

  const kinds = [
    { kind: 'spread',  weight: 1 },
    { kind: 'rapid',   weight: 1 },
    { kind: 'rocket',  weight: 1 },
    { kind: 'speed',   weight: 1 },
    { kind: 'shield',  weight: 1 },
  ];

  if (player) {
    for (const entry of kinds) {
      if (entry.kind === 'spread') {
        // Reduce weight by 60% per spread level
        entry.weight *= Math.pow(0.4, player.spreadLevel || 0);
        if ((player.spreadLevel || 0) >= PLAYER.spreadMaxLevel) entry.weight = 0.05;
      } else if (entry.kind === 'rapid') {
        entry.weight *= Math.pow(0.4, player.rapidLevel || 0);
        if ((player.rapidLevel || 0) >= PLAYER.rapidMaxLevel) entry.weight = 0.05;
      } else if (entry.kind === 'rocket' && player.hasRocket) {
        entry.weight = 0.05;
      } else if (entry.kind === 'shield' && player.shieldHP >= PLAYER.shieldMax) {
        entry.weight = 0.15;
      }
    }
  }

  // Weighted random selection
  const totalWeight = kinds.reduce((s, k) => s + k.weight, 0);
  let roll = Math.random() * totalWeight;
  for (const entry of kinds) {
    roll -= entry.weight;
    if (roll <= 0) return entry.kind;
  }
  return kinds[kinds.length - 1].kind;
}

// ── Adaptive fuel drop algorithm ──
// Monitors player fuel level and adjusts drop probability dynamically.
// Uses multiple factors to create natural-feeling fuel economy:
//   1. Fuel ratio (lower fuel = higher chance)
//   2. Rate of fuel loss (burning faster than gaining = more drops)
//   3. Drought timer (longer since last fuel drop = increasing pressure)
//   4. Kill streak bonus (rapid kills slightly boost chance)
//   5. Random jitter so it never feels predictable
// The result is: you almost never see fuel when full, occasionally when half,
// and frequently (but not guaranteed) when critically low.

let _fuelHistory = []; // rolling window of fuel levels
let _lastFuelDrop = 0; // world.ticks of the last fuel drop
let _killStreak = 0;   // kills within a short window
let _killStreakTimer = 0;

function calculateFuelDropChance(scorer, world) {
  const fuelRatio = scorer.fuel / scorer.maxFuel; // 0 = empty, 1 = full

  // Factor 1: Exponential urgency curve
  // At 100%: ~0.002. At 50%: ~0.015. At 25%: ~0.04. At 10%: ~0.09
  const urgency = Math.pow(1 - fuelRatio, 2.5) * 0.1;

  // Factor 2: Rate of change (are we losing fuel faster than gaining?)
  _fuelHistory.push(fuelRatio);
  if (_fuelHistory.length > 120) _fuelHistory.shift(); // 2-second window
  const fuelTrend = _fuelHistory.length > 10
    ? (_fuelHistory[_fuelHistory.length - 1] - _fuelHistory[_fuelHistory.length - 10]) / 10
    : 0;
  // Negative trend = losing fuel = boost drop chance
  const trendBoost = fuelTrend < 0 ? Math.min(Math.abs(fuelTrend) * 30, 0.05) : 0;

  // Factor 3: Drought timer (frames since last fuel drop)
  const drought = world.ticks - _lastFuelDrop;
  // After 900 frames (~15s) with no drop, start boosting. Caps at +0.08
  const droughtBoost = drought > 900 ? Math.min((drought - 900) / 5000, 0.08) : 0;

  // Factor 4: Kill streak (rapid kills = small bonus)
  _killStreakTimer--;
  if (_killStreakTimer <= 0) { _killStreak = 0; }
  _killStreak++;
  _killStreakTimer = 30; // streak resets after 0.5 seconds of no kills
  const streakBonus = _killStreak > 5 ? 0.015 : _killStreak > 3 ? 0.005 : 0;

  // Factor 5: Random jitter ±20% of base value
  const jitter = 1 + (Math.random() - 0.5) * 0.4;

  // Combine all factors
  let chance = (urgency + trendBoost + droughtBoost + streakBonus) * jitter;

  // Hard floor: never below 0.5% so there's always a tiny chance
  chance = Math.max(0.005, chance);

  // Hard ceiling: never above 20%
  chance = Math.min(0.20, chance);

  // At full fuel (>95%), suppress to near-zero
  if (fuelRatio > 0.95) chance *= 0.05;

  return chance;
}

function applyFuelOnKill(scorer, world, enemy) {
  if (!scorer) return;
  // Siphon: burning or shocked kills pay extra
  const siphon = world.mods.siphon && (enemy.burn > 0 || enemy.shocked > 0) ? 4 : 1;
  scorer.fuel = Math.min(scorer.fuel + FUEL.fuelPerKill * siphon, scorer.maxFuel);

  // Ship passives on kill
  if (scorer.killSpeedFrames > 0) scorer.speedBoost = Math.max(scorer.speedBoost, scorer.killSpeedFrames);
  if (scorer.fuelPauseOnKill > 0) scorer.fuelPauseTimer = Math.max(scorer.fuelPauseTimer || 0, scorer.fuelPauseOnKill);

  // Fuel rocks ALWAYS drop fuel
  if (enemy.isFuelRock) {
    world.powerups.push(createPowerUp(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, enemy.alt, 'fuel'));
    _lastFuelDrop = world.ticks;
    return;
  }

  // Adaptive drop chance based on player state
  const dropChance = calculateFuelDropChance(scorer, world);
  if (Math.random() < dropChance) {
    world.powerups.push(createPowerUp(enemy.x + enemy.w / 2, enemy.y + enemy.h / 2, enemy.alt, 'fuel'));
    _lastFuelDrop = world.ticks;
    _fuelHistory.length = 0; // reset trend after a drop
  }
}

// ── Reset module-scoped adaptive state between games ──
export function resetDrops(now = 0) {
  _weaponDroughtKills = 0;
  _dropsSinceOverdrive = 0;
  _fuelHistory = [];
  _lastFuelDrop = now;
  _killStreak = 0;
  _killStreakTimer = 0;
}

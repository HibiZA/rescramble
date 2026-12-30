// ── Skill icons ── line drawings in a 24x24 box, one per skill id
const P = {
  headStart: 'M5 4v16M9 6l10 6-10 6z',
  stormFront: 'M13 2 5 14h6l-2 8 9-13h-6z',
  loaded: 'M6 21V9l2-5 2 5v12zM14 21V9l2-5 2 5v12zM4 21h16',
  wingCommand: 'M12 3l3 9 7 5-7-1-3 4-3-4-7 1 7-5z',
  hardpoints: 'M12 3l7 3v6c0 5-3 7.500-7 9-4-1.500-7-4-7-9V6zM9 12h6M12 9v6',
  breakaway: 'M12 21V13M12 13 5 5M12 13l7-8M5 10V5h5M19 10V5h-5',
  widerChoice: 'M3 6h4v12H3zM8.700 6h3v12h-3zM13.300 6h3v12h-3zM18 6h3v12h-3z',
  prismCore: 'M12 3l9 16H3zM12 3v16M7.500 11h9',
  doubleDown: 'M4 7h10v13H4zM10 7V4h10v13h-6',
  tightRoll: 'M19 8a8 8 0 1 0 1 6M20 3v6h-6',
  fullRack: 'M6 4h3v7H6zM10.500 4h3v7h-3zM15 4h3v7h-3zM4 15h16M6 20h12',
  plating: 'M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z',
  steadyHands: 'M12 5a7 7 0 1 0 0 14 7 7 0 1 0 0-14M12 1v6M12 17v6M1 12h6M17 12h6',
  bigTank: 'M6 6h12v15H6zM9 6V3h6v3M9 16h6M9 12h6',
  amplifier: 'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M6 6a8.500 8.500 0 0 0 0 12M18 6a8.500 8.500 0 0 1 0 12',
  spareHull: 'M12 3l7 17-7-4-7 4zM12 8v5M9.500 10.500h5',
  overclock: 'M12 2l2.600 6.600 7 .4-5.400 4.500 1.800 6.900L12 16.500 6 20.400l1.800-6.900L2.400 9l7-.4z',
  secondWind: 'M12 20C5 15 3 11 4.500 7.500 6 4.500 10 4.500 12 8c2-3.500 6-3.500 7.500-.5C21 11 19 15 12 20zM4 12h4l2-3 3 6 2-3h5',
  magnet: 'M5 3v9a7 7 0 0 0 14 0V3h-4v9a3 3 0 0 1-6 0V3zM5 7h4M15 7h4',
  scavenger: 'M4 8l9-4 7 5-2 9-9 3-6-6zM12 10.500a2 2 0 1 0 0 4 2 2 0 1 0 0-4',
  reroll: 'M4 8h11l-3-4M20 16H9l3 4',
  pathfinder: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M15.500 8.500l-2 5-5 2 2-5z',
  quartermaster: 'M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9',
  fieldRepairs: 'M20 6a5 5 0 0 1-6.500 6L6 20l-3-3 8-7.500A5 5 0 0 1 17 3l-3 3 1 3 3 1z',
  thirdRoute: 'M12 21v-8M12 13C12 8 5 9 5 3M12 13c0-5 7-4 7-10M12 13V3',
  lootRun: 'M3 20a9 9 0 0 1 18 0M8 20a4 4 0 0 1 8 0M12 3v4M9.500 5l2.500 3 2.500-3',
  dealer: 'M5 6h9v14H5zM9 6l1-3 9 2-2 13h-3M9.500 10.500l2 2.500-2 2.500-2-2.500z',
};
// Ship skills
Object.assign(P, {
  recycler: 'M7 7l5-4 5 4M12 3v7M4 13l2 6 6 1M20 13l-2 6-6 1M9 17l3 3-3 3',
  lightTouch: 'M4 18C8 8 14 6 20 6M12 12a2 2 0 1 0 0 4 2 2 0 1 0 0-4M4 10c3-4 7-6 12-6',
  blackout: 'M4 4l16 16M8 9l-3 5h5l-1 6M11 6l3-4-1 7h6l-4 5',
  ramjet: 'M3 8h10l6 4-6 4H3l3-4zM19 12h3',
  slipstream: 'M3 7h11a3 3 0 1 0-3-3M3 12h16M3 17h9a3 3 0 1 1-3 3',
  comet: 'M15 6a4 4 0 1 0 3 7 4 4 0 0 0-3-7M11 11 3 20M10 8 4 12M14 15l-4 6',
  bulwark: 'M4 5h16v5H4zM4 10h8v5H4zM12 10h8v5h-8zM12 21v-4M9 19l3-3 3 3',
  deepShields: 'M12 2l8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V5zM12 6l4.500 2v3.500c0 2.500-2 4.500-4.500 5.500-2.500-1-4.500-3-4.500-5.500V8z',
  aftershock: 'M12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2',
  hotLoad: 'M12 3c1 4 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-5 1-9z',
  lastStand: 'M12 4a7 7 0 0 0-5 12v4h10v-4a7 7 0 0 0-5-12M9.500 11v1M14.500 11v1M10 20v-3M14 20v-3',
  feeder: 'M3 9h18v6H3zM7 9v6M11 9v6M15 9v6M12 3v3M12 18v3',
  shatter: 'M12 2v20M3 7l18 10M21 7 3 17M12 6l-3-2M12 6l3-2M12 18l-3 2M12 18l3 2',
  ghost: 'M6 20V10a6 6 0 0 1 12 0v10l-3-2-3 2-3-2zM10 10v1.500M14 10v1.500',
  reaper: 'M6 21 16 4M16 4c-6-2-11 1-13 6 5-3 9-3 11-1',
});
const paths = {};

export function drawSkillIcon(ctx, id, x, y, size, color, alpha = 1) {
  const path = paths[id] || (paths[id] = new Path2D(P[id]));
  ctx.save();
  ctx.translate(x - size / 2, y - size / 2);
  ctx.scale(size / 24, size / 24);
  ctx.globalAlpha = alpha;
  ctx.strokeStyle = color; ctx.lineWidth = 1.9; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.stroke(path);
  ctx.restore();
}

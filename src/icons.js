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

'use strict';
const assert = require('node:assert'), crypto = require('node:crypto');
const S = require('../shared/sim'), { makeBot } = require('../server/bots');
const seed = () => crypto.randomBytes(16).toString('hex'), still = { mx: 0, mz: 0, a: 0, b: 0 }, inBlock = (m, p) => m.blocks.some((b) => b.r ? Math.hypot(p.x - b.x, p.z - b.z) < b.r - 0.001 : p.x > b.x0 + 0.001 && p.x < b.x1 - 0.001 && p.z > b.z0 + 0.001 && p.z < b.z1 - 0.001);
// an open board with two people on it
function duel(blocks = []) { const g = S.newGame('0123456789abcdef0123456789abcdef', 2); g.map.blocks = blocks; g.map.houses = []; S.finish(g.map); g.drops = []; g.items.clear(); Object.assign(g.players[0], { x: 0, z: 0, a: 0 }); Object.assign(g.players[1], { x: 6, z: 0 }); return g; }
const wall = (x0, x1, z0, z1, low) => ({ x0, x1, z0, z1, kind: 'x', low: !!low }), run = (g, n, i0, i1 = still) => { for (let i = 0; i < n; i++) { S.act(g, g.players[0], i0); S.act(g, g.players[1], i1); S.advance(g); } };
let g = duel(); run(g, 30, { mx: 5, mz: 5, a: 0, b: 0 }); assert.ok(Math.abs(Math.hypot(g.players[0].x, g.players[0].z) - S.SPEED) < 0.01, 'no input makes anybody faster');
g = duel(); let dist = 0; for (let i = 0; i < 300; i++) { const x = g.players[0].x; S.act(g, g.players[0], { mx: i % 60 < 30 ? 1 : -1, mz: 0, a: 0, b: S.DASH }); dist += Math.abs(g.players[0].x - x); } assert.ok(dist < 10 * S.SPEED + 5 * 3.8, 'holding dash does not beat its wait');
g = duel([wall(2, 2.8, -3, 3)]); run(g, 60, { mx: 1, mz: 0, a: 0, b: S.DASH }); assert.ok(g.players[0].x <= 1.51, 'no dashing through walls');
g = duel(); run(g, 90, { ...still, b: S.FIRE }); assert.ok(g.players[1].hp < 100 && g.players[0].hits > 0 && g.players[0].fired <= Math.ceil(3 / S.GUNS[0].wait) + 1, 'shots land, no faster than the gun allows');
g = duel([wall(2, 2.8, -3, 3)]); run(g, 90, { ...still, b: S.FIRE }); assert.equal(g.players[1].hp, 100, 'cover works'); g = duel([wall(2, 2.8, -3, 3, true)]); run(g, 90, { ...still, b: S.FIRE }); assert.ok(g.players[1].hp < 100, 'but not low cover');
g = duel(); g.players[0].gun = 3; g.players[0].ammo = 2; run(g, 90, { ...still, b: S.FIRE }); assert.ok(!g.players[1].alive && g.players[0].kills === 1 && g.players[0].gun === 0, 'two rail shots, then back to the blaster'); assert.ok([...g.items.values()].length === 1, 'and something is left behind');
g = duel(); S.addItem(g, 1, 0, 0); run(g, 1, still); assert.equal(g.players[0].gun, 1); S.addItem(g, 3, 0, 0); run(g, 3, still); assert.equal(g.players[0].gun, 1, 'a second gun waits to be asked'); run(g, 5, { ...still, b: S.SWAP }); assert.equal(g.players[0].gun, 3, 'one press, one swap'); assert.equal([...g.items.values()][0].kind, 1);
g = duel(); g.players[1].hp = 90; S.addItem(g, S.MED, 6, 0); S.addItem(g, S.ARMOR, 6, 0); run(g, 1, still); assert.equal(g.players[1].hp, 100); assert.equal(g.players[1].shield, 25);
g = duel(); let n = 0; while (!S.over(g) && n++ < 9999) { run(g, 1, still); } assert.ok(g.t < 215, 'the zone ends it even if nobody plays');
g = duel([{ x: 3, z: 0, r: 0.8, low: false, kind: 'x' }]); run(g, 60, { mx: 1, mz: 0, a: 0, b: S.FIRE | S.DASH }); assert.ok(Math.hypot(g.players[0].x - 3, g.players[0].z) >= 1.29 && g.players[1].hp === 100, 'round things stop feet and shots');
// maps: every line between cells is open, and everybody can reach everything
let solid = 0; for (let i = 0; i < 120; i++) { const m = S.newGame(seed(), 2 + (i % 31)).map; for (let k = 0; k <= m.cells; k++) { const v = -m.half + k * S.CELL; assert.equal(S.cast(m, v, -m.half, 0, m.half * 2, S.R, true), 1); assert.equal(S.cast(m, -m.half, v, m.half * 2, 0, S.R, true), 1); }
  solid = Math.max(solid, m.blocks.length); for (const h of m.houses) for (const d of h.doors) assert.equal(S.cast(m, d.ox, d.oz, d.ix - d.ox, d.iz - d.oz, S.R, true), 1, 'every door can be walked through');
  // the sorted squares give the same answers as looking at everything
  const all = { ...m, n: 1, squares: [m.blocks], seen: new Uint32Array(m.blocks.length), stamp: 0 }; for (let k = 0; k < 60; k++) { const r = () => (Math.random() - 0.5) * 2 * m.half, x = r(), z = r(), dx = r() * 0.4, dz = r() * 0.4, w = k % 2 === 0; assert.ok(Math.abs(S.cast(m, x, z, dx, dz, w ? 0.5 : 0, w) - S.cast(all, x, z, dx, dz, w ? 0.5 : 0, w)) < 1e-9, 'squares'); } }
// whole rounds with bots
const by = {}; let secs = 0, zone = 0, deaths = 0, slow = 0, acc = 0; const N = 60;
for (let r = 0; r < N; r++) {
  const c = [4, 8, 12, 20, 32][r % 5]; g = S.newGame(seed(), c); const bots = g.players.map(() => makeBot());
  while (!S.over(g)) { const t = process.hrtime.bigint(); for (const p of g.players) if (p.alive) S.act(g, p, bots[p.id](g, p)); S.advance(g); if (c === 32) slow = Math.max(slow, Number(process.hrtime.bigint() - t) / 1e6); for (const p of g.players) assert.ok(!inBlock(g.map, p) && Math.abs(p.x) <= g.map.edge && Number.isFinite(p.x + p.z)); for (const e of g.ev) if (e.k === 'kill') { deaths++; if (e.zone) zone++; } g.ev = []; assert.ok(g.t < 215); }
  secs += g.t; by[c] = (by[c] || 0) + g.t / (N / 5); acc += g.players.reduce((s, p) => s + p.hits, 0) / g.players.reduce((s, p) => s + p.fired, 1); const k = S.ranking(g); assert.equal(new Set(k).size, c); if (S.living(g)[0]) assert.equal(k[0], S.living(g)[0].id);
}
console.log('Simulation tests passed. Up to ' + solid + ' solid things on a map. Seconds a round, by players: ' + Object.entries(by).map(([k, v]) => k + ' ' + v.toFixed(0)).join(', ') + '. ' + Math.round(100 * zone / deaths) + '% of knockouts by the zone, bots hit ' + Math.round(100 * acc / N) + '%, slowest tick with 32 bots ' + slow.toFixed(1) + ' ms');

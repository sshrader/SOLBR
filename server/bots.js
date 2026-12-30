'use strict';
// House bots fill empty seats. They are labelled, they see only what is in front of them and not behind cover, they take time to react
// and they miss. They can never win a prize.
const { CELL, FIRE, DASH, GUNS, MED, ARMOR, DT, SPEED, R, cast, zoneAt, houseAt } = require('../shared/sim');
const NAMES = ['Paperhands', 'Moonboy', 'Bagholder', 'Fudster', 'Shrimp', 'Jeet', 'Gasless', 'Ponzu', 'Exit Liq', 'Dustwallet', 'Slippage', 'Mempool', 'Airdropper', 'Seedphrase', 'Buy High', 'Sell Low', 'Copytrade', 'Diamond Dan', 'Wen Lambo', 'Rekt Rick', 'Top Buyer', 'Dip Dave', 'Ser', 'Anon 404'];
const turn = (from, to) => { let d = (to - from) % 6.28318; if (d > 3.14159) d -= 6.28318; if (d < -3.14159) d += 6.28318; return d; };

function makeBot(rnd = Math.random) {
  const s = { target: -1, seen: 0, err: 0, side: rnd() < 0.5 ? 1 : -1, sideFor: 0, node: null, goal: null, goalFor: 0, stuck: 0, px: 0, pz: 0, a: null, skill: 0.75 + rnd() * 0.7 };
  return function think(g, me) {
    const { map } = g, half = map.half, z = zoneAt(g.rings, g.t); if (s.a === null) s.a = me.a;
    const clear = (x, zz) => cast(map, me.x, me.z, x - me.x, zz - me.z, R * 0.96, true) === 1;
    // Look around.
    let foe = null, near = 13.5; for (const p of g.players) { if (p === me || !p.alive) continue; const d = Math.hypot(p.x - me.x, p.z - me.z); if (d < near && cast(map, me.x, me.z, p.x - me.x, p.z - me.z) === 1) { near = d; foe = p; } }
    if (!foe) s.target = -1; else if (foe.id !== s.target) { s.target = foe.id; s.seen = 0; s.fx = foe.x; s.fz = foe.z; }
    let mx = 0, mz = 0, b = 0;
    const go = (x, zz) => { const d = Math.hypot(x - me.x, zz - me.z); if (d > 0.15) { mx = (x - me.x) / d; mz = (zz - me.z) / d; } return d; };
    // Doors: how to get out of the house you are in, or into the one you want.
    const via = (x, zz) => {
      if (Math.hypot(x - me.x, zz - me.z) < 25 && clear(x, zz)) return [x, zz]; const I = houseAt(map, me.x, me.z), H = houseAt(map, x, zz), by = (h, a, b) => h.doors.slice().sort((p, q) => Math.hypot(p.ox - a, p.oz - b) - Math.hypot(q.ox - a, q.oz - b));
      if (I) { if (I === H) return [(I.x0 + I.x1) / 2, (I.z0 + I.z1) / 2]; for (const d of by(I, x, zz)) { if (clear(d.ox, d.oz)) return [d.ox, d.oz]; } for (const d of by(I, me.x, me.z)) if (clear(d.ix, d.iz)) return [d.ix, d.iz]; return [(I.x0 + I.x1) / 2, (I.z0 + I.z1) / 2]; }
      if (H) { const d = by(H, me.x, me.z)[0]; return clear(d.ix, d.iz) ? [d.ix, d.iz] : [d.ox, d.oz]; } return [x, zz];
    };
    // Along the open lines between cells towards a place, or straight there when nothing is in the way.
    const travel = (tx, tz) => {
      const [x, zz] = via(tx, tz);
      if (houseAt(map, me.x, me.z) || (Math.hypot(x - me.x, zz - me.z) < 25 && clear(x, zz))) { s.node = null; return go(x, zz); }
      const snap = (v) => Math.max(-half, Math.min(half, Math.round((v + half) / CELL) * CELL - half));
      if (!s.node) { const l = []; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) l.push([snap(me.x + i * CELL), snap(me.z + j * CELL)]); s.node = l.filter(([a, c]) => clear(a, c)).sort((p, q) => Math.hypot(p[0] - me.x, p[1] - me.z) - Math.hypot(q[0] - me.x, q[1] - me.z))[0] || [snap(me.x), snap(me.z)]; }
      if (go(...s.node) < 0.45) { const [nx, nz] = s.node, ax = x - nx, az = zz - nz; s.node = Math.abs(ax) > Math.abs(az) ? [snap(nx + Math.sign(ax) * CELL), nz] : [nx, snap(nz + Math.sign(az) * CELL)]; }
      return 9;
    };
    const danger = Math.hypot(me.x - z.x, me.z - z.z) > z.r - 1.5 || (z.left < 6 || z.closing ? Math.hypot(me.x - z.nx, me.z - z.nz) > Math.max(z.nr, 1) * 0.9 && Math.hypot(me.x - z.x, me.z - z.z) > z.r - 6 : false);
    const want = [...g.items.values()].filter((it) => (it.kind === MED ? me.hp < 60 : it.kind === ARMOR ? me.shield < 25 : !me.gun || it.kind === me.gun && me.ammo < 5) && Math.hypot(it.x - z.nx, it.z - z.nz) < Math.max(z.nr, 5)).map((it) => [Math.hypot(it.x - me.x, it.z - me.z), it]).sort((p, q) => p[0] - q[0])[0];
    s.goalFor -= DT; s.sideFor -= DT;
    if (danger) { travel(z.nx, z.nz); if (Math.hypot(me.x - z.x, me.z - z.z) > z.r) b |= DASH; }
    else if (want && want[0] < (foe ? 7 : 45)) travel(want[1].x, want[1].z);
    else if (foe) {
      if (s.sideFor <= 0) { s.side = Math.random() < 0.5 ? 1 : -1; s.sideFor = 0.5 + Math.random() * 1.1; }
      const dx = (foe.x - me.x) / near, dz = (foe.z - me.z) / near, best = me.gun === 2 ? 5 : 9, k = near > best + 2 ? 0.8 : near < best - 2 ? -0.8 : 0; mx = -dz * s.side + dx * k; mz = dx * s.side + dz * k; s.node = null;
      if (g.t - me.lastAt < 0.1 && Math.random() < 0.06) b |= DASH;
    } else { if (!s.goal || s.goalFor <= 0) { const a = Math.random() * 6.283, r = Math.max(z.nr * 0.8, 2) * Math.sqrt(Math.random()); const line = (v) => Math.max(-half, Math.min(half, Math.round((v + half) / CELL) * CELL - half)); s.goal = Math.random() < 0.5 ? [line(z.nx + Math.cos(a) * r), Math.max(-half, Math.min(half, z.nz + Math.sin(a) * r))] : [Math.max(-half, Math.min(half, z.nx + Math.cos(a) * r)), line(z.nz + Math.sin(a) * r)]; s.goalFor = 14 + Math.random() * 10; } if (travel(...s.goal) < 1) s.goalFor = 0; }
    // Wedged against something: try another way.
    s.stuck += DT; if (s.stuck > 0.5) { if (Math.hypot(me.x - s.px, me.z - s.pz) < 0.4 && (mx || mz)) { s.node = null; s.side = -s.side; s.goalFor = 0; const q = nodesNear(map, me).filter(([x, y]) => clear(x, y)); if (q.length) s.node = q[Math.floor(Math.random() * q.length)]; } s.px = me.x; s.pz = me.z; s.stuck = 0; }
    // Aim, with a wandering error, a reaction time and a limit on how fast it can turn.
    let to = mx || mz ? Math.atan2(mz, mx) : s.a;
    if (foe) {
      s.seen += DT; s.err += (Math.random() - 0.5) * 0.17 / s.skill - s.err * 0.04; const lead = (near / GUNS[me.gun].speed) * 0.45, vx = (foe.x - s.fx) / DT, vz = (foe.z - s.fz) / DT; s.fx = foe.x; s.fz = foe.z; const v = Math.min(1, SPEED / (Math.hypot(vx, vz) || 1));
      to = Math.atan2(foe.z + vz * v * lead - me.z, foe.x + vx * v * lead - me.x) + s.err; if (s.seen > 0.6 / s.skill && Math.abs(turn(s.a, to)) < 0.25 && near < GUNS[me.gun].range && Math.sin(g.t * 2.3 + me.id) > 0.1) b |= FIRE;
    }
    s.a += Math.max(-7 * DT, Math.min(7 * DT, turn(s.a, to))); return { mx, mz, a: s.a, b };
  };
}
const nodesNear = (map, me) => { const l = [], at = (v) => Math.floor((v + map.half) / CELL); for (const i of [0, 1]) for (const j of [0, 1]) l.push([Math.min(map.half, (at(me.x) + i) * CELL - map.half), Math.min(map.half, (at(me.z) + j) * CELL - map.half)]); return l; };
module.exports = { makeBot, NAMES };

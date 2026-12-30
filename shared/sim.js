'use strict';
// The shooter's rules, without any drawing or network. The server runs all of it and has the last word. The page runs the same
// movement and firing code for your own character only, so it answers at once instead of a round trip later.
//
// Distances are metres and times are seconds. The world is flat: x goes right, z goes down the screen.
const TICK = 30, DT = 1 / TICK, CELL = 8, R = 0.5, SPEED = 7.2, DASH_SPEED = 25, DASH_TIME = 0.15, DASH_WAIT = 2.4, HP = 100, SHIELD = 50;
const FIRE = 1, DASH = 2, SWAP = 4;
// Shots fly slowly enough to dodge. That is what keeps ping and aim scripts from deciding everything.
const GUNS = [
  { name: 'Blaster', dmg: 11, wait: 0.24, speed: 27, range: 24, spread: 0.035, n: 1, ammo: 0 },
  { name: 'Rapid', dmg: 7, wait: 0.095, speed: 30, range: 21, spread: 0.1, n: 1, ammo: 60 },
  { name: 'Scatter', dmg: 9, wait: 0.8, speed: 27, range: 11, spread: 0.36, n: 7, ammo: 14 },
  { name: 'Rail', dmg: 55, wait: 1.35, speed: 62, range: 38, spread: 0, n: 1, ammo: 8 },
];
const MED = 10, ARMOR = 11; // pickups that are not guns

function makeRng(hex) { // sfc32
  let [a, b, c, d] = [0, 8, 16, 24].map((i) => parseInt(hex.slice(i, i + 8), 16) | 0);
  const next = () => { const t = (((a + b) | 0) + d) | 0; d = (d + 1) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); c = (c + t) | 0; return (t >>> 0) / 4294967296; };
  for (let i = 0; i < 15; i++) next(); return next;
}
const shuffle = (l, rnd) => { for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; } return l; };

// ---------- the rooftop ----------
// Cover stays inside its own 8 metre cell, clear of the edges, so the lines between cells are always open. Nobody can be walled in,
// and bots can find their way along those lines.
function makeMap(rnd, count) {
  const cells = count <= 8 ? 5 : count <= 14 ? 6 : count <= 24 ? 7 : 8, half = (cells * CELL) / 2, blocks = [];
  const put = (cx, cz, x, z, w, d, kind) => blocks.push({ x0: cx + x - w / 2, x1: cx + x + w / 2, z0: cz + z - d / 2, z1: cz + z + d / 2, kind, low: kind === 'glass' });
  for (let i = 0; i < cells; i++) for (let j = 0; j < cells; j++) {
    const x = -half + (i + 0.5) * CELL, z = -half + (j + 0.5) * CELL, r = rnd(), flip = rnd() < 0.5, s = rnd() < 0.5 ? 1 : -1;
    if (r < 0.1) continue;
    if (r < 0.32) flip ? put(x, z, 0, 0, 5.4, 0.8, 'sign') : put(x, z, 0, 0, 0.8, 5.4, 'sign');
    else if (r < 0.5) { put(x, z, -1.4 * s, -1.4, 2.4, 2.4, 'vent'); put(x, z, 1.5 * s, 1.5, 2.2, 2.2, 'crate'); }
    else if (r < 0.66) put(x, z, 0, 0, 3.2, 3.2, 'vent');
    else if (r < 0.82) { put(x, z, 0, -2.2 * s, 5.4, 0.8, 'sign'); put(x, z, 2.3 * (flip ? 1 : -1), 1 * s, 0.8, 3.2, 'crate'); }
    else if (r < 0.92) put(x, z, 0, 0, 4.4, 4.4, 'glass'); // skylights stop feet, not shots
    else { put(x, z, -2, -2, 1.5, 1.5, 'crate'); put(x, z, 2, -1.2, 1.5, 1.5, 'crate'); put(x, z, 0.3, 2, 1.5, 1.5, 'crate'); }
  }
  return { cells, half, edge: half + 1.6, blocks };
}
const nodes = (map) => { const l = []; for (let i = 0; i <= map.cells; i++) for (let j = 0; j <= map.cells; j++) l.push([-map.half + i * CELL, -map.half + j * CELL]); return l; };

// The first place a line meets a block, as a fraction of its length, or 1. fat widens the blocks, walk counts low ones too.
function cast(map, x, z, dx, dz, fat = 0, walk = false) {
  let best = 1;
  for (const b of map.blocks) {
    if (b.low && !walk) continue; let t0 = 0, t1 = best;
    if (Math.abs(dx) < 1e-9) { if (x <= b.x0 - fat || x >= b.x1 + fat) continue; } else { let a = (b.x0 - fat - x) / dx, c = (b.x1 + fat - x) / dx; if (a > c) [a, c] = [c, a]; if (a > t0) t0 = a; if (c < t1) t1 = c; }
    if (Math.abs(dz) < 1e-9) { if (z <= b.z0 - fat || z >= b.z1 + fat) continue; } else { let a = (b.z0 - fat - z) / dz, c = (b.z1 + fat - z) / dz; if (a > c) [a, c] = [c, a]; if (a > t0) t0 = a; if (c < t1) t1 = c; }
    if (t0 < t1) best = t0;
  }
  return best;
}

// ---------- one person ----------
const newBody = (x, z) => ({ x, z, a: 0, dash: 0, wait: 0, dx: 0, dz: 0, cool: 0, gun: 0, ammo: 0, shots: 0 });
function pushOut(p, map) {
  for (const b of map.blocks) {
    const nx = Math.max(b.x0, Math.min(p.x, b.x1)), nz = Math.max(b.z0, Math.min(p.z, b.z1)), dx = p.x - nx, dz = p.z - nz, d2 = dx * dx + dz * dz;
    if (d2 >= R * R) continue;
    if (d2 > 1e-9) { const d = Math.sqrt(d2); p.x = nx + (dx / d) * R; p.z = nz + (dz / d) * R; continue; }
    const l = p.x - b.x0, r = b.x1 - p.x, u = p.z - b.z0, o = b.z1 - p.z, m = Math.min(l, r, u, o); if (m === l) p.x = b.x0 - R; else if (m === r) p.x = b.x1 + R; else if (m === u) p.z = b.z0 - R; else p.z = b.z1 + R;
  }
  const e = map.edge - R; p.x = Math.max(-e, Math.min(e, p.x)); p.z = Math.max(-e, Math.min(e, p.z));
}
// An input: { mx, mz } where to go (length up to 1), a where to aim, b the buttons.
function moveBody(p, inp, map) {
  let mx = inp.mx, mz = inp.mz; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; }
  p.a = inp.a; p.wait = Math.max(0, p.wait - DT);
  if (inp.b & DASH && p.wait < 1e-4 && p.dash < 1e-4) { const m = Math.hypot(mx, mz); p.dx = m > 0.2 ? mx / m : Math.cos(p.a); p.dz = m > 0.2 ? mz / m : Math.sin(p.a); p.dash = DASH_TIME; p.wait = DASH_WAIT; }
  const fast = p.dash > 1e-4, vx = fast ? p.dx * DASH_SPEED : mx * SPEED, vz = fast ? p.dz * DASH_SPEED : mz * SPEED; p.dash = Math.max(0, p.dash - DT);
  for (let i = 0; i < (fast ? 3 : 1); i++) { const k = DT / (fast ? 3 : 1); p.x += vx * k; p.z += vz * k; pushOut(p, map); }
}
// The scatter of a shot depends only on who fired and how many shots they have fired, so the page can draw it before the server answers.
const jitter = (id, n, i) => { let h = Math.imul(id + 1, 374761393) + Math.imul(n + 1, 668265263) + Math.imul(i + 1, 2147483647) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (((h ^ (h >>> 16)) >>> 0) / 4294967296 - 0.5) * 2; };
function fire(p, inp, id) { // the directions of the shots this makes, usually none
  p.cool = Math.max(0, p.cool - DT); if (!(inp.b & FIRE) || p.cool > 1e-4) return null;
  const g = GUNS[p.gun], out = []; p.cool = g.wait; p.shots = (p.shots + 1) & 0xffff; const gun = p.gun;
  for (let i = 0; i < g.n; i++) out.push(p.a + (g.n > 1 ? ((i + 0.5) / g.n - 0.5) * 2 * g.spread + jitter(id, p.shots, i) * 0.04 : jitter(id, p.shots, i) * g.spread));
  if (g.ammo && --p.ammo <= 0) { p.gun = 0; p.ammo = 0; } return { gun, dirs: out };
}

// ---------- the zone ----------
const PLAN = [[18, 42, 0.62, 3], [58, 78, 0.36, 6], [92, 108, 0.17, 11], [120, 138, 0, 20]]; // starts closing, closed, how big, damage a second
function makeZone(rnd, map) {
  const out = [{ x: 0, z: 0, r: map.half * 1.5 }];
  for (const [, , k] of PLAN) { const p = out[out.length - 1], r = map.half * k, a = rnd() * 6.283, room = Math.max(0, Math.min(p.r, map.half) - r) * 0.75 * Math.sqrt(rnd()); out.push({ x: p.x + Math.cos(a) * room, z: p.z + Math.sin(a) * room, r }); } return out;
}
function zoneAt(rings, t) {
  let i = PLAN.findIndex((p) => t < p[1]); if (i < 0) { const l = rings[rings.length - 1]; return { x: l.x, z: l.z, r: 0, nx: l.x, nz: l.z, nr: 0, dps: 30, closing: true, left: 0 }; }
  const [from, to, , dps] = PLAN[i], a = rings[i], b = rings[i + 1], k = Math.max(0, (t - from) / (to - from));
  return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, r: a.r + (b.r - a.r) * k, nx: b.x, nz: b.z, nr: b.r, dps, closing: k > 0, left: k > 0 ? to - t : from - t };
}

// ---------- a round ----------
function newGame(seed, count) {
  if (!/^[0-9a-f]{32,}$/.test(seed)) throw new Error('The seed must be hex.');
  const rnd = makeRng(seed), map = makeMap(rnd, count), g = { map, rnd, t: 0, ticks: 0, rings: makeZone(rnd, map), players: [], bullets: [], items: new Map(), nextId: 1, ev: [] };
  const spots = shuffle(nodes(map), rnd), used = [];
  for (let id = 0; id < count; id++) { // far apart
    let best = 0, far = -1; spots.forEach((s, i) => { const d = used.reduce((m, u) => Math.min(m, Math.hypot(u[0] - s[0], u[1] - s[1])), 999); if (d > far) { far = d; best = i; } });
    const [x, z] = spots.splice(best, 1)[0]; used.push([x, z]); const p = { ...newBody(x, z), id, hp: HP, shield: 0, alive: true, out: 0, kills: 0, dealt: 0, fired: 0, hits: 0, last: -1, lastAt: -99, swap: false }; p.a = Math.atan2(-z, -x); pushOut(p, map); g.players.push(p);
  }
  // Loot lies halfway along the open lines.
  const lanes = []; for (const [x, z] of nodes(map)) { if (x < map.half) lanes.push([x + CELL / 2, z]); if (z < map.half) lanes.push([x, z + CELL / 2]); } shuffle(lanes, rnd);
  const kinds = [1, 2, MED, ARMOR, 3, 1, 2, MED, ARMOR, ARMOR]; for (let i = 0; i < Math.min(lanes.length, Math.round(count * 1.7) + 6); i++) addItem(g, kinds[i % kinds.length], lanes[i][0], lanes[i][1]);
  g.ev = []; return g;
}
function addItem(g, kind, x, z, ammo) { const it = { id: g.nextId++, kind, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, ammo: ammo || (GUNS[kind] ? GUNS[kind].ammo : 0) }; g.items.set(it.id, it); g.ev.push({ k: 'item', id: it.id, kind, x: it.x, z: it.z }); return it; }
const living = (g) => g.players.filter((p) => p.alive), over = (g) => living(g).length <= 1;

function hurt(g, p, dmg, by, gun) {
  if (!p.alive) return; const s = Math.min(p.shield, dmg), real = Math.min(p.hp, dmg - s); p.shield -= s; p.hp -= real; const q = by >= 0 ? g.players[by] : null;
  if (q) { q.dealt += s + real; p.last = by; p.lastAt = g.t; }
  if (p.hp > 1e-6) return; p.hp = 0; p.alive = false; p.out = g.ticks;
  // Somebody finished off by the zone counts for whoever hit them just before.
  const k = q || (g.t - p.lastAt < 6 && p.last >= 0 ? g.players[p.last] : null); if (k) k.kills++;
  g.ev.push({ k: 'kill', p: p.id, by: k ? k.id : -1, zone: !q, gun: q ? gun : -1, left: living(g).length });
  if (p.gun) addItem(g, p.gun, p.x, p.z, p.ammo); else addItem(g, g.ticks % 2 ? MED : ARMOR, p.x, p.z);
}
function pickUp(g, p, press) {
  for (const it of g.items.values()) {
    if (Math.abs(it.x - p.x) > 1.1 || Math.abs(it.z - p.z) > 1.1) continue;
    if (it.kind === MED) { if (p.hp >= HP) continue; p.hp = Math.min(HP, p.hp + 40); } else if (it.kind === ARMOR) { if (p.shield >= SHIELD) continue; p.shield = Math.min(SHIELD, p.shield + 25); }
    else if (p.gun === it.kind) { if (p.ammo >= GUNS[p.gun].ammo) continue; p.ammo = Math.min(GUNS[p.gun].ammo, p.ammo + it.ammo); } // the same gun is ammo
    else if (p.gun === 0) { p.gun = it.kind; p.ammo = it.ammo; } else if (press) { const old = [p.gun, p.ammo]; p.gun = it.kind; p.ammo = it.ammo; press = false; g.items.delete(it.id); g.ev.push({ k: 'take', id: it.id, p: p.id, kind: it.kind }); addItem(g, old[0], p.x, p.z, old[1]); continue; } else continue;
    g.items.delete(it.id); g.ev.push({ k: 'take', id: it.id, p: p.id, kind: it.kind });
  }
}
// Plays one input for one person.
function act(g, p, inp) {
  if (!p.alive) return; moveBody(p, inp, g.map); const s = fire(p, inp, p.id);
  if (s) { p.fired++; for (const a of s.dirs) { const b = { id: g.nextId++, o: p.id, x: p.x, z: p.z, a, dx: Math.cos(a), dz: Math.sin(a), left: GUNS[s.gun].range, gun: s.gun, shot: p.shots }; g.bullets.push(b); g.ev.push({ k: 'shot', id: b.id, p: p.id, x: b.x, z: b.z, a, gun: s.gun }); } }
  const press = !!(inp.b & SWAP) && !p.swap; p.swap = !!(inp.b & SWAP); pickUp(g, p, press);
}
// Moves the world on by one tick: shots, then the zone.
function advance(g) {
  g.ticks++; g.t = g.ticks * DT; const folk = living(g);
  g.bullets = g.bullets.filter((b) => {
    const gun = GUNS[b.gun], len = Math.min(b.left, gun.speed * DT), dx = b.dx * len, dz = b.dz * len; let t = cast(g.map, b.x, b.z, dx, dz), hit = null; const wall = t < 1;
    for (const p of folk) { if (p.id === b.o || !p.alive) continue; const ox = b.x - p.x, oz = b.z - p.z, B = ox * b.dx + oz * b.dz, C = ox * ox + oz * oz - 0.62 * 0.62, D = B * B - C; if (D < 0) continue; const s = C <= 0 ? 0 : (-B - Math.sqrt(D)) / len; if (s >= 0 && s < t) { t = s; hit = p; } }
    b.x += dx * t; b.z += dz * t; b.left -= len;
    if (hit) { const q = g.players[b.o]; if (q.lastHit !== b.shot) { q.hits++; q.lastHit = b.shot; } g.ev.push({ k: 'hit', id: b.id, p: hit.id, by: b.o, x: b.x, z: b.z, dmg: gun.dmg }); hurt(g, hit, gun.dmg, b.o, b.gun); return false; }
    return !wall && b.left > 1e-6 && Math.abs(b.x) < g.map.edge + 1 && Math.abs(b.z) < g.map.edge + 1;
  });
  const z = zoneAt(g.rings, g.t); for (const p of folk) if (p.alive && Math.hypot(p.x - z.x, p.z - z.z) > z.r) hurt(g, p, z.dps * DT, -1);
}
// Best first. People who went out on the same tick are split by knockouts, then damage dealt, then a draw.
function ranking(g) { const lot = new Map(g.players.map((p) => [p, g.rnd()])); return g.players.slice().sort((a, b) => (b.alive ? Infinity : b.out) - (a.alive ? Infinity : a.out) || b.kills - a.kills || b.dealt - a.dealt || lot.get(a) - lot.get(b)).map((p) => p.id); }

module.exports = { TICK, DT, CELL, R, SPEED, DASH_WAIT, HP, SHIELD, FIRE, DASH, SWAP, GUNS, MED, ARMOR, PLAN, makeRng, makeMap, nodes, cast, newBody, moveBody, fire, zoneAt, newGame, addItem, living, over, act, advance, ranking };

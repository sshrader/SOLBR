'use strict';
// The shooter's rules, without any drawing or network. The server runs all of it and has the last word. The page runs the same
// movement and firing code for your own character only, so it answers at once instead of a round trip later.
//
// Distances are metres and times are seconds. The world is flat: x goes right, z goes down the screen.
const TICK = 30, DT = 1 / TICK, CELL = 16, R = 0.5, SPEED = 7.2, DASH_SPEED = 25, DASH_TIME = 0.15, DASH_WAIT = 2.4, HP = 100, SHIELD = 50;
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

// ---------- the island ----------
// The land is a grid of 16 metre cells, each with one kind of ground: forest, meadow, wheat, village, farm, camp or pond. Everything solid
// stays clear of the lines between cells, so those lines are always open. Roads and paths run along them, nobody can be walled in,
// and bots can find their way by them.
//
// Solid things are boxes (x0, x1, z0, z1) or, with r, circles (x, z, r). Low ones, such as window sills and water, stop feet but not shots.
const ROOM = CELL / 2 - 1.2, cm = (v) => Math.round(v * 100) / 100, WALL = 0.3;
function makeMap(rnd, count) {
  const cells = count <= 12 ? 10 : count <= 24 ? 12 : 14, half = (cells * CELL) / 2, blocks = [], houses = [], land = new Array(cells * cells).fill(''), loot = [], pick = (l) => l[Math.floor(rnd() * l.length)];
  const mid = (i) => -half + (i + 0.5) * CELL, set = (i, j, k) => { if (i >= 0 && j >= 0 && i < cells && j < cells && !land[j * cells + i]) { land[j * cells + i] = k; return true; } return false; };
  const box = (x, z, w, d, kind, low, h) => blocks.push({ x0: cm(x - w / 2), x1: cm(x + w / 2), z0: cm(z - d / 2), z1: cm(z + d / 2), kind, low: !!low, h: h || 0 }), disc = (x, z, rad, kind, low, h) => blocks.push({ x: cm(x), z: cm(z), r: cm(rad), kind, low: !!low, h: h || 0 });
  // What goes where. Villages first, then farms with their fields, then the rest.
  for (let v = 0, n = cells > 10 ? 4 : 3; v < n; v++) { const i = 1 + Math.floor(rnd() * (cells - 3)), j = 1 + Math.floor(rnd() * (cells - 3)); for (const [a, b] of [[0, 0], [1, 0], [0, 1], [1, 1], [2, 0], [0, 2]]) if (rnd() < 0.86) set(i + a, j + b, 'village'); }
  for (let v = 0; v < 4; v++) { const i = Math.floor(rnd() * cells), j = Math.floor(rnd() * cells); set(i, j, 'farm'); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [1, 1], [-1, 1], [0, -1]]) if (rnd() < 0.8) set(i + a, j + b, 'wheat'); }
  for (let v = 0; v < 3; v++) set(Math.floor(rnd() * cells), Math.floor(rnd() * cells), 'pond'); for (let v = 0; v < 3; v++) set(Math.floor(rnd() * cells), Math.floor(rnd() * cells), 'camp');
  const woods = Array.from({ length: 5 }, () => [rnd() * cells, rnd() * cells, 1.6 + rnd() * 1.7]); for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) set(i, j, woods.some(([a, b, q]) => Math.hypot(i + 0.5 - a, j + 0.5 - b) < q) ? 'forest' : 'meadow');

  // A wall along one side, with gaps for doors and sills for windows. holes: [middle, width, 'door' or 'window'].
  const wall = (x, z, len, alongX, holes, skin) => { let at = -len / 2; const bit = (a, b, low) => { if (b - a > 0.05) alongX ? box(x + (a + b) / 2, z, b - a, WALL, low ? 'sill' : skin, low, low ? 1 : 2.8) : box(x, z + (a + b) / 2, WALL, b - a, low ? 'sill' : skin, low, low ? 1 : 2.8); }; for (const [m, w, k] of holes.slice().sort((p, q) => p[0] - q[0])) { bit(at, m - w / 2); if (k === 'window') bit(m - w / 2, m + w / 2, true); at = m + w / 2; } bit(at, len / 2); };
  function house(x, z, w, d, type) {
    const barn = type === 'barn', skin = barn ? 'plank' : pick(['plaster', 'plaster', 'brick', 'plank']), door = barn ? 3.2 : 1.8, flip = rnd() < 0.5, dx = barn ? 0 : cm((rnd() - 0.5) * (w - 5)), dz = barn ? 0 : cm((rnd() - 0.5) * (d - 5)), doors = [], win = (l) => (barn ? [] : l > 8 ? [[-l * 0.27, 1.7, 'window'], [l * 0.27, 1.7, 'window']] : [[0, 1.8, 'window']]);
    const side = (alongX, s) => { const open = alongX !== flip, len = alongX ? w : d, m = alongX ? dx : dz, px = alongX ? x : x + (s * w) / 2, pz = alongX ? z + (s * d) / 2 : z; wall(px, pz, len, alongX, open ? [[m, door, 'door'], ...(barn ? [] : [[m > 0 ? -len / 2 + 1.7 : len / 2 - 1.7, 1.5, 'window']])] : win(len), skin); if (open) doors.push(alongX ? { ix: x + m, iz: pz - s * 1.1, ox: x + m, oz: pz + s * 1.1 } : { ix: px - s * 1.1, iz: z + m, ox: px + s * 1.1, oz: z + m }); };
    side(true, -1); side(true, 1); side(false, -1); side(false, 1); houses.push({ x0: cm(x - w / 2), x1: cm(x + w / 2), z0: cm(z - d / 2), z1: cm(z + d / 2), skin, barn, doors });
    const q = [[-1, -1], [1, -1], [-1, 1], [1, 1]]; for (const [a, b] of shuffle(q, rnd).slice(0, barn ? 2 : 1)) { const cx = x + a * (w / 2 - 1.05), cz = z + b * (d / 2 - 1.05); if (doors.every((o) => Math.hypot(o.ix - cx, o.iz - cz) > 2.1)) barn ? disc(cx, cz, 0.8, 'hay', false, 1.4) : box(cx, cz, 1.2, 1.2, 'crate', false, 1.2); }
    for (let k = 0; k < (barn ? 2 : 2 + (rnd() < 0.5 ? 1 : 0)); k++) loot.push([cm(x + (rnd() - 0.5) * (w - 4)), cm(z + (rnd() - 0.5) * (d - 4)), true]);
  }
  // Scatter things in a cell without touching what is there.
  const placed = []; const strew = (cx, cz, n, gap, make, keep, size = 0.6) => { for (let k = 0; k < n; k++) for (let tryit = 0; tryit < 8; tryit++) { const x = cx + (rnd() - 0.5) * 2 * (ROOM - size), z = cz + (rnd() - 0.5) * 2 * (ROOM - size); if (placed.some((p) => Math.hypot(p[0] - x, p[1] - z) < p[2] + gap) || (keep && Math.abs(x - keep[0]) < keep[2] / 2 + gap && Math.abs(z - keep[1]) < keep[3] / 2 + gap)) continue; placed.push([x, z, gap]); make(x, z); break; } };
  const tree = (kinds) => (x, z) => { const k = pick(kinds), big = rnd(); disc(x, z, 0.3 + big * 0.2, k, false, (k === 'pine' ? 8 : 6.2) + big * 3); }, rock = (x, z) => { const q = 0.7 + rnd() * 0.8; disc(x, z, q, 'rock', false, 0.9 + q * 0.75); };
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
    const x = mid(i), z = mid(j), k = land[j * cells + i]; placed.length = 0;
    if (k === 'village') { const w = 8 + rnd() * 3, d = 7.4 + rnd() * 2.4, hx = x + (rnd() - 0.5) * (13.4 - w), hz = z + (rnd() - 0.5) * (13.4 - d); house(hx, hz, w, d, 'home'); strew(x, z, 3, 1, (a, b) => (rnd() < 0.5 ? box(a, b, 1.2, 1.2, 'crate', false, 1.2) : tree(['oak', 'birch'])(a, b)), [hx, hz, w + 3.2, d + 3.2]); }
    else if (k === 'farm') { house(x + (rnd() - 0.5), z + (rnd() - 0.5), 12, 9, 'barn'); }
    else if (k === 'wheat') strew(x, z, 2 + Math.floor(rnd() * 3), 1.6, (a, b) => disc(a, b, 0.8, 'hay', false, 1.4), null, 0.8);
    else if (k === 'pond') { const q = 4 + rnd() * 1.4; disc(x, z, q, 'pond', true); placed.push([x, z, q]); strew(x, z, 3, 0.9, (a, b) => (rnd() < 0.6 ? rock(a, b) : tree(['birch'])(a, b)), null, 1.5); }
    else if (k === 'camp') { for (const [a, b, w, d] of [[-3.6, -4.6, 4.6, 0.9], [4.6, -2.6, 0.9, 5], [-4.8, 3.2, 0.9, 4.4], [2.2, 4.9, 4.8, 0.9]]) box(x + a, z + b, w, d, 'sandbag', false, 1.25); box(x - 0.6, z - 0.4, 2.4, 2.4, 'crate', false, 1.9); box(x + 1.7, z + 1.6, 1.2, 1.2, 'crate', false, 1.2); loot.push([cm(x - 2.8), cm(z + 1.6), false], [cm(x + 2), cm(z - 2.4), false], [cm(x - 1.5), cm(z - 2.9), false]); }
    else if (k === 'forest') { strew(x, z, 9 + Math.floor(rnd() * 5), 1.25, tree(rnd() < 0.5 ? ['pine', 'pine', 'oak'] : ['oak', 'oak', 'birch'])); if (rnd() < 0.5) strew(x, z, 1, 1.4, rock, null, 1.5); }
    else { strew(x, z, Math.floor(rnd() * 4), 1.4, tree(['oak', 'birch', 'oak'])); strew(x, z, Math.floor(rnd() * 3), 1.6, rock, null, 1.5); if (rnd() < 0.2) strew(x, z, 1, 3, (a, b) => (rnd() < 0.5 ? box(a, b, 5.2, 0.5, 'board', false, 4.4) : box(a, b, 0.5, 5.2, 'board', false, 4.4)), null, 2.7); }
  }
  return finish({ cells, half, edge: half + 2.5, blocks, houses, land, loot });
}
// Sorts everything solid into 8 metre squares, so a question about one place looks only at what is near it.
const SQ = 8;
function finish(map) {
  const n = Math.ceil((map.edge * 2) / SQ) + 2, sq = Array.from({ length: n * n }, () => []), at = (v) => Math.max(0, Math.min(n - 1, Math.floor((v + map.edge) / SQ) + 1));
  map.blocks.forEach((b, i) => { b.i = i; const [x0, x1, z0, z1] = b.r ? [b.x - b.r, b.x + b.r, b.z - b.r, b.z + b.r] : [b.x0, b.x1, b.z0, b.z1]; for (let j = at(z0 - 0.6); j <= at(z1 + 0.6); j++) for (let k = at(x0 - 0.6); k <= at(x1 + 0.6); k++) sq[j * n + k].push(b); });
  map.squares = sq; map.n = n; map.seen = new Uint32Array(map.blocks.length); map.stamp = 0; return map;
}
const houseAt = (map, x, z) => map.houses.find((h) => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1) || null;
const nodes = (map) => { const l = []; for (let i = 0; i <= map.cells; i++) for (let j = 0; j <= map.cells; j++) l.push([-map.half + i * CELL, -map.half + j * CELL]); return l; };

// The first place a line meets something solid, as a fraction of its length, or 1. fat widens everything, walk counts low things too.
function cast(map, x, z, dx, dz, fat = 0, walk = false) {
  let best = 1; const { n, edge, squares, seen } = map, at = (v) => Math.max(0, Math.min(n - 1, Math.floor((v + edge) / SQ) + 1)), stamp = ++map.stamp, i0 = at(Math.min(x, x + dx)), i1 = at(Math.max(x, x + dx)), j0 = at(Math.min(z, z + dz)), j1 = at(Math.max(z, z + dz)), long = Math.hypot(dx, dz) || 1e-9;
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    if ((i1 - i0 > 1 || j1 - j0 > 1) && Math.abs(((i - 0.5) * SQ - edge - x) * dz - ((j - 0.5) * SQ - edge - z) * dx) / long > SQ * 0.75 + fat) continue; // squares the line does not touch
    for (const b of squares[j * n + i]) {
      if ((b.low && !walk) || seen[b.i] === stamp) continue; seen[b.i] = stamp;
      if (b.r) { const ox = x - b.x, oz = z - b.z, rad = b.r + fat, A = dx * dx + dz * dz, C = ox * ox + oz * oz - rad * rad, B = ox * dx + oz * dz; if (C < -1e-6) { best = 0; continue; } if (B >= 0 || A < 1e-12) continue; const D = B * B - A * C; if (D <= 0) continue; const t = (-B - Math.sqrt(D)) / A; if (t >= 0 && t < best) best = t; continue; }
      let t0 = 0, t1 = best;
      if (Math.abs(dx) < 1e-9) { if (x <= b.x0 - fat || x >= b.x1 + fat) continue; } else { let a = (b.x0 - fat - x) / dx, c = (b.x1 + fat - x) / dx; if (a > c) [a, c] = [c, a]; if (a > t0) t0 = a; if (c < t1) t1 = c; }
      if (Math.abs(dz) < 1e-9) { if (z <= b.z0 - fat || z >= b.z1 + fat) continue; } else { let a = (b.z0 - fat - z) / dz, c = (b.z1 + fat - z) / dz; if (a > c) [a, c] = [c, a]; if (a > t0) t0 = a; if (c < t1) t1 = c; }
      if (t0 < t1) best = t0;
    }
  }
  return best;
}

// ---------- one person ----------
const newBody = (x, z) => ({ x, z, a: 0, dash: 0, wait: 0, dx: 0, dz: 0, cool: 0, gun: 0, ammo: 0, shots: 0 });
function pushOut(p, map) {
  const at = (v) => Math.max(0, Math.min(map.n - 1, Math.floor((v + map.edge) / SQ) + 1));
  for (const b of map.squares[at(p.z) * map.n + at(p.x)]) {
    if (b.r) { const dx = p.x - b.x, dz = p.z - b.z, d = Math.hypot(dx, dz), m = b.r + R; if (d < m) { p.x = b.x + (d > 1e-6 ? dx / d : 1) * m; p.z = b.z + (d > 1e-6 ? dz / d : 0) * m; } continue; }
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
const PLAN = [[35, 72, 0.55, 2.5], [98, 126, 0.29, 5], [146, 166, 0.14, 9], [182, 200, 0, 18]]; // starts closing, closed, how big, damage a second
function makeZone(rnd, map) {
  const out = [{ x: 0, z: 0, r: map.half * 1.5 }], open = []; for (let i = 0; i <= map.cells; i++) for (let v = -map.half; v <= map.half; v += 4) open.push([-map.half + i * CELL, v], [v, -map.half + i * CELL]);
  for (const [, , k] of PLAN) { // always around a place on an open line, so the end is never inside a wall
    const p = out[out.length - 1], r = map.half * k, room = Math.max(0, Math.min(p.r, map.half * 0.95) - r) * 0.9, l = open.filter(([x, z]) => Math.hypot(x - p.x, z - p.z) <= room && Math.max(Math.abs(x), Math.abs(z)) + r * 0.6 <= map.half), c = l.length ? l[Math.floor(rnd() * l.length)] : [p.x, p.z]; out.push({ x: c[0], z: c[1], r });
  } return out;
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
  // Most loot is in houses and camps, some lies along the paths.
  const lanes = []; for (const [x, z] of nodes(map)) { if (x < map.half) lanes.push([x + CELL / 2, z]); if (z < map.half) lanes.push([x, z + CELL / 2]); } const kinds = [1, 2, ARMOR, MED, 3, 1, 2, ARMOR, MED, ARMOR];
  const all = shuffle(map.loot.slice(), rnd).concat(shuffle(lanes, rnd).slice(0, Math.round(count * 1.6) + 6)); all.forEach(([x, z], i) => { const p = { x, z }; pushOut(p, map); addItem(g, kinds[i % kinds.length], p.x, p.z); }); map.loot = [];
  g.drops = [40, 104].map((t, i) => { const ring = g.rings[i + 1], l = nodes(map).filter(([x, z]) => Math.hypot(x - ring.x, z - ring.z) < Math.max(ring.r * 0.75, 12)), c = l.length ? l[Math.floor(rnd() * l.length)] : [ring.x, ring.z]; return { t, x: c[0], z: c[1] }; });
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
  // Supply drops: seen coming down for eight seconds, then a rail gun, armour and health.
  for (const d of g.drops) { if (!d.seen && g.t >= d.t - 8) { d.seen = true; g.ev.push({ k: 'drop', x: d.x, z: d.z, in: 8 }); } if (!d.down && g.t >= d.t) { d.down = true; addItem(g, 3, d.x, d.z); addItem(g, ARMOR, d.x + 1.1, d.z - 1); addItem(g, ARMOR, d.x - 1.2, d.z - 0.8); addItem(g, MED, d.x, d.z + 1.4); } }
  const z = zoneAt(g.rings, g.t); for (const p of folk) if (p.alive && Math.hypot(p.x - z.x, p.z - z.z) > z.r) hurt(g, p, z.dps * DT, -1);
}
// Best first. People who went out on the same tick are split by knockouts, then damage dealt, then a draw.
function ranking(g) { const lot = new Map(g.players.map((p) => [p, g.rnd()])); return g.players.slice().sort((a, b) => (b.alive ? Infinity : b.out) - (a.alive ? Infinity : a.out) || b.kills - a.kills || b.dealt - a.dealt || lot.get(a) - lot.get(b)).map((p) => p.id); }

module.exports = { TICK, DT, CELL, R, SPEED, DASH_WAIT, HP, SHIELD, FIRE, DASH, SWAP, GUNS, MED, ARMOR, PLAN, makeRng, makeMap, finish, houseAt, nodes, cast, newBody, moveBody, fire, zoneAt, newGame, addItem, living, over, act, advance, ranking };

'use strict';
// The rules of the rug. Pure: the same seed and the same moves always give the same round, so a finished round can be replayed
// by anybody. Used by the server, the page and the tests.
//
// Every turn, everybody's move happens at once, in this order:
//   1. Steps. Two people stepping onto the same tile, or swapping places, bounce and stay put.
//   2. Shoves. A shove hits whoever is on the next tile now, and sends them two tiles. If they braced, the shover goes flying instead.
//   3. The rug. Tiles that were loose are pulled, along with anybody on them. Then the next tiles come loose.
const DIRS = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // up, right, down, left
const PUSH = 2, GONE = 0, SOLID = 1, LOOSE = 2;

// sfc32, seeded with the first 128 bits of a hex seed.
function makeRng(hex) {
  let [a, b, c, d] = [0, 8, 16, 24].map((i) => parseInt(hex.slice(i, i + 8), 16) | 0);
  const next = () => { const t = (((a + b) | 0) + d) | 0; d = (d + 1) | 0; a = b ^ (b >>> 9); b = (c + (c << 3)) | 0; c = (c << 21) | (c >>> 11); c = (c + t) | 0; return (t >>> 0) / 4294967296; };
  for (let i = 0; i < 15; i++) next();
  return next;
}
function shuffle(list, rnd) { for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; } return list; }

const sizeFor = (n) => Math.max(6, Math.min(16, Math.ceil(Math.sqrt(n * 4.6))));
const turnsFor = (n) => 16 + Math.round(Math.sqrt(n) * 2);

function newRound(seed, count) {
  if (!/^[0-9a-f]{32,}$/.test(seed)) throw new Error('The seed must be hex.');
  const rnd = makeRng(seed), size = sizeFor(count), total = size * size;
  // The order tiles are pulled in: roughly from the outside in, towards a spot nobody is told about.
  const eye = [size * (0.25 + rnd() * 0.5), size * (0.25 + rnd() * 0.5)], score = [];
  for (let i = 0; i < total; i++) score.push([i, Math.max(Math.abs((i % size) + 0.5 - eye[0]), Math.abs(Math.floor(i / size) + 0.5 - eye[1])) / size + rnd() * 0.3]);
  const order = score.sort((a, b) => b[1] - a[1]).map((x) => x[0]);
  const s = { size, last: turnsFor(count), turn: 0, tiles: new Array(total).fill(SOLID), order, cut: 0, players: [], rnd };
  // Everybody starts as far from the others as a few tries allow.
  for (let id = 0; id < count; id++) {
    let best = null, far = -1;
    for (let k = 0; k < 14; k++) {
      const x = Math.floor(rnd() * size), y = Math.floor(rnd() * size);
      const d = s.players.reduce((m, p) => Math.min(m, Math.abs(p.x - x) + Math.abs(p.y - y)), 99);
      if (d > far) { far = d; best = [x, y]; }
    }
    if (far === 0) { const free = s.tiles.map((_, i) => i).filter((i) => !s.players.some((p) => p.y * size + p.x === i)); const i = free[Math.floor(rnd() * free.length)]; best = [i % size, Math.floor(i / size)]; }
    s.players.push({ id, x: best[0], y: best[1], alive: true, kos: 0, out: 0 });
  }
  loosen(s);
  return s;
}

// How many tiles should be gone by the end of a turn.
const goneBy = (s, turn) => (turn >= s.last ? s.tiles.length : Math.floor(s.tiles.length * Math.pow(turn / s.last, 1.25)));
function loosen(s) { const to = goneBy(s, s.turn + 1), out = []; for (; s.cut < to; s.cut++) { s.tiles[s.order[s.cut]] = LOOSE; out.push(s.order[s.cut]); } return out; }

const tileAt = (s, x, y) => (x < 0 || y < 0 || x >= s.size || y >= s.size ? GONE : s.tiles[y * s.size + x]);
const living = (s) => s.players.filter((p) => p.alive);
const over = (s) => living(s).length <= 1;

// A move is { a: 'step' | 'shove' | 'brace', d: 0..3 }. Anything else means standing still.
function cleanMove(m) {
  if (!m || typeof m !== 'object') return null;
  if (m.a === 'brace') return { a: 'brace' };
  return (m.a === 'step' || m.a === 'shove') && Number.isInteger(m.d) && m.d >= 0 && m.d < 4 ? { a: m.a, d: m.d } : null;
}

// Plays one turn. moves: { playerId: move }. Returns what happened, in order, for the page to act out.
function playTurn(s, moves) {
  s.turn++;
  const ev = [], alive = living(s), mv = new Map(alive.map((p) => [p, cleanMove(moves[p.id])])), key = (x, y) => y * s.size + x;
  const at = new Map(alive.map((p) => [key(p.x, p.y), p]));

  // 1. steps
  const want = new Map(), claims = new Map();
  for (const p of alive) {
    const m = mv.get(p); if (!m || m.a !== 'step') continue;
    const x = p.x + DIRS[m.d][0], y = p.y + DIRS[m.d][1];
    if (tileAt(s, x, y) === GONE) continue; // nobody walks off by accident
    want.set(p, key(x, y)); claims.set(key(x, y), (claims.get(key(x, y)) || 0) + 1);
  }
  const go = new Set([...want.keys()].filter((p) => { const o = at.get(want.get(p)); return claims.get(want.get(p)) === 1 && !(o && want.get(o) === key(p.x, p.y)); }));
  for (let again = true; again;) { again = false; for (const p of go) { const o = at.get(want.get(p)); if (o && !go.has(o)) { go.delete(p); again = true; } } }
  for (const [p, k] of want) if (!go.has(p)) ev.push({ k: 'bump', p: p.id, d: mv.get(p).d });
  for (const p of go) { const k = want.get(p); p.x = k % s.size; p.y = Math.floor(k / s.size); ev.push({ k: 'step', p: p.id, x: p.x, y: p.y }); }

  // 2. shoves
  const now = new Map(alive.map((p) => [key(p.x, p.y), p])), push = new Map(), hitBy = new Map();
  const shove = (who, d, sign, by) => { const v = push.get(who) || [0, 0]; v[0] += DIRS[d][0] * PUSH * sign; v[1] += DIRS[d][1] * PUSH * sign; push.set(who, v); hitBy.set(who, (hitBy.get(who) || new Set()).add(by)); };
  for (const p of alive) {
    const m = mv.get(p); if (m && m.a === 'brace') ev.push({ k: 'brace', p: p.id });
    if (!m || m.a !== 'shove') continue;
    const x = p.x + DIRS[m.d][0], y = p.y + DIRS[m.d][1], t = x < 0 || y < 0 || x >= s.size || y >= s.size ? null : now.get(key(x, y));
    const held = !!t && !!mv.get(t) && mv.get(t).a === 'brace';
    ev.push({ k: 'shove', p: p.id, d: m.d, t: t ? t.id : -1, held });
    if (t) { if (held) shove(p, m.d, -1, t); else shove(t, m.d, 1, p); }
  }
  // Everybody pushed slides a tile at a time, together. Running into somebody stops you.
  const clamp = (n) => Math.max(-3, Math.min(3, n)), out = (p, how) => {
    p.alive = false; p.out = s.turn; const by = [...(hitBy.get(p) || [])]; by.forEach((b) => { b.kos++; });
    ev.push({ k: how, p: p.id, x: p.x, y: p.y, by: by.map((b) => b.id) });
  };
  let sliding = shuffle([...push.keys()], s.rnd).map((p) => ({ p, v: push.get(p).map(clamp), from: [p.x, p.y] }));
  const spots = new Set(now.keys()), moved = sliding.slice();
  while ((sliding = sliding.filter((o) => o.v[0] || o.v[1])).length) {
    let waiting = sliding, progress = true;
    while (waiting.length && progress) {
      progress = false; const still = [];
      for (const o of waiting) {
        const ax = Math.abs(o.v[0]) >= Math.abs(o.v[1]) ? 0 : 1, st = Math.sign(o.v[ax]), x = o.p.x + (ax ? 0 : st), y = o.p.y + (ax ? st : 0);
        if (tileAt(s, x, y) !== GONE && spots.has(key(x, y))) { still.push(o); continue; }
        spots.delete(key(o.p.x, o.p.y)); o.p.x = x; o.p.y = y; o.v[ax] -= st; progress = true;
        if (tileAt(s, x, y) === GONE) { o.v = [0, 0]; o.fell = true; } else spots.add(key(x, y));
      }
      waiting = still;
    }
    waiting.forEach((o) => { o.v = [0, 0]; });
  }
  for (const o of moved) { if (o.fell) out(o.p, 'fall'); else if (o.p.x !== o.from[0] || o.p.y !== o.from[1]) ev.push({ k: 'slide', p: o.p.id, x: o.p.x, y: o.p.y }); }

  // 3. the rug
  const pulled = []; s.tiles.forEach((t, i) => { if (t === LOOSE) { s.tiles[i] = GONE; pulled.push(i); } });
  if (pulled.length) ev.push({ k: 'pull', tiles: pulled });
  for (const p of alive) if (p.alive && tileAt(s, p.x, p.y) === GONE) out(p, 'drop');
  if (!over(s)) loosen(s);
  return ev;
}

// Best first. People who went out on the same turn are split by knockouts, then by a draw from the seed.
function ranking(s) {
  const draw = new Map(s.players.map((p) => [p, s.rnd()]));
  return s.players.slice().sort((a, b) => (b.alive ? Infinity : b.out) - (a.alive ? Infinity : a.out) || b.kos - a.kos || draw.get(a) - draw.get(b)).map((p) => p.id);
}

const view = (s) => ({ size: s.size, last: s.last, turn: s.turn, tiles: s.tiles.join(''), players: s.players.map((p) => [p.x, p.y, p.alive ? 1 : 0, p.kos]) });

// Plays a stored round again. log: one moves object for each turn.
function replay(seed, count, log) { const s = newRound(seed, count); for (const m of log) playTurn(s, m); return { state: s, ranking: ranking(s) }; }

module.exports = { DIRS, GONE, SOLID, LOOSE, newRound, playTurn, ranking, replay, view, living, over, tileAt, cleanMove, sizeFor, turnsFor };

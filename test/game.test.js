'use strict';
const assert = require('node:assert'), crypto = require('node:crypto');
const G = require('../shared/game'), { botMove } = require('../server/bots');
const seed = () => crypto.randomBytes(16).toString('hex');
// A bare board with everybody where the test wants them, and nothing about to be pulled.
function board(spots, loose = []) {
  const s = G.newRound('0123456789abcdef0123456789abcdef', spots.length);
  s.tiles.fill(G.SOLID); s.cut = 0; s.last = 1000; loose.forEach(([x, y]) => { s.tiles[y * s.size + x] = G.LOOSE; });
  spots.forEach(([x, y], i) => Object.assign(s.players[i], { x, y })); return s;
}
const pos = (s, i) => [s.players[i].x, s.players[i].y], U = 0, R = 1, D = 2, L = 3, step = (d) => ({ a: 'step', d }), shove = (d) => ({ a: 'shove', d }), brace = { a: 'brace' };
let s;
// steps
s = board([[2, 2], [4, 2]]); G.playTurn(s, { 0: step(R), 1: step(L) }); assert.deepEqual([pos(s, 0), pos(s, 1)], [[2, 2], [4, 2]], 'same tile: both bounce');
s = board([[2, 2], [3, 2]]); G.playTurn(s, { 0: step(R), 1: step(L) }); assert.deepEqual([pos(s, 0), pos(s, 1)], [[2, 2], [3, 2]], 'no swapping');
s = board([[2, 2], [3, 2]]); G.playTurn(s, { 0: step(R), 1: step(R) }); assert.deepEqual([pos(s, 0), pos(s, 1)], [[3, 2], [4, 2]], 'following works');
s = board([[2, 2], [3, 2]]); G.playTurn(s, { 0: step(R) }); assert.deepEqual(pos(s, 0), [2, 2], 'cannot step onto somebody');
s = board([[0, 0], [5, 5]]); G.playTurn(s, { 0: step(L) }); assert.ok(s.players[0].alive, 'nobody walks off the edge');
// shoves
s = board([[1, 2], [2, 2]]); G.playTurn(s, { 0: shove(R) }); assert.deepEqual([pos(s, 0), pos(s, 1)], [[1, 2], [4, 2]], 'two tiles');
s = board([[2, 2], [3, 2]]); G.playTurn(s, { 0: shove(R), 1: brace }); assert.deepEqual([pos(s, 0), pos(s, 1)], [[0, 2], [3, 2]], 'a brace sends the shover back');
s = board([[1, 2], [2, 2]]); G.playTurn(s, { 0: shove(R), 1: step(D) }); assert.deepEqual(pos(s, 1), [2, 3], 'stepping away dodges');
s = board([[1, 2], [3, 2]]); G.playTurn(s, { 0: shove(R), 1: step(L) }); assert.deepEqual(pos(s, 1), [4, 2], 'stepping into a shove gets you shoved');
s = board([[2, 2], [3, 2]]); G.playTurn(s, { 0: shove(R), 1: shove(L) }); assert.deepEqual([pos(s, 0), pos(s, 1)], [[0, 2], [5, 2]], 'both fly');
s = board([[0, 2], [1, 2], [3, 2]]); G.playTurn(s, { 0: shove(R) }); assert.deepEqual([pos(s, 1), pos(s, 2)], [[2, 2], [3, 2]], 'running into somebody stops you');
s = board([[4, 2], [5, 2], [0, 0]]); let ev = G.playTurn(s, { 0: shove(R) }); assert.ok(!s.players[1].alive && s.players[0].kos === 1 && ev.some((e) => e.k === 'fall' && e.by[0] === 0), 'over the edge is a knockout');
s = board([[2, 2], [3, 2], [0, 0]], [[5, 2]]); ev = G.playTurn(s, { 0: shove(R) }); assert.ok(!s.players[1].alive && s.players[0].kos === 1 && ev.some((e) => e.k === 'drop'), 'onto a loose tile too');
s = board([[2, 2], [5, 5]], [[2, 2]]); G.playTurn(s, { 0: brace }); assert.ok(!s.players[0].alive, 'bracing does not save you from the rug');
// junk moves
for (const m of [null, 5, 'step', { a: 'step' }, { a: 'step', d: 9 }, { a: 'fly', d: 1 }, { a: 'shove', d: 1.5 }]) assert.equal(G.cleanMove(m), null);
// whole rounds: always end, never two on a tile, one winner, and replay to the same result
let turns = 0; const N = 400;
for (let r = 0; r < N; r++) {
  const sd = seed(), n = 2 + (r % 47), g = G.newRound(sd, n), log = [];
  assert.equal(new Set(g.players.map((p) => p.y * g.size + p.x)).size, n, 'a tile each');
  while (!G.over(g)) {
    const m = {}; G.living(g).forEach((p) => { m[p.id] = botMove(g, p); }); log.push(m); G.playTurn(g, m);
    const l = G.living(g); assert.equal(new Set(l.map((p) => p.y * g.size + p.x)).size, l.length, 'one to a tile'); l.forEach((p) => assert.notEqual(G.tileAt(g, p.x, p.y), G.GONE)); assert.ok(g.turn <= g.last);
  }
  turns += g.turn; const rank = G.ranking(g); assert.equal(new Set(rank).size, n); if (G.living(g).length) assert.equal(rank[0], G.living(g)[0].id);
  assert.deepEqual(G.replay(sd, n, JSON.parse(JSON.stringify(log))).ranking, rank, 'replays the same');
}
{ const g = G.newRound(seed(), 5); while (!G.over(g)) G.playTurn(g, {}); assert.ok(g.turn <= g.last, 'ends even if nobody plays'); }
console.log('Game tests passed. Average round: ' + (turns / N).toFixed(1) + ' turns');

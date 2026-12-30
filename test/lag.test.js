'use strict';
// Plays the page's prediction against the server's rules over a pretend line with delay, jitter and out-of-step clocks, and measures how
// far the two ever disagree. Nothing here waits: time is counted, not spent.
const assert = require('node:assert'), S = require('../shared/sim'), W = require('../shared/wire');
(async () => {
  const { makePredictor } = await import('../src/game/predict.js');
  for (const [ping, jitter] of [[40, 5], [120, 25], [250, 60]]) {
    const g = S.newGame('00112233445566778899aabbccddeeff', 2), me = g.players[0]; g.items.clear(); g.players[1].hp = 1e9;
    const up = [], down = [], q = []; let pr = null, credit = 8, ack = 0, worst = 0, sum = 0, n = 0, lastUp = 0, lastDown = 0, tServer = 0, tPage = 7, inp = null, shots = 0; const delay = () => ping / 2 + Math.random() * jitter;
    const view = () => W.readView(new DataView(W.packView(g, me, ack, S.zoneAt(g.rings, 0), []))); pr = makePredictor(g.map, 0, view());
    for (let t = 0; t < 60000; t++) {
      if (t >= tPage) { tPage += 1000 / 30; if (!inp || Math.random() < 0.08) inp = { mx: Math.random() * 2 - 1, mz: Math.random() * 2 - 1, a: Math.random() * 6.28, b: (Math.random() < 0.6 ? 1 : 0) | (Math.random() < 0.2 ? 2 : 0) }; const r = pr.step(inp); if (r.shot) shots++; lastUp = Math.max(lastUp, t + delay()); up.push([lastUp, W.packInput(r.seq, r.input)]); } // one after another, as TCP delivers them
      while (up.length && up[0][0] <= t) q.push(W.readInput(new DataView(up.shift()[1])));
      if (t >= tServer) { tServer += 1000 / 30; credit = Math.min(8, credit + 1); for (let i = 0; i < 3 && q.length && credit >= 1; i++) { const x = q.shift(); credit--; ack = x.seq; S.act(g, me, x); if (q.length < 2) break; } lastDown = Math.max(lastDown, t + delay()); down.push([lastDown, W.packView(g, me, ack, S.zoneAt(g.rings, 0), [])]); }
      while (down.length && down[0][0] <= t) { pr.correct(W.readView(new DataView(down.shift()[1]))); worst = Math.max(worst, pr.off); sum += pr.off; n++; }
    }
    assert.ok(worst < 0.02, 'prediction is off by ' + worst); assert.ok(Math.abs(me.fired - shots) < 6, 'shots agree'); console.log('Ping ' + ping + ' ms, jitter ' + jitter + ' ms: your character is never more than ' + (worst * 100).toFixed(1) + ' cm from where the server has it');
  }
})().catch((e) => { console.error(e); process.exit(1); });

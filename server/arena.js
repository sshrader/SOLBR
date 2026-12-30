'use strict';
// Runs the rounds: a lobby, then the fight, then the result, for ever. Knows nothing about HTTP or Solana.
//
// Pages send only what their player is pressing. Everything else, where people are, what hits, who is out, is worked out here thirty
// times a second. Each page is sent only what is near its own player, so there is nothing hidden in the data for a cheat to find.
const crypto = require('crypto');
const S = require('../shared/sim'), W = require('../shared/wire');
const { makeBot, NAMES } = require('./bots');
const S1 = (v) => Math.round(v * 10) / 10, SIGHT = 26, EARSHOT = 34, BURST = 8; // metres, metres, and how many late inputs may be caught up at once

// opts: { cast(event, data), tell(id, event, data), online(id), prize() -> { lamports, need, damage }, onEnd(result), cfg }
function makeArena(opts) {
  const c = { lobbyMs: 25000, overMs: 11000, readyMs: 4000, fill: 12, least: 1, max: 24, perIp: 2, lateMs: 4000, rate: 1, watchers: 400, ...opts.cfg };
  const queue = new Map(), lines = new Map(); // lines: visitor id -> their open connection to the fight
  let phase = 'lobby', until = 0, n = opts.first || 1, round = null, timer = null, loop = null, shut = false, lastOver = null;
  const left = () => (until ? Math.max(0, until - Date.now()) : null);
  const later = (ms, fn) => { clearTimeout(timer); until = Date.now() + ms; timer = setTimeout(() => { try { fn(); } catch (e) { console.error('Round stopped:', e); reset(); } }, ms); };

  const person = (q) => ({ name: q.name, bot: !!q.bot, wallet: !!q.eligible });
  const lobbyView = () => ({ n, left: phase === 'lobby' ? left() : null, max: c.max, fill: c.fill, shut, least: c.least, people: [...queue.values()].slice(0, c.max).map(person), waiting: Math.max(0, queue.size - c.max) });
  const roundView = () => { const { g } = round; return { n: round.n, prize: round.prize, left: phase === 'live' && !g.ticks ? left() : 0, people: round.seats.map(person), out: g.players.map((p) => (p.alive ? 0 : 1)), kills: g.players.map((p) => p.kills), map: { cells: g.map.cells, half: g.map.half, edge: g.map.edge, land: g.map.land, houses: g.map.houses, blocks: g.map.blocks.map((b) => (b.r ? [b.x, b.z, b.r, b.kind, b.low ? 1 : 0, S1(b.h)] : [b.x0, b.x1, b.z0, b.z1, b.kind, b.low ? 1 : 0, S1(b.h)])) }, items: [...g.items.values()].map((i) => [i.id, i.kind, i.x, i.z]) }; };
  const seatOf = (id) => (round ? round.seats.findIndex((x) => x.id === id) : -1);
  const snapshot = (id) => ({ phase, lobby: lobbyView(), round: round ? roundView() : null, over: phase === 'over' ? lastOver : null, me: { seat: seatOf(id), queued: queue.has(id) } });

  /* ---------- the lobby ---------- */
  function consider() {
    if (phase !== 'lobby') return;
    if (shut || queue.size < c.least) { if (until) { clearTimeout(timer); until = 0; } } else if (!until) later(c.lobbyMs, start);
    opts.cast('lobby', lobbyView());
  }
  function join(q) {
    if (shut) return { error: 'The island is closed for now. Come back soon.' };
    if ([...queue.values()].filter((x) => x.id !== q.id && x.ip === q.ip).length >= c.perIp) return { error: 'Only ' + c.perIp + ' players can join from one connection.' };
    // One seat for each wallet: joining again from another browser moves the seat there.
    if (q.wallet) for (const x of [...queue.values()]) if (x.id !== q.id && x.wallet === q.wallet) { queue.delete(x.id); opts.tell(x.id, 'left', { why: 'Your wallet joined from another window.' }); }
    queue.set(q.id, q); consider(); return { ok: true };
  }
  function leave(id) { if (queue.delete(id)) consider(); return { ok: true }; }

  function start() {
    const seated = [...queue.values()].filter((q) => opts.online(q.id)).slice(0, c.max); for (const q of [...queue.values()]) if (!opts.online(q.id) || seated.includes(q)) queue.delete(q.id);
    until = 0; if (seated.length < c.least || shut) { for (const q of seated) queue.set(q.id, q); return consider(); }
    const seats = seated.map((q) => ({ ...q })), names = NAMES.slice().sort(() => Math.random() - 0.5);
    for (let i = 0; seats.length < Math.max(c.fill, 2); i++) seats.push({ id: 'bot' + i, name: names[i % names.length] + (i >= names.length ? ' 2' : ''), bot: true, think: makeBot() });
    seats.sort(() => Math.random() - 0.5);
    // The prize is fixed now, and nothing that happens to the pot during the round changes it.
    const p = opts.prize(), wallets = new Set(seats.filter((x) => x.eligible && x.wallet).map((x) => x.wallet)).size, seed = crypto.randomBytes(32).toString('hex');
    round = { n, seed, seats, g: S.newGame(seed, seats.length), prize: { lamports: wallets >= p.need ? p.lamports : 0, pot: p.lamports ? Math.max(p.pot || 0, p.lamports) : p.pot || 0, need: p.need, damage: p.damage || 0, wallets } };
    seats.forEach((x, i) => { if (!x.bot) { opts.tell(x.id, 'seat', { seat: i }); const l = lines.get(x.id); if (l) { l.q = []; l.ack = 0; l.credit = BURST; } } });
    for (const l of lines.values()) l.later = []; phase = 'live'; later(c.readyMs, fight); opts.cast('round', roundView()); clearTimeout(loop); const wait = () => { if (phase !== 'live' || round.g.ticks) return; show([]); loop = setTimeout(wait, 150); }; wait();
  }

  /* ---------- the fight ---------- */
  function fight() {
    clearTimeout(loop); until = 0; const t0 = performance.now(); let done = 0; for (const l of lines.values()) { l.q = []; l.credit = BURST; }
    const wake = () => {
      loop = setTimeout(wake, 1000 / S.TICK / 2); const due = Math.floor(((performance.now() - t0) / 1000) * S.TICK * c.rate);
      try { if (due - done > 15 * c.rate) done = due - Math.ceil(c.rate); while (done < due && phase === 'live') { done++; tick(); } } catch (e) { console.error('Round stopped:', e); reset(); }
    }; wake();
  }
  function tick() {
    const { g, seats } = round;
    for (const p of g.players) {
      if (!p.alive) continue; const x = seats[p.id]; if (x.bot) { S.act(g, p, x.think(g, p)); continue; }
      const l = lines.get(x.id); if (!l) continue;
      // One input a tick. A few late ones may be caught up, but over time nobody gets more turns than there were ticks.
      l.credit = Math.min(BURST, l.credit + 1); for (let i = 0; i < 3 && l.q.length && l.credit >= 1 && p.alive; i++) { const inp = l.q.shift(); l.credit--; l.ack = inp.seq; S.act(g, p, inp); if (l.q.length < 2) break; }
    }
    S.advance(g); const ev = g.ev; g.ev = []; show(ev); if (S.over(g)) finish();
  }
  // Somebody inside a house you are not in, with a wall between you, is not sent at all.
  const indoors = (g, p, q) => { const h = S.houseAt(g.map, q.x, q.z); return !!h && h !== S.houseAt(g.map, p.x, p.z) && S.cast(g.map, p.x, p.z, q.x - p.x, q.z - p.z) < 1; };
  // Whoever is worth watching: the living player with the most knockouts, people before bots, and nobody who has closed the page.
  function star() { const { g, seats } = round; if (round.star != null && g.players[round.star].alive && g.t - round.starAt < 12) return g.players[round.star]; const dull = (p) => (seats[p.id].bot ? 1 : lines.has(seats[p.id].id) ? 0 : 2), p = S.living(g).sort((a, b) => dull(a) - dull(b) || b.kills - a.kills)[0] || g.players[0]; round.star = p.id; round.starAt = g.t; return p; }
  function show(ev) {
    const { g, seats } = round, zone = S.zoneAt(g.rings, g.t), made = new Map(), who = star(), near = (a, x, z, d) => Math.abs(a.x - x) < d && Math.abs(a.z - z) < d;
    const eyes = (p, ack) => { // one view for each pair of eyes, shared by everybody watching through them
      const key = p.id + ':' + ack; if (made.has(key)) return made.get(key);
      const list = ev.filter((e) => e.k === 'kill' || e.k === 'item' || e.k === 'take' || e.k === 'drop' || near(p, e.x, e.z, EARSHOT)); const out = [Buffer.from(W.packView(g, p, ack, zone, g.players.filter((q) => q !== p && q.alive && near(p, q.x, q.z, SIGHT) && !indoors(g, p, q)))), list.length ? JSON.stringify(list, (k, v) => (typeof v === 'number' ? Math.round(v * 1000) / 1000 : v)) : null]; made.set(key, out); return out;
    };
    const send = (l, [view, list]) => { if (l.ws.readyState !== 1) return; if (list) l.ws.send(list); if (l.ws.bufferedAmount < 16384) l.ws.send(view); else if (l.ws.bufferedAmount > 1048576) l.ws.terminate(); }; // a slow line skips views, never events
    const at = Date.now();
    for (const [id, l] of lines) {
      const s = seatOf(id); if (s >= 0) { send(l, eyes(g.players[s].alive ? g.players[s] : who, g.players[s].alive ? l.ack : 0)); continue; }
      // People who are only watching see it a few seconds late, so a second window is no use as a spy.
      l.later.push([at + c.lateMs / c.rate, eyes(who, 0)]); while (l.later.length && l.later[0][0] <= at) send(l, l.later.shift()[1]);
    }
  }

  function finish() {
    clearTimeout(loop); const { g, seats, prize } = round, rank = S.ranking(g), place = []; rank.forEach((i, k) => { place[i] = k + 1; });
    // The prize goes to the best placed signed-in wallet, so a guest or a bot can win the round but never the money.
    // It has to have fought, too: otherwise the way to win is to open many windows and leave them alone.
    const w = prize.lamports > 0 ? rank.find((i) => seats[i].eligible && seats[i].wallet && g.players[i].dealt >= prize.damage) : undefined;
    const result = { n: round.n, at: Date.now(), seconds: Math.round(g.t), winner: rank[0], rank, people: seats.map((x, i) => { const p = g.players[i]; return { ...person(x), place: place[i], kos: p.kills, damage: Math.round(p.dealt), shots: p.fired, hits: p.hits }; }), prize, paid: w === undefined ? null : { seat: w, wallet: seats[w].wallet, lamports: prize.lamports } };
    phase = 'over'; n++;
    lastOver = { ...result, note: prize.lamports > 0 && w === undefined ? 'Nobody signed in did the ' + prize.damage + ' damage it takes to win the prize, so it stays in the pot.' : null }; try { const r = opts.onEnd({ ...result, seats }); if (r && r.note) lastOver.note = r.note; } catch (e) { console.error('Could not save round ' + round.n + ':', e); lastOver.paid = null; lastOver.note = 'The prize could not be recorded, so it stays in the pot.'; }
    later(c.overMs, reset); opts.cast('over', lastOver);
  }
  function reset() { clearTimeout(timer); clearTimeout(loop); phase = 'lobby'; until = 0; round = null; consider(); }

  /* ---------- connections ---------- */
  function connect(id, ws) {
    const old = lines.get(id); if (!old && lines.size >= c.watchers + c.max) return ws.close(1013, 'full'); if (old) old.ws.close(4000, 'replaced');
    const l = { ws, q: [], ack: 0, credit: BURST, later: [] }; lines.set(id, l);
    ws.on('message', (d, binary) => { if (!binary || l.q.length >= 30) return; const b = Buffer.isBuffer(d) ? d : Buffer.from(d), i = W.readInput(new DataView(b.buffer, b.byteOffset, b.byteLength)); if (i && i.seq > l.ack && (!l.q.length || i.seq > l.q[l.q.length - 1].seq)) l.q.push(i); });
    ws.on('close', () => { if (lines.get(id) === l) lines.delete(id); }); ws.on('error', () => ws.terminate());
  }

  return {
    join, leave, snapshot, connect,
    get phase() { return phase; }, get n() { return n; }, get round() { return round; },
    close(v) { shut = !!v; if (shut) for (const id of [...queue.keys()]) { queue.delete(id); opts.tell(id, 'left', { why: 'The island is closed for now.' }); } consider(); },
    get shut() { return shut; }, stop() { clearTimeout(timer); clearTimeout(loop); for (const l of lines.values()) l.ws.close(1001); },
  };
}
module.exports = { makeArena };

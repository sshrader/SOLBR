'use strict';
// Runs the rounds: a lobby, then turns, then the result, for ever. Knows nothing about HTTP or Solana.
//
// Everybody picks a move in secret and the server plays them all at once, so a slow connection costs nothing as long as the pick
// arrives before the turn ends. Picks are never sent to anybody until the turn is played.
const crypto = require('crypto');
const G = require('../shared/game');
const { botMove, NAMES } = require('./bots');

// opts: { cast(event, data), tell(id, event, data), online(id), prize() -> { lamports, need }, onEnd(result), cfg }
function makeArena(opts) {
  const c = { lobbyMs: 25000, turnMs: 6000, actMs: 1500, overMs: 12000, quickMs: 2600, least: 1, fill: 12, max: 48, perIp: 2, ...opts.cfg };
  const queue = new Map(); // id -> { id, name, wallet, ip, eligible, at }
  let phase = 'lobby', until = 0, n = opts.first || 1, round = null, timer = null, shut = false, lastOver = null, seed = crypto.randomBytes(32).toString('hex');
  const commit = (s) => crypto.createHash('sha256').update(s).digest('hex');
  const left = () => (until ? Math.max(0, until - Date.now()) : null);
  const later = (ms, fn) => { clearTimeout(timer); until = Date.now() + ms; timer = setTimeout(() => { try { fn(); } catch (e) { console.error('Round stopped:', e); reset(); } }, ms); };

  const person = (q) => ({ name: q.name, bot: !!q.bot, wallet: !!q.eligible });
  const lobbyView = () => ({ n, left: phase === 'lobby' ? left() : null, max: c.max, fill: c.fill, commit: commit(seed), shut, least: c.least, people: [...queue.values()].slice(0, c.max).map(person), waiting: Math.max(0, queue.size - c.max) });
  const roundView = () => ({ n: round.n, prize: round.prize, commit: round.commit, left: left(), acting: 0, turnMs: c.turnMs, people: round.seats.map(person), ...G.view(round.g) });
  // Everything a page needs when it opens or reconnects.
  function snapshot(id) {
    const s = round && round.seats.findIndex((x) => x.id === id);
    return { phase, lobby: lobbyView(), round: round ? roundView() : null, over: phase === 'over' ? lastOver : null, me: { seat: round && s >= 0 ? s : -1, queued: queue.has(id), pick: round && s >= 0 ? round.moves[s] || null : null } };
  }
  const lobby = () => opts.cast('lobby', lobbyView());

  // Only people with the page open get a seat. Somebody who has just reloaded has until the count ends to come back.
  const here = () => [...queue.values()].filter((q) => opts.online(q.id));
  function consider() {
    if (phase !== 'lobby') return;
    if (shut || queue.size < c.least) { if (until) { clearTimeout(timer); until = 0; } } else if (!until) later(c.lobbyMs, start);
    lobby();
  }
  function join(q) {
    if (shut) return { error: 'The rug is rolled up for now. Come back soon.' };
    const same = [...queue.values()].filter((x) => x.id !== q.id && x.ip === q.ip);
    if (same.length >= c.perIp) return { error: 'Only ' + c.perIp + ' players can join from one connection.' };
    // One seat for each wallet: joining again from another browser moves the seat there.
    if (q.wallet) for (const x of [...queue.values()]) if (x.id !== q.id && x.wallet === q.wallet) { queue.delete(x.id); opts.tell(x.id, 'left', { why: 'Your wallet joined from another window.' }); }
    queue.set(q.id, { ...q, at: (queue.get(q.id) || q).at || Date.now() });
    consider(); return { ok: true };
  }
  function leave(id) { const had = queue.delete(id); if (had) consider(); return { ok: true }; }

  function start() {
    const seated = here().slice(0, c.max); for (const q of [...queue.values()]) if (!opts.online(q.id) || seated.includes(q)) queue.delete(q.id);
    until = 0;
    if (seated.length < c.least || shut) { for (const q of seated) queue.set(q.id, q); return consider(); }
    const seats = seated.map((q) => ({ ...q })), names = NAMES.slice().sort(() => Math.random() - 0.5);
    for (let i = 0; seats.length < Math.max(c.fill, 2); i++) seats.push({ id: 'bot' + i, name: names[i % names.length] + (i >= names.length ? ' ' + (1 + Math.floor(i / names.length)) : ''), bot: true });
    seats.sort(() => Math.random() - 0.5);
    // The prize is fixed now, and nothing that happens to the pot during the round changes it.
    const p = opts.prize(), wallets = new Set(seats.filter((x) => x.eligible && x.wallet).map((x) => x.wallet)).size;
    round = { n, seed, commit: commit(seed), seats, moves: {}, log: [], g: G.newRound(seed, seats.length), prize: { lamports: wallets >= p.need ? p.lamports : 0, pot: p.lamports, need: p.need, wallets } };
    seed = crypto.randomBytes(32).toString('hex'); phase = 'live';
    seats.forEach((x, i) => { if (!x.bot) opts.tell(x.id, 'seat', { seat: i }); });
    later(c.actMs + c.turnMs, turn); opts.cast('round', roundView());
  }

  const awake = () => G.living(round.g).filter((p) => !round.seats[p.id].bot && opts.online(round.seats[p.id].id));
  function pick(id, turnNo, move) {
    if (phase !== 'live') return { error: 'There is no turn to play.' };
    const s = round.seats.findIndex((x) => x.id === id), m = G.cleanMove(move);
    if (s < 0) return { error: 'You are not in this round.' }; if (!round.g.players[s].alive) return { error: 'You are off the rug.' };
    if (turnNo !== round.g.turn) return { error: 'That turn is over.' }; if (!m) return { error: 'That is not a move.' };
    round.moves[s] = m;
    const waitFor = awake(), ready = waitFor.filter((p) => round.moves[p.id]).length;
    // Once everybody has picked there is nothing to wait for, but leave a moment to change your mind.
    if (ready === waitFor.length && left() > 700) later(700, turn);
    opts.cast('ready', { ready, of: waitFor.length, left: left() }); return { ok: true };
  }

  function turn() {
    const { g, moves } = round;
    for (const p of G.living(g)) if (round.seats[p.id].bot) moves[p.id] = botMove(g, p);
    const played = {}; Object.keys(moves).forEach((k) => { if (moves[k]) played[k] = moves[k]; });
    round.log.push(played); round.moves = {};
    const ev = G.playTurn(g, played), done = G.over(g);
    if (done) later(c.actMs + 300, finish); else later(c.actMs + (awake().length ? c.turnMs : c.quickMs), turn); // with only bots left, get on with it
    opts.cast('turn', { ev, left: left(), ...G.view(g) });
  }

  function finish() {
    const { g, seats, prize } = round, rank = G.ranking(g);
    // The prize goes to the best placed signed-in wallet, so a guest or a bot can win the round but never the money.
    const w = prize.lamports > 0 ? rank.find((i) => seats[i].eligible && seats[i].wallet) : undefined;
    const result = { n: round.n, at: Date.now(), seed: round.seed, commit: round.commit, turns: g.turn, winner: rank[0], rank, people: seats.map((x, i) => ({ ...person(x), kos: g.players[i].kos })), prize, paid: w === undefined ? null : { seat: w, wallet: seats[w].wallet, lamports: prize.lamports } };
    phase = 'over'; n++;
    lastOver = { ...result, note: null }; try { const r = opts.onEnd({ ...result, log: round.log, seats }); if (r && r.note) lastOver.note = r.note; } catch (e) { console.error('Could not save round ' + round.n + ':', e); lastOver.paid = null; lastOver.note = 'The prize could not be recorded, so it stays in the pot.'; }
    later(c.overMs, reset); opts.cast('over', lastOver);
  }
  function reset() { clearTimeout(timer); phase = 'lobby'; until = 0; round = null; consider(); }

  return {
    join, leave, pick, snapshot, lobby: lobbyView,
    get phase() { return phase; }, get n() { return n; }, get playing() { return round ? round.seats.filter((x) => !x.bot).length : 0; },
    seated: (id) => !!round && phase === 'live' && round.seats.some((x) => x.id === id),
    close(v) { shut = !!v; if (shut) for (const id of [...queue.keys()]) { queue.delete(id); opts.tell(id, 'left', { why: 'The rug is rolled up for now.' }); } consider(); },
    get shut() { return shut; }, stop() { clearTimeout(timer); },
  };
}
module.exports = { makeArena };

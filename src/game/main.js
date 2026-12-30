import { $, el, btn, link, short, sol, b64, provider, post } from '../ui.js';
import { DIRS } from '../../shared/game.js';
import { makeBoard, ACT, colorOf } from './draw.js';
import { sound } from './sound.js';

const board = makeBoard($('board')), NAMES = ['up', 'right', 'down', 'left'];
let phase = 'lobby', lobby = null, round = null, over = null, seat = -1, queued = false, pick = null, mode = 'step', pot = null, wallet = '', leaders = [], ready = null, ends = 0, span = 1, feed = [], opensAt = 0, warned = false, live = false, cluster = 'devnet';
const clock = (left, whole) => { ends = left == null ? 0 : performance.now() + left; span = whole || left || 1; warned = false; };
const alive = (i) => !!round && !!round.players[i] && !!round.players[i][2], canPick = () => phase === 'live' && alive(seat) && performance.now() >= opensAt;
const nameOf = (i) => (i === seat ? 'You' : round.people[i].name);
const say = (t, bad) => { $('note').textContent = t || ''; $('note').classList.toggle('bad', !!bad); };

/* ---------- words ---------- */
function status() {
  if (!live) return ['Finding the rug\u2026', ''];
  if (phase === 'lobby') {
    if (lobby.shut) return ['The rug is rolled up', 'The owner has paused the game. Come back soon.'];
    if (!lobby.people.length) return ['Last one on the rug wins', 'Join in, and a round starts ' + (lobby.least > 1 ? 'when somebody else does too.' : 'within half a minute.')];
    if (lobby.left == null) return ['Waiting for one more', lobby.people.length + ' of ' + lobby.least + ' needed to start.'];
    return ['Round ' + lobby.n + ' starts soon', lobby.people.length + (lobby.people.length === 1 ? ' player' : ' players') + ' in.' + (lobby.people.length < lobby.fill && lobby.least < 2 ? ' Bots take the empty seats.' : '')];
  }
  const n = round.players.filter((p) => p[2]).length;
  if (phase === 'over') { const w = over.people[over.winner], mine = over.paid && over.paid.seat === seat; if (mine && over.winner !== seat) return ['You won ' + sol(over.paid.lamports) + ' SOL', w.name + ' outlasted you, but you were the last signed-in wallet. ' + (over.note || '')]; return [over.winner === seat ? 'You win!' : w.name + ' wins', over.paid ? (over.paid.seat === seat ? 'You' : over.people[over.paid.seat].name) + (over.paid.seat === seat ? ' take ' : ' takes ') + sol(over.paid.lamports) + ' SOL. ' + (over.note || '') : over.note || (over.prize.pot > 0 ? 'No prize this time. It needed ' + over.prize.need + ' signed-in wallets and had ' + over.prize.wallets + '.' : 'That one was for fun.')]; }
  if (board.busy) return [n + (n === 1 ? ' left' : ' left on the rug'), ''];
  if (alive(seat)) return [pick ? (pick.a === 'brace' ? 'Bracing' : (pick.a === 'step' ? 'Stepping ' : 'Shoving ') + NAMES[pick.d]) : 'Pick your move', pick ? 'You can still change it.' + (ready && ready.of > 1 ? ' ' + ready.ready + ' of ' + ready.of + ' ready.' : '') : looseUnder() ? 'Your tile is about to go!' : n + ' left on the rug'];
  return [n + ' left on the rug', seat >= 0 ? 'You\u2019re out. ' + (queued ? 'You\u2019re in the next round.' : '') : queued ? 'You\u2019re in the next round.' : 'Round ' + round.n + ' is under way.'];
}
const looseUnder = () => { const p = round.players[seat]; return p && round.tiles[p[1] * round.size + p[0]] === '2'; };

function render() {
  const [a, b] = status(); if ($('head').textContent !== a) $('head').textContent = a; if ($('sub').textContent !== b) $('sub').textContent = b;
  const playing = phase === 'live' && alive(seat); $('moves').hidden = !playing; document.body.classList.toggle('playing', playing); $('enter').hidden = playing || !live || !!(lobby && lobby.shut);
  $('join').textContent = queued ? 'Leave the queue' : phase === 'lobby' ? 'Join the round' : 'Join the next round'; $('join').classList.toggle('main', !queued); $('namebox').hidden = queued;
  document.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', x.dataset.mode === mode));
  document.querySelectorAll('[data-d]').forEach((x) => { const d = +x.dataset.d; x.setAttribute('aria-pressed', !!pick && pick.a !== 'brace' && pick.d === d); x.setAttribute('aria-label', (mode === 'step' ? 'Step ' : 'Shove ') + NAMES[d]); }); $('brace').setAttribute('aria-pressed', !!pick && pick.a === 'brace');
}
function drawPot() {
  const p = pot; if (!p) return; const cur = phase === 'live' && round ? round.prize : null, amount = cur ? cur.lamports : p.prize, big = $('prize');
  big.textContent = amount > 0 ? sol(amount) + ' SOL' : p.pot > 0 ? sol(p.pot) + ' SOL' : p.address ? '0 SOL' : 'Just for fun';
  $('prizesub').textContent = cur && !amount && cur.pot > 0 ? 'in the pot. This round had ' + cur.wallets + ' of the ' + cur.need + ' signed-in wallets it needs to pay.' : amount > 0 ? (cur ? 'to the last signed-in wallet standing.' : 'to the next winner, if ' + p.need + ' signed-in wallets play.') : p.address ? 'in the pot. It pays out from ' + sol(p.min / p.share) + ' SOL.' : 'There\u2019s no prize wallet yet, so nothing is paid.';
  $('prizesub').hidden = false; if (cluster !== 'mainnet' && p.address) $('prizesub').textContent += ' Test SOL only.';
  const c = p.coin; $('buy').hidden = !c; if (c) { $('buy').href = c.url; $('buy').textContent = c.symbol ? 'Trade $' + c.symbol : 'Trade the coin'; }
  const ul = $('payouts'), paid = p.payouts.filter((x) => x.sig).slice(0, 5); $('paidbox').hidden = !paid.length; $('paidsum').textContent = sol(p.paid) + ' SOL paid so far';
  ul.replaceChildren(...paid.map((x) => el('li', '', el('span', '', short(x.wallet) + ' won round ' + x.round), link(sol(x.lamports) + ' SOL', 'https://explorer.solana.com/tx/' + x.sig + (cluster === 'mainnet' ? '' : '?cluster=devnet')))));
}
function drawPeople() {
  const ul = $('people'), rows = round ? round.people.map((p, i) => ({ ...p, i, out: phase !== 'lobby' && !alive(i), kos: round.players[i][3] })).sort((a, b) => a.out - b.out || b.kos - a.kos) : (lobby ? lobby.people : []).map((p, i) => ({ ...p, i }));
  $('peoplehead').textContent = round ? 'On the rug' : 'Who\u2019s in'; $('peoplebox').hidden = !rows.length;
  ul.replaceChildren(...rows.map((p) => { const dot = el('i', p.bot ? 'bot' : ''); if (round) dot.style.background = colorOf(p.i, p.bot); return el('li', p.out ? 'out' : '', dot, el('span', '', (round && p.i === seat ? p.name + ' (you)' : p.name) + (p.bot ? ', bot' : '')), p.kos ? el('b', '', p.kos + (p.kos === 1 ? ' knockout' : ' knockouts')) : p.wallet && !round ? el('b', '', 'playing for the prize') : null); }));
}
function drawLeaders() { $('leadbox').hidden = !leaders.length; $('leaders').replaceChildren(...leaders.slice(0, 5).map((p) => el('li', '', el('span', '', p.name + ' ', el('small', '', p.name === p.wallet ? '' : p.wallet)), el('b', '', p.wins + (p.wins === 1 ? ' win' : ' wins') + (p.won ? ', ' + sol(p.won) + ' SOL' : ''))))); }
function drawFeed() { $('feed').replaceChildren(...feed.slice(-4).reverse().map((t) => el('li', '', t))); }
const drawWallet = () => { $('wallet').textContent = wallet ? short(wallet) + ', sign out' : 'Sign in with a wallet'; $('why').hidden = !!wallet; };
const all = () => { render(); drawPot(); drawPeople(); drawFeed(); drawLeaders(); drawWallet(); };

/* ---------- your move ---------- */
async function choose(m) {
  if (!canPick()) return; pick = m; board.pick(m); sound.pick(); render(); const turn = round.turn, r = await post('/api/pick', { turn, move: m });
  if (!r.ok && round && round.turn === turn && pick === m) { pick = null; board.pick(null); say(r.error, true); render(); }
}
const go = (d, a = mode) => choose(a === 'shove' ? { a: 'shove', d } : { a: 'step', d });
document.querySelectorAll('[data-d]').forEach((b) => b.addEventListener('click', () => go(+b.dataset.d))); $('brace').addEventListener('click', () => choose({ a: 'brace' }));
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => { mode = b.dataset.mode; if (pick && pick.a !== 'brace' && pick.a !== mode) go(pick.d); render(); }));
addEventListener('keydown', (e) => {
  if (/INPUT|TEXTAREA|SELECT/.test(e.target.tagName) || e.ctrlKey || e.metaKey || e.altKey || !canPick()) return;
  const d = { ArrowUp: 0, KeyW: 0, ArrowRight: 1, KeyD: 1, ArrowDown: 2, KeyS: 2, ArrowLeft: 3, KeyA: 3 }[e.code];
  if (d !== undefined) { e.preventDefault(); go(d, e.shiftKey ? 'shove' : mode); } else if (e.code === 'Space') { e.preventDefault(); choose({ a: 'brace' }); }
});
$('board').addEventListener('click', (e) => {
  if (!canPick()) return; const [x, y] = board.at(e.clientX, e.clientY), [mx, my] = round.players[seat]; if (x === mx && y === my) return choose({ a: 'brace' });
  const dx = x - mx, dy = y - my; if (Math.abs(dx) === Math.abs(dy)) return; const d = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0; // anywhere on that side will do
  const [nx, ny] = [mx + DIRS[d][0], my + DIRS[d][1]]; go(d, round.players.some((p) => p[2] && p[0] === nx && p[1] === ny) ? 'shove' : mode); // tapping somebody shoves them
});

/* ---------- joining and signing in ---------- */
try { $('name').value = localStorage.getItem('solbr:name') || ''; } catch (e) { /* fine */ }
$('enter').addEventListener('submit', async (e) => {
  e.preventDefault(); $('join').disabled = true; const name = $('name').value.trim(); try { localStorage.setItem('solbr:name', name); } catch (e2) { /* fine */ }
  const r = queued ? await post('/api/leave') : await post('/api/join', { name }); $('join').disabled = false; if (!r.ok) return say(r.error, true); queued = !queued; say(r.note || ''); render();
});
$('wallet').addEventListener('click', async () => {
  $('wallet').disabled = true;
  try {
    if (wallet) { await post('/api/signout'); wallet = ''; queued = false; connect(); return; }
    const p = provider(); if (!p) throw new Error('No Solana wallet in this browser. Install Phantom, or open this page inside the Phantom app.');
    const c = await p.connect(), w = (c && c.publicKey ? c.publicKey : p.publicKey).toString(), n = await post('/api/nonce', { wallet: w }); if (!n.ok) throw new Error(n.error);
    const s = await p.signMessage(new TextEncoder().encode(n.message), 'utf8'), r = await post('/api/signin', { wallet: w, nonce: n.nonce, signature: b64(s.signature || s) }); if (!r.ok) throw new Error(r.error);
    const again = queued; wallet = w; queued = false; if (again) { const j = await post('/api/join', { name: $('name').value.trim() }); queued = j.ok; say(j.ok ? j.note || 'Signed in, and you\u2019re playing for the prize.' : j.error, !j.ok); } else say('Signed in. Join a round to play for the prize.'); render();
  } catch (e) { say(e.code === 4001 ? 'You declined to sign in.' : e.message, true); } finally { $('wallet').disabled = false; drawWallet(); }
});
const drawSound = () => { $('sound').textContent = sound.on ? 'Sound on' : 'Sound off'; }; $('sound').addEventListener('click', () => { sound.toggle(); drawSound(); }); drawSound();

/* ---------- what the server says ---------- */
let es = null;
function connect() {
  if (es) es.close(); es = new EventSource('/api/stream'); const on = (k, f) => es.addEventListener(k, (e) => { f(JSON.parse(e.data)); });
  on('hello', (h) => { live = true; phase = h.phase; lobby = h.lobby; round = h.round; over = h.over; seat = h.me.seat; queued = h.me.queued; pick = h.me.pick; pot = h.pot; wallet = h.wallet; leaders = h.leaders; cluster = h.cluster; ready = null; opensAt = 0; clock(phase === 'lobby' ? lobby.left : phase === 'live' ? round.left : null, round ? round.turnMs : 25000); if (round) { board.set(round, round.people, seat); board.pick(pick); } else idle(); $('watching').textContent = h.watching > 1 ? h.watching + ' here now' : ''; all(); });
  on('lobby', (l) => { lobby = l; if (phase === 'over' && !over) return; if (l.left != null || phase !== 'live') { if (phase === 'over') { round = null; over = null; seat = -1; feed = []; idle(); } phase = 'lobby'; clock(l.left, 25000); } all(); });
  on('seat', (s) => { seat = s.seat; queued = false; });
  on('round', (r) => { if (!r.people[seat] || phase === 'live') { /* watching */ } phase = 'live'; round = r; over = null; pick = null; ready = null; feed = []; mode = 'step'; board.set(r, r.people, seat); clock(r.left, r.turnMs); opensAt = 0; sound.start(); say(''); all(); });
  on('ready', (r) => { ready = r; clock(r.left, span); render(); });
  on('turn', (t) => { if (!round) return; const { ev, left, ...view } = t; tellTale(ev); board.play(view, ev); Object.assign(round, view); pick = null; ready = null; clock(left, round.turnMs); opensAt = performance.now() + ACT * 0.92; sound.turn(ev); all(); });
  on('over', (o) => { phase = 'over'; over = o; pick = null; clock(null); if (seat >= 0 && (o.winner === seat || (o.paid && o.paid.seat === seat))) sound.win(); share(); fetch('/api/state').then((r) => r.json()).then((h) => { leaders = h.leaders; drawLeaders(); }).catch(() => {}); all(); });
  on('left', (l) => { queued = false; say(l.why); render(); }); on('pot', (p) => { pot = p; drawPot(); }); on('beat', (n) => { $('watching').textContent = n > 1 ? n + ' here now' : ''; });
  es.onerror = () => { live = false; render(); if (es.readyState === 2) setTimeout(connect, 3000); };
}
function tellTale(ev) {
  for (const e of ev) if (e.k === 'fall' || e.k === 'drop') { const who = nameOf(e.p), by = e.by.map(nameOf).join(' and '); feed.push(by ? by + ' shoved ' + (e.p === seat ? 'you' : who) + ' off' : who + ' went down with the rug'); if (e.p === seat) say(by ? by + ' shoved you off.' : 'Your tile was pulled.', true); }
}
function share() { const paid = over && over.paid && over.paid.seat === seat; if (!over || seat < 0 || !(over.winner === seat || paid)) return; $('note').replaceChildren(link('Post your win on X', 'https://x.com/intent/tweet?text=' + encodeURIComponent((over.winner === seat ? 'I was the last one on the rug' + (paid ? ' and won ' + sol(over.paid.lamports) + ' SOL' : '') : 'I won ' + sol(over.paid.lamports) + ' SOL on the rug') + '.') + '&url=' + encodeURIComponent(location.origin))); $('note').classList.remove('bad'); }
// Between rounds the whole rug is laid out, with nobody on it.
function idle() { board.set({ size: 8, tiles: '1'.repeat(64), players: [] }, [], -1); }

(function tick() {
  requestAnimationFrame(tick); const left = ends ? Math.max(0, ends - performance.now()) : 0, waiting = phase === 'live' && performance.now() < opensAt;
  $('bar').style.transform = 'scaleX(' + (ends && !waiting ? Math.min(1, left / span) : 0) + ')'; const s = phase === 'lobby' && ends ? String(Math.ceil(left / 1000)) : ''; if ($('count').textContent !== s) $('count').textContent = s;
  const hot = canPick() && !pick && left > 0 && left < 2000; $('bar').classList.toggle('hot', hot); if (hot && !warned) { warned = true; sound.hurry(); } board.picking(canPick() && !pick);
  if (tick.was !== board.busy) { tick.was = board.busy; if (live) render(); }
})();
idle(); render(); connect();

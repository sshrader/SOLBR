import { $, el, link, short, sol, b64, provider, post } from '../ui.js';
import { GUNS, SHIELD, DASH_WAIT, MED, ARMOR, finish } from '../../shared/sim.js';
import { makeScene, colorOf } from './scene.js';
import { makeFight, makeShow } from './fight.js';
import { makeInput } from './input.js';
import { sound } from './sound.js';

const touch = matchMedia('(pointer: coarse)').matches, canvas = $('view'), scene = makeScene(canvas, touch); if (touch) document.body.classList.add('touch');
let phase = 'lobby', lobby = null, round = null, over = null, seat = -1, queued = false, pot = null, wallet = '', leaders = [], live = false, cluster = 'devnet', ends = 0, startAt = 0, landing = 0;
let fight = null, folk = new Map(), items = new Map(), zone = null, beeped = 0, wasClosing = false, left = 0, dropAt = null, outAs = 0, eye = -1;
const alive = () => phase === 'live' && seat >= 0 && !!round && !round.out[seat], input = makeInput(canvas, scene, () => alive()), nameOf = (i) => (i === seat ? 'You' : round.people[i].name);
const say = (t, bad) => { $('note').textContent = t || ''; $('note').classList.toggle('bad', !!bad); }, ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const count = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');

/* ---------- what is on the screen ---------- */
let built = 0; function toShow() { const t0 = performance.now(); try { newShow(); } finally { built = performance.now() - t0; } }
function newShow() { if (fight) fight.close(); fight = null; const s = makeShow({ on: (e) => happen(e, s) }); fight = s; folk = new Map(); items = new Map(s.items.map((i) => [i[0], i])); scene.load(s.map, s.items, s.people, -1); }
function toRound(r) {
  if (fight) fight.close(); round = r; const m = finish({ ...r.map, blocks: r.map.blocks.map((b) => (b.length === 6 ? { x: b[0], z: b[1], r: b[2], kind: b[3], low: !!b[4], h: b[5] } : { x0: b[0], x1: b[1], z0: b[2], z1: b[3], kind: b[4], low: !!b[5], h: b[6] })) }); round.world = m; items = new Map(r.items.map((i) => [i[0], i])); left = r.out.filter((x) => !x).length; scene.load(m, r.items, r.people, seat); scene.zone({ x: 0, z: 0, r: 999, nx: 0, nz: 0, nr: 0 });
  $('feed').replaceChildren(); seen.clear(); dropAt = null; zone = null; wasClosing = false; eye = -1; outAs = 0; const f = makeFight({ map: m, seat, input, on: (e) => happen(e, f) }); fight = f; startAt = performance.now() + (r.left || 0); landing = r.left || 0; beeped = 4;
}

// Something happened in the fight, on the server's word or, for your own shots and dashes, this page's.
function happen(e, from) {
  if (from !== fight) return; const show = !!fight.show, me = folk.get(seat) || folk.get(eye), quiet = show || !me;
  if (e.k === 'shot') { if (!show && e.p === seat && !e.local) return; const f = folk.get(e.p), a = e.local && f ? { ...e, x: f.x, z: f.z } : e; scene.shoot(a, e.local); if (!quiet) sound.shot(e.gun, e.x - me.x, e.z - me.z, e.p === seat); }
  else if (e.k === 'dash') sound.dash(); else if (e.k === 'drop') { scene.drop(e.x, e.z, e.in); if (!show) { dropAt = [e.x, e.z]; shout('Supply drop', 1800); sound.zone(); } }
  else if (e.k === 'hit') { scene.hit(e, !show && e.p === seat); if (show) return; if (e.by === seat) { sound.land(); damage(e); } if (e.p === seat) { sound.hurt(); $('hurt').classList.remove('on'); void $('hurt').offsetWidth; $('hurt').classList.add('on'); } }
  else if (e.k === 'item') { const i = [e.id, e.kind, e.x, e.z]; if (items.has(e.id)) return; items.set(e.id, i); scene.addItem(i); } else if (e.k === 'take') { items.delete(e.id); scene.dropItem(e.id); if (!show && e.p === seat) sound.take(); }
  else if (e.k === 'kill') {
    const p = folk.get(e.p), who = (show ? fight : round).people[e.p]; if (p) { const k = e.by >= 0 && !e.zone && folk.get(e.by); scene.burst(p.x, p.z, colorOf(e.p, who.bot)); if (k) scene.die(e.p, p.x - k.x, p.z - k.z); else scene.die(e.p, -Math.cos(p.a), -Math.sin(p.a)); } if (show || round.out[e.p]) return; round.out[e.p] = 1; if (e.by >= 0) round.kills[e.by]++; left = e.left;
    const li = el('li', e.p === seat || e.by === seat ? 'me' : ''); if (e.by >= 0) li.append(el('b', '', nameOf(e.by)), e.zone ? ' and the zone got ' : ' got ', el('b', '', e.p === seat ? 'you' : nameOf(e.p))); else li.append(el('b', '', nameOf(e.p)), e.p === seat ? ' were caught by the zone' : ' was caught by the zone'); $('feed').prepend(li); while ($('feed').children.length > 4) $('feed').lastChild.remove(); setTimeout(() => li.remove(), 6000);
    if (e.by === seat) { sound.kill(); shout(e.p === seat ? '' : 'Got ' + round.people[e.p].name); } if (e.p === seat) { outAs = e.left + 1; sound.out(); input.release(); say(''); } render();
  }
}
function damage(e) { const d = el('span', '', String(e.dmg)), [x, y] = scene.onScreen(e.x, 2, e.z); d.style.left = x + (Math.random() - 0.5) * 24 + 'px'; d.style.top = y + 'px'; $('pops').append(d); setTimeout(() => d.remove(), 600); if ($('pops').children.length > 20) $('pops').firstChild.remove(); }
let shoutTimer = 0; function shout(t, ms = 1500) { $('shout').textContent = t; clearTimeout(shoutTimer); shoutTimer = setTimeout(() => { $('shout').textContent = ''; }, ms); }

/* ---------- words ---------- */
function status() {
  if (!live) return ['Finding the island\u2026', ''];
  if (phase === 'lobby') {
    if (lobby.shut) return ['The island is closed', 'The owner has paused the game. Come back soon.'];
    if (!lobby.people.length) return ['Last one standing wins', 'Land, search the houses, stay inside the closing ring, outlast everybody. Join and ' + (lobby.least > 1 ? 'it starts when somebody else does too.' : 'it starts within half a minute.')];
    if (lobby.left == null) return ['Waiting for one more', lobby.people.length + ' of ' + lobby.least + ' needed to start.'];
    return ['Round ' + lobby.n + ' is next', count(lobby.people.length, 'player') + ' in.' + (lobby.people.length < lobby.fill && lobby.least < 2 ? ' Bots take the empty seats.' : '')];
  }
  if (phase === 'over') {
    const w = over.people[over.winner], mine = over.paid && over.paid.seat === seat, me = seat >= 0 ? over.people[seat] : null, own = me ? ' You came ' + ord(me.place) + ' with ' + count(me.kos, 'knockout') + '.' : '';
    if (mine) return ['You won ' + sol(over.paid.lamports) + ' SOL', (over.winner === seat ? 'Last one standing. ' : w.name + ' outlasted you, but you were the last signed-in wallet. ') + (over.note || '')];
    return [over.winner === seat ? 'You win!' : w.name + ' wins', (over.paid ? over.people[over.paid.seat].name + ' takes ' + sol(over.paid.lamports) + ' SOL.' : over.note || (over.prize.pot > 0 ? 'No prize this time. It needed ' + over.prize.need + ' signed-in wallets and had ' + over.prize.wallets + '.' : '')) + (over.winner === seat ? '' : own)];
  }
  return [seat >= 0 ? 'You\u2019re out' + (outAs ? ', ' + ord(outAs) : '') : 'Round ' + round.n + ' is on', (queued ? 'You\u2019re in the next round. ' : '') + left + ' left on the island.' + (seat < 0 ? ' You\u2019re watching a few seconds behind.' : '')];
}
function render() {
  const [a, b] = status(); if ($('head').textContent !== a) $('head').textContent = a; if ($('sub').textContent !== b) $('sub').textContent = b; const playing = alive();
  document.body.classList.toggle('playing', playing); document.body.classList.toggle('fighting', phase === 'live'); $('enter').hidden = !live || !!(lobby && lobby.shut); $('join').textContent = queued ? 'Leave the queue' : phase === 'lobby' ? 'Join the round' : 'Join the next round'; $('join').classList.toggle('main', !queued); $('namebox').hidden = queued;
}
function drawPot() {
  const p = pot; if (!p) return; const cur = phase === 'live' && round ? round.prize : null, amount = cur ? cur.lamports : p.prize, big = amount > 0 ? sol(amount) + ' SOL' : p.pot > 0 ? sol(p.pot) + ' SOL' : p.address ? '0 SOL' : 'Just for fun'; $('prize').textContent = big; $('hudprize').textContent = cur && cur.lamports ? big : ''; scene.pot(big.toUpperCase(), p.coin && p.coin.symbol);
  $('prizesub').textContent = (cur && !amount && cur.pot > 0 ? 'in the pot. This round had ' + cur.wallets + ' of the ' + cur.need + ' signed-in wallets it needs to pay.' : amount > 0 ? (cur ? 'to the last signed-in wallet standing, if it did ' + cur.damage + ' damage.' : 'to the next winner, if ' + p.need + ' signed-in wallets play.') : p.address ? 'in the pot. It pays out from ' + sol(p.min / p.share) + ' SOL.' : 'There\u2019s no prize wallet yet, so nothing is paid.') + (cluster !== 'mainnet' && p.address ? ' Test SOL only.' : '');
  const c = p.coin; $('buy').hidden = !c; if (c) { $('buy').href = c.url; $('buy').textContent = c.symbol ? 'Trade $' + c.symbol : 'Trade the coin'; }
  const paid = p.payouts.filter((x) => x.sig).slice(0, 4); $('paidbox').hidden = !paid.length; $('paidsum').textContent = sol(p.paid) + ' SOL paid so far'; $('payouts').replaceChildren(...paid.map((x) => el('li', '', el('span', '', short(x.wallet) + ' won round ' + x.round), link(sol(x.lamports) + ' SOL', 'https://explorer.solana.com/tx/' + x.sig + (cluster === 'mainnet' ? '' : '?cluster=devnet')))));
}
function drawPeople() {
  const rows = phase === 'over' ? over.rank.slice(0, 8).map((i) => ({ ...over.people[i], me: i === seat })) : phase === 'lobby' && lobby ? lobby.people : []; $('peoplebox').hidden = !rows.length; $('peoplehead').textContent = phase === 'over' ? 'How it ended' : 'Who\u2019s in';
  $('people').replaceChildren(...rows.map((p) => el('li', p.me ? 'me' : '', el('span', '', (p.place ? p.place + '. ' : '') + p.name + (p.bot ? ', bot' : '')), el('b', '', p.place ? count(p.kos, 'knockout') : p.wallet ? 'playing for the prize' : ''))));
}
function drawLeaders() { $('leadbox').hidden = !leaders.length || phase === 'over'; $('leaders').replaceChildren(...leaders.slice(0, 5).map((p) => el('li', '', el('span', '', p.name), el('b', '', count(p.wins, 'win') + (p.won ? ', ' + sol(p.won) + ' SOL' : ''))))); }
const drawWallet = () => { $('wallet').textContent = wallet ? short(wallet) + ', sign out' : 'Sign in with a wallet'; $('why').hidden = !!wallet; }, all = () => { render(); drawPot(); drawPeople(); drawLeaders(); drawWallet(); };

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
let es = null; const clock = (l) => { ends = l == null ? 0 : performance.now() + l; };
function connect() {
  if (es) es.close(); es = new EventSource('/api/stream'); const on = (k, f) => es.addEventListener(k, (e) => { f(JSON.parse(e.data)); });
  on('hello', (h) => {
    const same = live && round && h.round && round.n === h.round.n && seat === h.me.seat && fight && !fight.show; live = true; phase = h.phase; lobby = h.lobby; over = h.over; seat = h.me.seat; queued = h.me.queued; pot = h.pot; wallet = h.wallet; leaders = h.leaders; cluster = h.cluster; clock(phase === 'lobby' ? lobby.left : null);
    if (phase !== 'live') { round = h.round; if (!fight || !fight.show) toShow(); } else if (!same) toRound(h.round); else { round.out = h.round.out; round.kills = h.round.kills; } if (phase === 'live') left = h.round.out.filter((x) => !x).length; $('watching').textContent = h.watching > 1 ? h.watching + ' here now' : ''; all();
  });
  on('lobby', (l) => { lobby = l; phase = 'lobby'; clock(l.left); if (round) { round = null; over = null; seat = -1; if (!fight.show) toShow(); } all(); });
  on('seat', (s) => { seat = s.seat; queued = false; });
  on('round', (r) => { if (!r.people[seat] || phase !== 'lobby') seat = phase === 'lobby' ? seat : -1; phase = 'live'; over = null; clock(null); toRound(r); say(''); all(); });
  on('over', (o) => { phase = 'over'; over = o; input.release(); const mine = o.paid && o.paid.seat === seat; if (seat >= 0 && (o.winner === seat || mine)) { sound.win(); share(); } leadersAgain(); all(); });
  on('left', (l) => { queued = false; say(l.why); render(); }); on('pot', (p) => { pot = p; drawPot(); }); on('beat', (n) => { $('watching').textContent = n > 1 ? n + ' here now' : ''; });
  es.onerror = () => { if (es.readyState === 2) { live = false; render(); setTimeout(connect, 3000); } };
}
const leadersAgain = () => fetch('/api/state').then((r) => r.json()).then((h) => { leaders = h.leaders; drawLeaders(); }).catch(() => {});
function share() { const paid = over.paid && over.paid.seat === seat; $('note').replaceChildren(link('Post it on X', 'https://x.com/intent/tweet?text=' + encodeURIComponent((over.winner === seat ? 'I was the last one standing on the island' : 'I got paid on the island') + (paid ? ' and won ' + sol(over.paid.lamports) + ' SOL' : '') + '.') + '&url=' + encodeURIComponent(location.origin))); $('note').classList.remove('bad'); }

/* ---------- every frame ---------- */
const mini = $('mini').getContext('2d');
function drawMini(me) {
  const s = $('mini').width, e = round.world.edge, k = s / (e * 2), o = s / 2, ring = (x, z, r, c) => { mini.strokeStyle = c; mini.beginPath(); mini.arc(o + x * k, o + z * k, Math.max(0.1, r * k), 0, 7); mini.stroke(); }, [pic, ext] = scene.picture(), q = pic.width / (ext * 2); mini.drawImage(pic, (ext - e) * q, (ext - e) * q, e * 2 * q, e * 2 * q, 0, 0, s, s); mini.fillStyle = '#b5563f'; for (const b of round.world.houses) mini.fillRect(o + b.x0 * k, o + b.z0 * k, (b.x1 - b.x0) * k, (b.z1 - b.z0) * k); mini.fillStyle = '#4b8ea3'; for (const b of round.world.blocks) if (b.kind === 'pond') { mini.beginPath(); mini.arc(o + b.x * k, o + b.z * k, b.r * k, 0, 7); mini.fill(); }
  if (dropAt) { mini.fillStyle = '#ff7a2e'; mini.fillRect(o + dropAt[0] * k - 5, o + dropAt[1] * k - 5, 10, 10); }
  if (zone) { mini.lineWidth = 3; ring(zone.x, zone.z, zone.r, '#ff4a68'); mini.lineWidth = 1.5; if (zone.nr > 0) ring(zone.nx, zone.nz, zone.nr, '#fff'); } if (me) { mini.fillStyle = '#fff'; mini.beginPath(); mini.arc(o + me.x * k, o + me.z * k, 5, 0, 7); mini.fill(); }
}
const set = (id, t) => { const e = $(id); if (e.textContent !== t) e.textContent = t; };
function hud() {
  const v = fight.view, me = folk.get(seat), b = fight.me && fight.me.body; if (!v) return; set('alive', left + ' left'); const z = v.zone; zone = z;
  if (z.closing && !wasClosing) sound.zone(); wasClosing = z.closing; const at = me || folk.get(v.id), outside = at && Math.hypot(at.x - z.x, at.z - z.z) > z.r; set('ring', outside ? 'Get inside the ring' : z.closing ? 'The ring is closing' : 'Ring closes in ' + z.left); $('ring').classList.toggle('bad', !!outside); document.body.classList.toggle('outside', !!outside && !!me);
  if (me && b) {
    set('hpn', String(v.hp)); $('hpb').style.transform = 'scaleX(' + v.hp / 100 + ')'; $('shb').style.transform = 'scaleX(' + v.shield / SHIELD + ')'; $('hpb').classList.toggle('low', v.hp <= 30); set('gun', GUNS[b.gun].name); set('ammo', GUNS[b.gun].ammo ? String(b.ammo) : 'No limit'); set('kos', count(round.kills[seat], 'knockout')); const ready = b.wait <= 0.01; $('dash').classList.toggle('wait', !ready); $('dashb').style.transform = 'scaleX(' + (1 - Math.min(1, b.wait / DASH_WAIT)) + ')';
    let near = null; if (b.gun) for (const [, kind, x, zz] of items.values()) if (GUNS[kind] && kind !== b.gun && Math.abs(x - me.x) < 1.1 && Math.abs(zz - me.z) < 1.1) near = kind; $('swap').hidden = near === null; if (near !== null) set('swap', (document.body.classList.contains('touch') ? 'Take the ' : 'E: take the ') + GUNS[near].name);
  } else $('swap').hidden = true;
  drawMini(at);
}
let was = performance.now(), showGone = 0; const seen = new Map();
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, Math.max(0.001, (now - was) / 1000)); was = now; if (!fight) return;
  const f = fight.frame(dt); folk = f.folk; const list = (fight.show ? fight : round).people, won = !fight.show && phase === 'over' ? over.winner : -1; if (won < 0) for (const [i, p] of folk) seen.set(i, p); const high = !fight.show && landing && startAt > now ? 26 * Math.min(1, (startAt - now) / landing) : 0; if (high) for (const p of folk.values()) p.lift = high * (1 + (p.id % 5) * 0.12);
  // When it is over the winner stays, celebrating, after the server has stopped saying where everybody is.
  if (won >= 0 && seen.has(won) && !round.out[won]) folk.set(won, { ...(folk.get(won) || seen.get(won)), dashing: false, cheer: true }); for (let i = 0; i < list.length; i++) { const p = folk.get(i); scene.pose(i, !fight.show && round.out[i] && i !== f.eye ? null : p && fight.show && fight.done ? { ...p, cheer: true } : p, dt); } if (f.zone) scene.zone(f.zone);
  if (fight.show) { if (fight.done && (showGone += dt) > 3) { showGone = 0; toShow(); } scene.draw(dt, null, innerWidth > 860 ? 0.17 : 0); }
  else { eye = f.eye; const at = won >= 0 ? folk.get(won) : alive() ? folk.get(seat) : folk.get(eye); let to = at ? { x: at.x, z: at.z } : frame.at || { x: 0, z: 0 }; frame.at = to; if (at && alive()) to = { x: at.x + Math.cos(at.a) * 1.6, z: at.z + Math.sin(at.a) * 1.6 }; if (phase === 'live') hud(); scene.draw(dt, to, frame.side = (frame.side || 0) + ((alive() || innerWidth <= 860 ? 0 : 0.13) - (frame.side || 0)) * Math.min(1, dt * 5), at || null); }
  const l = ends ? Math.max(0, ends - now) : 0; set('count', phase === 'lobby' && ends ? String(Math.ceil(l / 1000)) : '');
  if (phase === 'live' && !fight.show && startAt) { const s = Math.ceil((startAt - now) / 1000); if (s < beeped && s >= 0) { beeped = s; if (s > 0) { shout(String(s), 1200); sound.beep(); } else { shout(seat >= 0 ? 'Go!' : '', 900); sound.beep(true); startAt = 0; } } }
}
document.fonts.load('400 40px Stencil').then(() => { scene.redraw(); if (fight && fight.show) toShow(); }).catch(() => {});
toShow(); render(); connect(); requestAnimationFrame(frame);
window.SOLBR = { get stats() { return { build: Math.round(built), ping: Math.round(fight.ping || 0), off: fight.me ? fight.me.off : null, phase, seat, alive: alive(), me: folk.get(seat), seen: folk.size, ...scene.info }; } }; // for checking lag from the browser's console

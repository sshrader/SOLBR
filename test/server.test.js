'use strict';
// The whole server with real wallets signing in, playing short rounds and being paid by the pretend chain.
const assert = require('node:assert'), fs = require('node:fs'), os = require('node:os'), path = require('node:path'), crypto = require('node:crypto');
process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'solbr-')); // before anything of ours loads, so a test never touches real records
const fakeChain = require('./fakechain'), W = require('../shared/wire'), WebSocket = require('ws'), { Keypair } = require('@solana/web3.js');
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms)), until = async (f, what) => { for (let i = 0; i < 1500; i++) { const v = await f(); if (v) return v; await nap(10); } throw new Error('Timed out: ' + what); };
(async () => {
  const chain = fakeChain(), s = chain.s, k = Keypair.generate(), core0 = Keypair.generate();
  Object.assign(process.env, { NODE_ENV: 'test', PORT: '0', DEVNET_RPC_URL: await chain.listen(), POLL_MS: '5', ADMIN_TOKEN: 'secret-for-test', LOBBY_SECONDS: '0.6', READY_SECONDS: '0.05', SIM_RATE: '25', OVER_SECONDS: '0.4', PER_IP: '6', MIN_WALLETS: '4', PRIZE_DAMAGE: '0', MIN_WALLET_TX: '5', CLAIM: 'off', PRIZE_WALLET_KEY: JSON.stringify([...k.secretKey]) });
  s.balances[k.publicKey.toBase58()] = 1.02e9; const { server, arena } = require('../server/index'), core = require('../server/core'); assert.equal(core.DATA_DIR, process.env.DATA_DIR); if (!server.listening) await new Promise((ok) => server.on('listening', ok)); const base = 'http://127.0.0.1:' + server.address().port;

  function person(keys) {
    const me = { cookie: '', events: [], last: null, seat: -1, round: null, wallet: keys ? keys.publicKey.toBase58() : '' };
    me.post = async (p, b, h) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json', cookie: me.cookie, ...h }, body: JSON.stringify(b || {}) }), c = r.headers.get('set-cookie'); if (c) me.cookie = c.split(';')[0]; return { status: r.status, ...(await r.json()) }; };
    me.open = async () => {
      if (!me.cookie) { const r = await fetch(base + '/'); me.cookie = r.headers.get('set-cookie').split(';')[0]; } me.ac = new AbortController(); const r = await fetch(base + '/api/stream', { headers: { cookie: me.cookie }, signal: me.ac.signal }), dec = new TextDecoder(); let buf = '';
      (async () => { for await (const c of r.body) { buf += dec.decode(c, { stream: true }); let i; while ((i = buf.indexOf('\n\n')) >= 0) { const m = /event: (\w+)\ndata: (.*)/.exec(buf.slice(0, i)); buf = buf.slice(i + 2); if (m) me.on(m[1], JSON.parse(m[2])); } } })().catch(() => {});
      await until(() => me.events.some((e) => e[0] === 'hello'), 'hello');
    };
    me.on = (k2, d) => { me.events.push([k2, d]); if (k2 === 'seat') me.seat = d.seat; if (k2 === 'round') me.round = d; if (k2 === 'over') me.over = d; };
    me.views = 0; me.moved = 0; me.play = () => new Promise((ok, no) => { const ws = me.ws = new WebSocket(base.replace('http', 'ws') + '/play', { headers: { cookie: me.cookie, origin: base } }); let seq = 0; ws.binaryType = 'arraybuffer'; ws.on('open', ok); ws.on('error', no); ws.on('message', (d, bin) => { if (!bin) return; const v = W.readView(new DataView(d)); me.views++; me.lastView = v; if (v.alive && v.id === me.seat) { if (me.px != null) me.moved = Math.max(me.moved, Math.hypot(v.x - me.px, v.z - me.pz)); me.px = me.px ?? v.x; me.pz = me.pz ?? v.z; for (let i = 0; i < 3; i++) ws.send(W.packInput(++seq, W.tidy({ mx: 1, mz: 0.3, a: 1, b: 1 }))); } }); });
    me.signin = async () => { const n = await me.post('/api/nonce', { wallet: me.wallet }), key = crypto.createPrivateKey({ key: Buffer.concat([Buffer.from('302e020100300506032b657004220420', 'hex'), Buffer.from(keys.secretKey.slice(0, 32))]), format: 'der', type: 'pkcs8' }); return me.post('/api/signin', { wallet: me.wallet, nonce: n.nonce, signature: crypto.sign(null, Buffer.from(n.message), key).toString('base64') }); };
    return me;
  }
  const guest = person(); await guest.open();
  // who can do what
  assert.equal((await fetch(base + '/api/health')).status, 200); assert.equal((await fetch(base + '/api/join', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })).status, 401); assert.equal((await fetch(base + '/api/leave', { method: 'POST', headers: { cookie: guest.cookie }, body: '{}' })).status, 415, 'plain forms are refused');
  for (const p of ['state', 'claim', 'payout', 'coin', 'metadata']) assert.equal((await guest.post('/api/admin/' + p)).status, 401); assert.equal((await guest.post('/api/rpc/devnet', { method: 'getBalance' })).status, 401); assert.equal((await fetch(base + '/fonts/..%2f..%2fserver/core.js')).status, 404);
  const forged = person(); forged.cookie = guest.cookie.replace(/\.-\./, '.' + core0.publicKey.toBase58() + '.'); assert.equal((await forged.post('/api/join')).status, 401, 'a wallet cannot be written into the cookie');
  const thief = person(core0); await thief.open(); const n = await thief.post('/api/nonce', { wallet: thief.wallet }); assert.equal((await thief.post('/api/signin', { wallet: thief.wallet, nonce: n.nonce, signature: Buffer.alloc(64).toString('base64') })).status, 400); thief.ac.abort();
  for (const [cookie, origin, url] of [['', base, '/play'], [guest.cookie, 'https://evil.example', '/play'], [guest.cookie, base, '/other']]) await assert.rejects(new Promise((ok, no) => { const w = new WebSocket(base.replace('http', 'ws') + url, { headers: { cookie, origin } }); w.on('open', ok); w.on('error', no); }), /40[34]/, 'strangers are kept out');
  await guest.play();

  // Round 1: a guest and some bots. Nobody can be paid.
  assert.equal((await guest.post('/api/join', { name: '<b>Moth</b>' })).ok, true); await until(() => guest.over, 'round 1'); assert.equal(guest.round.people.length, 12); assert.ok(guest.round.people.some((p) => p.name === 'bMothb')); assert.equal(guest.over.paid, null); assert.equal(guest.over.prize.wallets, 0); assert.equal(s.transfers.length, 0);
  assert.ok(guest.views > 5 && guest.moved > 0, 'the guest was in the fight'); assert.ok(!JSON.stringify(guest.round).includes('rings') && !JSON.stringify(guest.round.people).includes('"ip"'), 'nothing given away'); await until(() => arena.phase === 'lobby', 'lobby');

  // Round 2: four signed-in wallets, one guest. The best placed wallet is paid, once.
  const four = Array.from({ length: 4 }, () => person(Keypair.generate())); for (const p of four) { await p.open(); assert.equal((await p.signin()).ok, true); p.ac.abort(); await nap(20); p.events = []; await p.open(); assert.equal(p.events[0][1].wallet, p.wallet); }
  guest.over = null; guest.events = [];
  for (const p of four) await p.play();
  for (const p of [guest, ...four]) assert.equal((await p.post('/api/join')).ok, true); const seventh = person(); await seventh.open(); assert.equal((await seventh.post('/api/join')).ok, true); const eighth = person(); await eighth.open(); assert.equal((await eighth.post('/api/join')).status, 409, 'a limit for each connection');
  await until(() => guest.over, 'round 2'); const o = guest.over; assert.equal(o.prize.wallets, 4); assert.equal(o.prize.lamports, 8e8); assert.ok(four.every((p) => p.views > 0 && p.seat >= 0));
  const best = o.rank.find((i) => o.people[i].wallet); assert.equal(o.paid.seat, best); assert.equal(o.paid.wallet, four.find((p) => p.seat === best).wallet);
  await until(() => s.transfers.length, 'the payment'); await nap(100); assert.equal(s.transfers.length, 1); assert.equal(s.transfers[0].to, o.paid.wallet); assert.equal(s.transfers[0].n, 8e8);
  const kept = await (await fetch(base + '/api/round/2')).json(); assert.deepEqual(kept.rank, o.rank); assert.ok(kept.people.every((p) => p.shots >= p.hits));
  const st = await (await fetch(base + '/api/state')).json(); assert.equal(st.pot.payouts[0].state, 'paid'); assert.equal(st.pot.pot, 2e8); assert.ok(st.leaders.some((p) => p.won === 8e8));
  const pub = JSON.stringify([st, kept]); assert.ok(!pub.includes(core.b58encode(k.secretKey)) && !pub.includes('"ip"')); await until(() => arena.phase === 'lobby', 'lobby');

  // Round 3: the same people, but nobody does enough damage. The prize stays where it is.
  process.env.PRIZE_DAMAGE = '1000'; process.env.MIN_PRIZE_SOL = '0.01'; guest.over = null; for (const p of four) { p.seat = -1; assert.equal((await p.post('/api/join')).ok, true); } await until(() => guest.over, 'round 3'); assert.ok(guest.over.prize.lamports > 0); assert.equal(guest.over.paid, null); assert.match(guest.over.note, /damage/); await nap(60); assert.equal(s.transfers.length, 1); await until(() => arena.phase === 'lobby', 'lobby');

  // A wallet nobody has used may play, but not for the prize.
  s.history = 1; const fresh = person(Keypair.generate()); await fresh.open(); await guest.post('/api/leave'); for (const p of [...four, seventh]) await p.post('/api/leave'); await fresh.signin(); assert.match((await fresh.post('/api/join')).note, /too new/); await fresh.post('/api/leave');
  // The office
  const H = { 'X-Admin-Token': 'secret-for-test' }, off = await guest.post('/api/admin/state', {}, H); assert.equal(off.pump.wallet, k.publicKey.toBase58()); assert.equal(off.pump.bps, 10000); assert.ok(!JSON.stringify(off).includes(core.b58encode(k.secretKey)));
  const png = 'data:image/png;base64,' + Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), Buffer.alloc(200)]).toString('base64'), md = await guest.post('/api/admin/metadata', { logo: png, name: 'Rug', symbol: 'RUG', twitter: '@rug' }, H); assert.equal(md.status, 201); const j = await (await fetch(base + new URL(md.uri).pathname)).json(); assert.equal(j.twitter, 'https://x.com/rug');
  const mint = Keypair.generate().publicKey.toBase58(); assert.equal((await guest.post('/api/admin/coin', { mint, symbol: 'RUG', venue: 'pump' }, H)).ok, true); assert.equal((await (await fetch(base + '/api/state')).json()).pot.coin.symbol, 'RUG'); const c = await guest.post('/api/admin/claim', {}, H); assert.ok(c.rows.some((r) => r.name === '$RUG on pump.fun' && r.note && !r.note.includes('127.0.0.1')));
  assert.equal((await guest.post('/api/rpc/devnet', { method: 'getBalance', params: [mint] }, H)).status, 200); assert.equal((await guest.post('/api/rpc/devnet', { method: 'requestAirdrop' }, H)).status, 400);
  await guest.post('/api/admin/shut', { on: true }, H); assert.equal((await guest.post('/api/join')).status, 409);
  console.log('Server tests passed'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });

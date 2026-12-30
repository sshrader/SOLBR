// The fight as this page sees it. Yourself is predicted. Everybody else is shown a tenth of a second late, sliding smoothly between
// the places the server said they were.
import { DT, TICK, act, advance, living, over, newGame, zoneAt } from '../../shared/sim.js';
import { packInput, readView } from '../../shared/wire.js';
import { makePredictor } from './predict.js';
import { makeBot, NAMES } from '../../server/bots.js';
const LATE = 0.1, mix = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;

export function makeFight({ map, seat, on, input }) {
  let ws = null, me = null, view = null, shift = null, spare = 0, last = 0, seq = 0, closed = false, ping = 0; const seen = new Map(), sent = new Map();
  const note = (id, t, p) => { let l = seen.get(id); if (!l) seen.set(id, (l = [])); if (l.length && t - l[l.length - 1].t > 0.4) l.length = 0; l.push({ t, ...p }); if (l.length > 24) l.shift(); };
  function connect() {
    ws = new WebSocket(location.origin.replace(/^http/, 'ws') + '/play'); ws.binaryType = 'arraybuffer';
    ws.onmessage = (m) => {
      if (typeof m.data === 'string') { for (const e of JSON.parse(m.data)) on(e); return; }
      const v = readView(new DataView(m.data)), t = v.tick * DT, now = performance.now() / 1000; if (view && !view.tick && v.tick) { shift = null; seen.clear(); } view = v; const s = t - now; shift = shift === null || s > shift ? s : shift + (s - shift) * 0.01; // the quickest arrivals say what time it is over there
      for (const p of v.folk) note(p.id, t, p); if (v.id === seat && v.alive) { if (sent.has(v.ack)) { const d = performance.now() - sent.get(v.ack); ping = ping ? ping * 0.9 + d * 0.1 : d; for (const k of sent.keys()) if (k <= v.ack) sent.delete(k); } if (!me) me = makePredictor(map, seat, v, seq); me.correct(v); } else { if (me) { seq = me.seq; me = null; } note(v.id, t, { id: v.id, x: v.x, z: v.z, a: v.a, hp: v.hp, shield: v.shield, gun: v.gun, dashing: v.dash > 0 }); }
    };
    ws.onclose = (e) => { if (!closed && e.code !== 4000) setTimeout(() => { if (!closed) connect(); }, 600); if (me) seq = me.seq; me = null; };
  }
  connect();
  return {
    get me() { return me; }, get view() { return view; }, get ping() { return ping; }, close() { closed = true; if (ws) ws.close(); },
    frame(dt) {
      const out = new Map(), now = performance.now() / 1000; let k = 1;
      if (shift !== null) { const t = now + shift - LATE; for (const [id, l] of seen) { const n = l[l.length - 1]; if (t - n.t > 0.35) if (!(view && view.tick === 0)) continue; let i = l.length - 1; while (i > 0 && l[i - 1].t > t) i--; const b = l[i], a = l[i - 1] || b, q = b.t > a.t ? Math.max(0, Math.min(1, (t - a.t) / (b.t - a.t))) : 1; out.set(id, { ...b, x: a.x + (b.x - a.x) * q, z: a.z + (b.z - a.z) * q, a: mix(a.a, b.a, q) }); } }
      if (me) {
        if (!view.tick) spare = 0; // nobody moves until the landing is over
        spare = view.tick ? Math.min(spare + dt, 0.15) : 0; while (spare >= DT) { spare -= DT; const foes = [...out.values()].filter((p) => p.id !== seat), wait = me.body.wait, r = me.step(input.read(me.at(1), foes)); if (ws.readyState === 1) { ws.send(packInput(r.seq, r.input)); sent.set(r.seq, performance.now()); if (sent.size > 90) sent.delete(sent.keys().next().value); } if (r.shot) r.shot.dirs.forEach((a) => on({ k: 'shot', p: seat, x: me.body.x, z: me.body.z, a, gun: r.shot.gun, local: true })); if (me.body.wait > wait) on({ k: 'dash' }); }
        k = spare / DT; me.ease(dt); const b = me.body, p = me.at(k); out.set(seat, { id: seat, ...p, a: b.a, hp: view.hp, shield: view.shield, gun: b.gun, dashing: b.dash > 0 });
      }
      return { folk: out, zone: view && view.zone, eye: view ? view.id : -1 };
    },
  };
}

// Something to watch while nobody is playing: bots fighting it out on your own machine.
export function makeShow({ on }) {
  const seed = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''), n = 12, g = newGame(seed, n), bots = g.players.map(() => makeBot()); let spare = 0, done = false;
  return {
    show: true, map: g.map, items: [...g.items.values()].map((i) => [i.id, i.kind, i.x, i.z]), people: g.players.map((_, i) => ({ name: NAMES[i], bot: true })), close() {}, get done() { return done; },
    frame(dt) { spare = Math.min(spare + dt, 0.1); while (spare >= DT) { spare -= DT; if (!done) { for (const p of g.players) if (p.alive) act(g, p, bots[p.id](g, p)); advance(g); const ev = g.ev; g.ev = []; ev.forEach(on); done = over(g); } } return { folk: new Map(living(g).map((p) => [p.id, { ...p, dashing: p.dash > 0 }])), zone: zoneAt(g.rings, g.t), eye: -1 }; },
  };
}
export const SECOND = TICK;

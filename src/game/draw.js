// Draws the rug and everybody on it, and acts out each turn.
import { DIRS } from '../../shared/game.js';
const INK = '#1f2a5a', MADDER = '#b32d3c', DEEP = '#962433', SAFFRON = '#f2b233', IVORY = '#fbf0d9', TEAL = '#1c7480';
const COLORS = ['#ffd45e', '#8ee3b0', '#ff9fb8', '#9fd0ff', '#f7f1e1', '#c7a6ff', '#ffb072', '#c9e265'];
const calm = matchMedia('(prefers-reduced-motion: reduce)');
export const ACT = 1400; // how long a turn takes to act out
const T = { step: [0, 340], shove: [360, 560], slide: [500, 800], pull: [840, 1240], drop: [820, 1340] };
const part = (t, [a, b]) => Math.max(0, Math.min(1, (t - a) / (b - a))), ease = (k) => 1 - (1 - k) * (1 - k);

export function makeBoard(canvas) {
  const g = canvas.getContext('2d');
  let v = null, people = [], seat = -1, pick = null, picking = false, tile = 0, dpr = 1, rug = null, rugKey = '', act = null, started = 0, frame = 0;

  function fit() {
    const w = canvas.clientWidth; dpr = Math.min(2, window.devicePixelRatio || 1); if (!w || !v) return;
    canvas.width = canvas.height = Math.round(w * dpr); tile = canvas.width / (v.size + 1.5); weave();
  }
  const X = (x) => (x + 0.75) * tile, Y = (y) => (y + 0.55) * tile;

  // The whole rug is woven once, then cut into tiles, so the pattern runs on across them.
  function weave() {
    const n = v.size, key = n + ':' + tile; if (key === rugKey) return; rugKey = key;
    rug = document.createElement('canvas'); rug.width = rug.height = Math.ceil(tile * n); const c = rug.getContext('2d'), mid = (n - 1) / 2;
    const dia = (x, y, r, f) => { c.fillStyle = f; c.beginPath(); c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y); c.fill(); };
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const ring = Math.min(x, y, n - 1 - x, n - 1 - y), odd = (x + y) % 2, px = x * tile, py = y * tile, cx = px + tile / 2, cy = py + tile / 2, far = Math.abs(x - mid) + Math.abs(y - mid), medal = far <= n * 0.3;
      c.fillStyle = ring === 0 ? (odd ? '#28356c' : INK) : medal ? (odd ? '#22808c' : TEAL) : odd ? MADDER : DEEP; c.fillRect(px, py, tile + 1, tile + 1);
      if (ring === 0) { dia(cx, cy, tile * 0.3, SAFFRON); dia(cx, cy, tile * 0.17, MADDER); }
      else if (medal) { dia(cx, cy, tile * 0.24, odd ? IVORY : SAFFRON); dia(cx, cy, tile * 0.13, TEAL); }
      else { c.fillStyle = odd ? SAFFRON : IVORY; const s = tile * 0.07; for (const [a, b] of [[0, -2], [0, 2], [-2, 0], [2, 0], [0, 0]]) c.fillRect(cx + a * s - s / 2, cy + b * s - s / 2, s, s); }
      c.strokeStyle = 'rgba(20,16,50,.28)'; c.lineWidth = Math.max(1, tile * 0.025); c.strokeRect(px, py, tile, tile);
    }
  }

  const stateOf = (i, tiles) => tiles[i];
  function drawTile(i, tiles, now, fall) {
    const n = v.size, x = i % n, y = Math.floor(i / n), loose = stateOf(i, tiles) === '2', px = X(x), py = Y(y);
    g.save(); g.translate(px + tile / 2, py + tile / 2);
    if (fall) { g.globalAlpha = 1 - fall; g.translate(0, fall * fall * tile * 1.2); g.rotate(fall * (i % 2 ? 0.9 : -0.9)); g.scale(1 - fall * 0.7, 1 - fall * 0.7); }
    else if (loose) { if (!calm.matches) g.rotate(Math.sin(now / 90 + i * 2) * 0.045); g.scale(0.9, 0.9); }
    // The rug's edge, seen wherever there is nothing below it.
    if (fall || loose || y === n - 1 || stateOf(i + n, tiles) === '0') { g.fillStyle = loose ? '#c98a1a' : '#5c1424'; g.fillRect(-tile / 2, tile / 2 - 1, tile, tile * 0.13); g.fillStyle = IVORY; if (y === n - 1 && !loose) for (let k = 0; k < 5; k++) g.fillRect(-tile / 2 + tile * (0.07 + k * 0.2), tile / 2 + tile * 0.12, tile * 0.05, tile * 0.16); }
    g.drawImage(rug, x * tile, y * tile, tile, tile, -tile / 2, -tile / 2, tile + 0.6, tile + 0.6);
    if (loose && !fall) { // stripes as well as colour, so it does not rest on colour alone
      g.beginPath(); g.rect(-tile / 2, -tile / 2, tile, tile); g.clip(); g.fillStyle = 'rgba(251,240,217,.62)'; g.fillRect(-tile / 2, -tile / 2, tile, tile); g.strokeStyle = SAFFRON; g.lineWidth = tile * 0.12;
      for (let k = -2; k < 5; k++) { g.beginPath(); g.moveTo(-tile / 2 + k * tile * 0.3 - tile * 0.3, tile / 2); g.lineTo(-tile / 2 + k * tile * 0.3 + tile * 0.7, -tile / 2); g.stroke(); }
      g.strokeStyle = INK; g.lineWidth = Math.max(1.5, tile * 0.05); g.strokeRect(-tile / 2, -tile / 2, tile, tile);
    }
    g.restore();
  }

  function drawPlayer(i, p, now) {
    const who = people[i] || {}, r = tile * 0.31, mine = i === seat, cx = X(p.x) + tile / 2, cy = Y(p.y) + tile * 0.46;
    g.save(); g.translate(cx, cy + (p.drop ? p.drop * p.drop * tile * 1.6 : 0)); g.globalAlpha = 1 - (p.drop || 0) ** 3;
    if (!p.drop) { g.fillStyle = 'rgba(20,16,50,.3)'; g.beginPath(); g.ellipse(0, r * 1.02, r * 0.95, r * 0.36, 0, 0, 7); g.fill(); }
    g.translate(0, -(p.hop || 0) * tile * 0.28); if (p.drop) { g.rotate(p.drop * 5); g.scale(1 - p.drop * 0.75, 1 - p.drop * 0.75); }
    if (p.brace) { g.strokeStyle = IVORY; g.lineWidth = tile * 0.09; g.beginPath(); g.arc(0, 0, r * 1.42, 0, 7); g.stroke(); g.strokeStyle = INK; g.lineWidth = tile * 0.03; g.beginPath(); g.arc(0, 0, r * 1.6, 0, 7); g.stroke(); }
    g.lineWidth = Math.max(1.5, tile * 0.055); g.strokeStyle = INK; g.fillStyle = who.bot ? '#b9c3cf' : COLORS[i % COLORS.length];
    if (who.bot) { g.beginPath(); g.moveTo(0, -r); g.lineTo(0, -r * 1.45); g.stroke(); }
    g.beginPath(); if (who.bot) g.roundRect(-r * 0.92, -r * 0.92, r * 1.84, r * 1.84, r * 0.3); else g.arc(0, 0, r, 0, 7);
    g.save(); g.strokeStyle = IVORY; g.lineWidth *= 2.1; g.stroke(); g.restore(); g.fill(); g.stroke(); // a pale rim, to stand out on the dark border too
    if (who.bot) { g.fillStyle = MADDER; g.beginPath(); g.arc(0, -r * 1.5, r * 0.17, 0, 7); g.fill(); }
    const f = p.face == null ? [0, 0.4] : DIRS[p.face], ex = f[0] * r * 0.34, ey = f[1] * r * 0.3 - r * 0.08; // eyes point where they are going
    g.fillStyle = '#fff'; for (const s of [-1, 1]) { g.beginPath(); g.arc(ex + s * r * 0.34, ey, r * 0.27, 0, 7); g.fill(); } g.fillStyle = INK; for (const s of [-1, 1]) { g.beginPath(); g.arc(ex * 1.35 + s * r * 0.34, ey * 1.35, r * 0.14, 0, 7); g.fill(); }
    if (p.lunge) { const d = DIRS[p.face]; g.fillStyle = IVORY; g.strokeStyle = INK; g.beginPath(); g.arc(d[0] * r * 1.35, d[1] * r * 1.35, r * 0.34, 0, 7); g.fill(); g.stroke(); }
    if (mine && !p.drop) { const b = calm.matches ? 0 : Math.sin(now / 260) * tile * 0.04, y = -r * 1.75 + b; g.fillStyle = '#fff'; g.strokeStyle = INK; g.beginPath(); g.moveTo(-r * 0.46, y - r * 0.6); g.lineTo(r * 0.46, y - r * 0.6); g.lineTo(0, y); g.closePath(); g.stroke(); g.fill(); }
    g.restore();
  }

  function drawPick() {
    if (seat < 0 || act || !v.players[seat] || !v.players[seat][2]) return; const [x, y] = v.players[seat], cx = X(x) + tile / 2, cy = Y(y) + tile / 2;
    if (picking) { g.lineWidth = Math.max(2, tile * 0.05); g.strokeStyle = 'rgba(255,255,255,.95)'; for (const [dx, dy] of DIRS) if (tileOk(x + dx, y + dy)) g.strokeRect(X(x + dx) + tile * 0.08, Y(y + dy) + tile * 0.08, tile * 0.84, tile * 0.84); }
    if (!pick) return;
    if (pick.a === 'brace') { g.strokeStyle = '#fff'; g.lineWidth = tile * 0.1; g.beginPath(); g.arc(cx, cy, tile * 0.47, 0, 7); g.stroke(); return; }
    const a = Math.atan2(DIRS[pick.d][1], DIRS[pick.d][0]), shove = pick.a === 'shove'; g.save(); g.translate(cx, cy); g.rotate(a); g.fillStyle = shove ? SAFFRON : '#fff'; g.strokeStyle = INK; g.lineWidth = Math.max(1.5, tile * 0.05); const h = shove ? 0.2 : 0.1;
    g.beginPath(); g.moveTo(tile * 0.42, -tile * h); g.lineTo(tile * 0.78, -tile * h); g.lineTo(tile * 0.78, -tile * (h + 0.15)); g.lineTo(tile * 1.14, 0); g.lineTo(tile * 0.78, tile * (h + 0.15)); g.lineTo(tile * 0.78, tile * h); g.lineTo(tile * 0.42, tile * h); g.closePath(); g.stroke(); g.fill(); g.restore();
  }
  const tileOk = (x, y) => x >= 0 && y >= 0 && x < v.size && y < v.size && v.tiles[y * v.size + x] !== '0';

  // Where everybody is, t milliseconds into the turn being acted out.
  function poses(t) {
    const out = v.players.map(([x, y, alive]) => ({ x, y, gone: !alive })); if (!act) return out;
    act.from.forEach(([x, y, alive], i) => { out[i] = { x, y, gone: !alive }; });
    const to = (p, x, y, k) => { p.x += (x - p.x) * k; p.y += (y - p.y) * k; };
    for (const e of act.ev) {
      const p = out[e.p]; if (!p) continue;
      if (e.k === 'step') { const k = part(t, T.step); if (k > 0) p.face = DIRS.findIndex(([a, b]) => a === e.x - p.x && b === e.y - p.y); p.hop = Math.sin(k * Math.PI); to(p, e.x, e.y, ease(k)); }
      else if (e.k === 'bump') { const k = Math.sin(part(t, T.step) * Math.PI) * 0.3; p.face = e.d; p.x += DIRS[e.d][0] * k; p.y += DIRS[e.d][1] * k; }
      else if (e.k === 'brace') p.brace = t > 200 && t < 950;
      else if (e.k === 'shove') { const k = Math.sin(part(t, T.shove) * Math.PI); if (t >= T.shove[0]) p.face = e.d; p.lunge = k > 0; p.x += DIRS[e.d][0] * k * 0.25; p.y += DIRS[e.d][1] * k * 0.25; }
      else if (e.k === 'slide') to(p, e.x, e.y, ease(part(t, T.slide)));
      else if (e.k === 'fall') { to(p, e.x, e.y, ease(part(t, T.slide))); p.drop = part(t, T.drop); }
      else if (e.k === 'drop') p.drop = part(t, T.drop);
      if (p.drop >= 1) p.gone = true;
    }
    return out;
  }

  function paint(now) {
    frame = requestAnimationFrame(paint); if (!v || !tile) return; if (canvas.clientWidth && Math.abs(canvas.width - Math.round(canvas.clientWidth * dpr)) > 1) fit();
    let t = now - started; if (act && (t >= ACT || calm.matches)) act = null;
    g.clearRect(0, 0, canvas.width, canvas.height);
    const tiles = act ? act.tiles : v.tiles, k = act ? part(t, T.pull) : 0;
    for (let i = 0; i < tiles.length; i++) if (tiles[i] !== '0') { const going = act && act.pulled.has(i) ? k : 0; if (going < 1) drawTile(i, tiles, now, going); }
    drawPick(); const ps = poses(t); ps.map((p, i) => [p, i]).filter(([p]) => !p.gone).sort((a, b) => a[0].y - b[0].y).forEach(([p, i]) => drawPlayer(i, p, now));
  }
  frame = requestAnimationFrame(paint); new ResizeObserver(fit).observe(canvas);

  return {
    set(view, folk, mySeat) { v = view; people = folk; seat = mySeat; act = null; pick = null; fit(); },
    play(view, ev) { const pulled = new Set((ev.find((e) => e.k === 'pull') || { tiles: [] }).tiles); act = { from: v.players, tiles: v.tiles, ev, pulled }; v = { ...v, ...view }; started = performance.now(); pick = null; },
    pick(p) { pick = p; }, picking(on) { picking = on; }, get busy() { return !!act; },
    at(clientX, clientY) { const b = canvas.getBoundingClientRect(), s = canvas.width / b.width; return [Math.floor(((clientX - b.left) * s) / tile - 0.75), Math.floor(((clientY - b.top) * s) / tile - 0.55)]; },
  };
}
export const colorOf = (i, bot) => (bot ? '#b9c3cf' : COLORS[i % COLORS.length]);

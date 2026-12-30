// Keyboard and mouse, or two thumbs. Gives { mx, mz, a, b } whenever it is asked.
import { FIRE, DASH, SWAP } from '../../shared/sim.js';
import { $ } from '../ui.js';
export function makeInput(canvas, scene, live) {
  const keys = new Set(), at = { x: 0, y: 0, down: false }, L = { id: null, x: 0, y: 0 }, A = { id: null, x: 0, y: 0 }; let a = 0, tapDash = false, tapSwap = false, touched = false;
  const typing = (e) => /INPUT|TEXTAREA|SELECT/.test(e.target.tagName), used = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyE']);
  addEventListener('keydown', (e) => { if (typing(e) || e.ctrlKey || e.metaKey || e.altKey || !used.has(e.code)) return; if (live()) { e.preventDefault(); if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur(); } keys.add(e.code); }); addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); at.down = false; });
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') { at.x = e.clientX; at.y = e.clientY; } }); canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse' && e.button === 0) { at.x = e.clientX; at.y = e.clientY; at.down = true; } }); addEventListener('pointerup', (e) => { if (e.pointerType === 'mouse') at.down = false; }); canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  // Thumbs: wherever the left one lands is the middle of the moving stick, and the same on the right for aiming. Pushing the aim stick out fires.
  const REACH = 52, sides = [[L, $('stickL')], [A, $('stickR')]], place = (el, s) => { el.style.transform = 'translate(' + (s.ox || 0) + 'px,' + (s.oy || 0) + 'px)'; el.firstElementChild.style.transform = 'translate(' + s.x * REACH + 'px,' + s.y * REACH + 'px)'; };
  canvas.addEventListener('pointerdown', (e) => { if (e.pointerType === 'mouse') return; if (!touched) { touched = true; document.body.classList.add('touch'); } const [s, el] = sides[e.clientX < innerWidth / 2 ? 0 : 1]; if (s.id !== null || !live()) return; e.preventDefault(); s.id = e.pointerId; const r = el.parentElement.getBoundingClientRect(), hx = r.left + el.offsetLeft + el.offsetWidth / 2, hy = r.top + el.offsetTop + el.offsetHeight / 2; s.sx = e.clientX; s.sy = e.clientY; s.ox = e.clientX - hx; s.oy = e.clientY - hy; s.x = s.y = 0; el.classList.add('held'); place(el, s); });
  addEventListener('pointermove', (e) => { for (const [s, el] of sides) if (s.id === e.pointerId) { let x = (e.clientX - s.sx) / REACH, y = (e.clientY - s.sy) / REACH; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } s.x = x; s.y = y; place(el, s); } }); const lift = (e) => { for (const [s, el] of sides) if (s.id === e.pointerId) { s.id = null; s.x = s.y = s.ox = s.oy = 0; el.classList.remove('held'); place(el, s); } }; addEventListener('pointerup', lift); addEventListener('pointercancel', lift);
  $('dash').addEventListener('pointerdown', (e) => { e.preventDefault(); tapDash = true; }); $('swap').addEventListener('click', () => { tapSwap = true; });
  const k = (...l) => l.some((c) => keys.has(c));
  return {
    // me: where you are. foes: who you can see, for the gentle pull that makes thumbs a fair match for a mouse.
    read(me, foes) {
      let mx = (k('KeyD', 'ArrowRight') ? 1 : 0) - (k('KeyA', 'ArrowLeft') ? 1 : 0), mz = (k('KeyS', 'ArrowDown') ? 1 : 0) - (k('KeyW', 'ArrowUp') ? 1 : 0), b = 0; const l = Math.hypot(mx, mz); if (l > 1) { mx /= l; mz /= l; } if (L.id !== null) { const m = Math.hypot(L.x, L.y); if (m > 0.18) { mx = L.x; mz = L.y; } }
      if (touched) { const m = Math.hypot(A.x, A.y); if (m > 0.25) { a = Math.atan2(A.y, A.x); let best = 0.24, to = null; for (const f of foes) { const d = Math.atan2(f.z - me.z, f.x - me.x), off = Math.abs(Math.atan2(Math.sin(d - a), Math.cos(d - a))); if (off < best && Math.hypot(f.x - me.x, f.z - me.z) < 17) { best = off; to = d; } } if (to !== null) a += Math.atan2(Math.sin(to - a), Math.cos(to - a)) * 0.65; if (m > 0.55) b |= FIRE; } else if (Math.hypot(mx, mz) > 0.3) a = Math.atan2(mz, mx); }
      else { const p = scene.aim(at.x, at.y); if (p) a = Math.atan2(p[1] - me.z, p[0] - me.x); if (at.down) b |= FIRE; }
      if (tapDash || k('Space', 'ShiftLeft', 'ShiftRight')) b |= DASH; if (tapSwap || k('KeyE')) b |= SWAP; tapDash = tapSwap = false; return { mx, mz, a, b };
    },
    release() { keys.clear(); at.down = false; for (const [s, el] of sides) { s.id = null; s.x = s.y = s.ox = s.oy = 0; el.classList.remove('held'); place(el, s); } },
  };
}

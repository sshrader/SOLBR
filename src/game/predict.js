// Your own character, moved here and now with the server's own movement code. When the server's answer arrives it is taken as the truth,
// the inputs it had not seen yet are played again on top, and any difference is smoothed away instead of jumping.
import { newBody, moveBody, fire, DT } from '../../shared/sim.js';
import { tidy } from '../../shared/wire.js';
const KEYS = ['x', 'z', 'dx', 'dz', 'dash', 'wait', 'cool', 'gun', 'ammo', 'shots'];
export function makePredictor(map, id, at, firstSeq = 0) {
  const p = Object.assign(newBody(0, 0), at); let pending = [], seq = firstSeq, ox = p.x, oz = p.z, ex = 0, ez = 0;
  return {
    body: p, get seq() { return seq; }, off: 0,
    step(raw) { const i = tidy(raw); ox = p.x; oz = p.z; moveBody(p, i, map); const shot = fire(p, i, id); pending.push([++seq, i]); if (pending.length > 90) pending.shift(); return { seq, input: i, shot }; },
    correct(v) {
      const x = p.x, z = p.z; pending = pending.filter((q) => q[0] > v.ack); for (const k of KEYS) p[k] = v[k];
      for (const [, i] of pending) { moveBody(p, i, map); fire(p, i, id); }
      const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz); this.off = d; ox -= dx; oz -= dz; if (d < 3) { ex += dx; ez += dz; } else { ex = ez = 0; }
    },
    ease(dt) { const k = Math.exp(-dt * 12); ex *= k; ez *= k; },
    at: (k) => ({ x: ox + (p.x - ox) * k + ex, z: oz + (p.z - oz) * k + ez }), DT,
  };
}

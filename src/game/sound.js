// Every sound is made here, from a few falling notes. Nothing plays before the first tap or key.
let ctx = null, on = true; try { on = localStorage.getItem('solbr:sound') !== 'off'; } catch (e) { /* fine */ }
const wake = () => { if (on && !ctx) { try { ctx = new AudioContext(); } catch (e) { /* silent */ } } }; addEventListener('pointerdown', wake); addEventListener('keydown', wake);
function note(from, to, at, len, vol, type = 'triangle') { if (!on || !ctx) return; const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + len); }
export const sound = {
  get on() { return on; }, toggle() { on = !on; try { localStorage.setItem('solbr:sound', on ? 'on' : 'off'); } catch (e) { /* fine */ } wake(); return on; },
  pick: () => note(520, 700, 0, 0.07, 0.08), start: () => [392, 523, 659].forEach((f, i) => note(f, f, i * 0.11, 0.16, 0.1)), win: () => [523, 659, 784, 1047].forEach((f, i) => note(f, f, i * 0.13, 0.3, 0.12)), hurry: () => note(880, 860, 0, 0.05, 0.05, 'square'),
  turn(ev) { if (ev.some((e) => e.k === 'shove' && e.t >= 0)) note(170, 60, 0.45, 0.14, 0.22, 'square'); if (ev.some((e) => e.k === 'pull')) note(320, 90, 0.85, 0.3, 0.07, 'sawtooth'); ev.filter((e) => e.k === 'fall' || e.k === 'drop').slice(0, 3).forEach((e, i) => note(760, 130, 0.85 + i * 0.09, 0.5, 0.09)); },
};

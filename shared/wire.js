'use strict';
// What travels between the page and the server during a round, packed small: an input is 10 bytes, a view of the fight about 200.
// Shared by both sides so they cannot disagree.
const TAU = Math.PI * 2, wrap = (a) => ((a % TAU) + TAU) % TAU;
// The page rounds its own inputs the same way before it uses them, so its prediction starts from exactly what the server will see.
const tidy = (i) => ({ mx: Math.round(Math.max(-1, Math.min(1, i.mx)) * 100) / 100, mz: Math.round(Math.max(-1, Math.min(1, i.mz)) * 100) / 100, a: Math.floor((wrap(i.a) / TAU) * 65536) % 65536 / 65536 * TAU, b: i.b & 7 });
function packInput(seq, i) { const v = new DataView(new ArrayBuffer(10)); v.setUint32(0, seq); v.setInt8(4, Math.round(i.mx * 100)); v.setInt8(5, Math.round(i.mz * 100)); v.setUint16(6, Math.round((i.a / TAU) * 65536) % 65536); v.setUint8(8, i.b); return v.buffer; }
function readInput(v) { if (v.byteLength !== 10) return null; return { seq: v.getUint32(0), mx: v.getInt8(4) / 100, mz: v.getInt8(5) / 100, a: (v.getUint16(6) / 65536) * TAU, b: v.getUint8(8) & 7 }; }

const HEAD = 75, EACH = 9;
// me: whose eyes this is through. ack: the last of their inputs that was played.
function packView(g, me, ack, zone, folk) {
  const v = new DataView(new ArrayBuffer(HEAD + folk.length * EACH)); let o = 0; const f = (x) => { v.setFloat32(o, x); o += 4; }, u = (x) => { v.setUint8(o, x); o += 1; };
  v.setUint32(0, g.ticks); v.setUint32(4, ack); o = 8; u(me.id); u(me.alive ? 1 : 0); u(Math.ceil(me.hp)); u(Math.ceil(me.shield)); u(me.gun); u(me.ammo); v.setUint16(o, me.shots); o += 2;
  [me.x, me.z, me.a, me.dx, me.dz, me.dash, me.wait, me.cool].forEach(f); [zone.x, zone.z, zone.r, zone.nx, zone.nz, zone.nr].forEach(f); u(zone.closing ? 1 : 0); u(Math.min(255, Math.ceil(zone.left)));
  u(folk.length); for (const p of folk) { u(p.id); v.setInt16(o, Math.round(p.x * 100)); v.setInt16(o + 2, Math.round(p.z * 100)); v.setUint8(o + 4, Math.round((wrap(p.a) / TAU) * 256) & 255); o += 5; u(Math.ceil(p.hp)); u(Math.ceil(p.shield)); u(p.gun | (p.dash > 0 ? 8 : 0)); }
  return v.buffer;
}
function readView(v) {
  let o = 8; const f = () => { const x = v.getFloat32(o); o += 4; return x; }, u = () => v.getUint8(o++);
  const r = { tick: v.getUint32(0), ack: v.getUint32(4), id: u(), alive: !!u(), hp: u(), shield: u(), gun: u(), ammo: u(), shots: v.getUint16((o += 2) - 2), x: f(), z: f(), a: f(), dx: f(), dz: f(), dash: f(), wait: f(), cool: f() };
  r.zone = { x: f(), z: f(), r: f(), nx: f(), nz: f(), nr: f(), closing: !!u(), left: u() }; const n = u(); r.folk = []; for (let i = 0; i < n; i++) { const p = { id: u(), x: v.getInt16(o) / 100, z: v.getInt16(o + 2) / 100, a: (v.getUint8(o + 4) / 256) * TAU }; o += 5; p.hp = u(); p.shield = u(); const w = u(); p.gun = w & 7; p.dashing = !!(w & 8); r.folk.push(p); } return r;
}
module.exports = { HEAD, EACH, tidy, packInput, readInput, packView, readView };

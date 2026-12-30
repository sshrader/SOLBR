// The soldiers and their guns. Each soldier is one skinned mesh on thirteen bones, built here from lofted limbs and rounded boxes, so
// there are no model files. The animation is worked out every frame from what the player is doing: legs follow the direction they
// run in, the upper body follows the aim, and both hands stay on the gun.
//
// Forward is +x, up is +y, and the right hand is on the +z side. Sizes are metres.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const GUN_HEIGHT = 1.45; // how high shots fly
const HIPS = 0, CHEST = 1, HEAD = 2, UP = [3, 5], FORE = [4, 6], THIGH = [7, 10], SHIN = [8, 11], FOOT = [9, 12]; // left, right
const Y = { hip: 0.93, chest: 1.12, neck: 1.52, shoulder: 1.45 }, ARM = [0.31, 0.3], LEG = [0.43, 0.42], SHOULDER = 0.255, HIPW = 0.125;
const KIT = '#3b3f30', STRAP = '#847a58', CLOTH = '#7d7a52', SKIN = '#c98f6b', BOOT = '#2b251e', STEEL = '#8d9698', JOINT = '#2c2e30';
// How much of the player's colour a part takes: PLAIN none, WEAR some, with camouflage, TEAM nearly all.
const PLAIN = 0, WEAR = 0.34, TEAM = 0.92;

/* ---------- building ---------- */
function dress(geo, color, tint, glow, weigh) {
  const g = geo.index ? geo.toNonIndexed() : geo, n = g.attributes.position.count, c = new THREE.Color(color), col = new Float32Array(n * 3), fx = new Float32Array(n * 2), si = new Uint16Array(n * 4), sw = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) { col.set([c.r, c.g, c.b], i * 3); fx.set([tint, glow], i * 2); const w = weigh(g.attributes.position.getY(i), i); si.set([w[0], w[1] || 0, 0, 0], i * 4); sw.set([1 - (w[2] || 0), w[2] || 0, 0, 0], i * 4); }
  g.deleteAttribute('uv'); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('fx', new THREE.BufferAttribute(fx, 2)); g.setAttribute('skinIndex', new THREE.BufferAttribute(si, 4)); g.setAttribute('skinWeight', new THREE.BufferAttribute(sw, 4)); return g;
}
// A tube through rings of [y, depth, width, x shift], squarer as sq grows. Joints bend smoothly between two bones.
function loft(rings, z, sq, sides = 10) {
  const pos = [], idx = [], n = rings.length; for (const [y, d, w, x = 0] of rings) for (let k = 0; k < sides; k++) { const a = (k / sides) * Math.PI * 2 + Math.PI / sides, c = Math.cos(a), s = Math.sin(a), e = 2 / sq; pos.push(x + Math.sign(c) * Math.abs(c) ** e * d, y, z + Math.sign(s) * Math.abs(s) ** e * w); }
  for (let r = 0; r < n - 1; r++) for (let k = 0; k < sides; k++) { const a = r * sides + k, b = r * sides + ((k + 1) % sides), c = a + sides, d = b + sides; idx.push(a, b, c, b, d, c); }
  for (const [r, f] of [[0, 1], [n - 1, 0]]) { const o = pos.length / 3; pos.push(rings[r][3] || 0, rings[r][0], z); for (let k = 0; k < sides; k++) { const a = r * sides + k, b = r * sides + ((k + 1) % sides); f ? idx.push(o, b, a) : idx.push(o, a, b); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
const block = (w, h, d, r = 0.03) => new RoundedBoxGeometry(w, h, d, 1, Math.min(r, w / 2.1, h / 2.1, d / 2.1));
const joint = (y, top, below, soft = 0.07) => (v) => [top, below, Math.max(0, Math.min(1, (y + soft - v) / (soft * 2)))];

function build(bot) {
  const out = [], on = (geo, bone, color, tint = PLAIN, glow = 0) => out.push(dress(geo, color, tint, glow, () => [bone])), soft = (geo, w, color, tint) => out.push(dress(geo, color, tint, 0, w)), at = (geo, x, y, z, rz = 0, ry = 0) => geo.rotateZ(rz).rotateY(ry).translate(x, y, z);
  const cloth = bot ? JOINT : CLOTH, wear = bot ? PLAIN : WEAR, plate = bot ? STEEL : KIT;
  // body
  soft(loft([[0.8, 0.12, 0.15], [0.9, 0.165, 0.205], [1.02, 0.15, 0.185], [1.14, 0.165, 0.205], [1.32, 0.18, 0.245], [1.46, 0.15, 0.235], [1.53, 0.09, 0.12]], 0, 2.5, 12), joint(1.06, CHEST, HIPS, 0.08), cloth, wear);
  on(at(block(0.31, 0.09, 0.42), 0, 0.955, 0), HIPS, plate); for (const [x, z, r] of [[0.15, -0.14, 0], [0.15, 0.1, 0], [0.02, 0.215, 1.57], [0.02, -0.215, 1.57]]) on(at(block(0.08, 0.12, 0.11), x, 0.91, z, 0, r), HIPS, STRAP);
  on(at(block(0.12, 0.36, 0.38, 0.05), 0.135, 1.29, 0), CHEST, plate, bot ? PLAIN : 0.07); on(at(block(0.12, 0.38, 0.38, 0.05), -0.135, 1.29, 0), CHEST, plate, bot ? PLAIN : 0.07); // plate carrier
  if (!bot) for (const z of [-0.12, 0, 0.12]) on(at(block(0.07, 0.15, 0.095, 0.02), 0.205, 1.2, z), CHEST, STRAP); on(at(block(0.03, 0.05, 0.2, 0.012), 0.2, 1.39, 0), CHEST, '#ffffff', TEAM, bot ? 0.9 : 0.35);
  for (const z of [-0.13, 0.13]) on(at(block(0.34, 0.04, 0.09, 0.018), 0, 1.5, z), CHEST, plate); on(at(block(0.19, 0.4, 0.36, 0.06), -0.27, 1.28, 0), CHEST, bot ? JOINT : KIT); // pack
  if (!bot) { on(at(block(0.12, 0.1, 0.3, 0.04), -0.29, 1.53, 0), CHEST, CLOTH, WEAR); on(at(block(0.03, 0.42, 0.03, 0.01), -0.33, 1.68, -0.13), CHEST, KIT); on(at(block(0.05, 0.05, 0.05, 0.02), -0.33, 1.9, -0.13), CHEST, '#ffffff', TEAM, 1); } else for (const z of [-0.09, 0.09]) on(at(new THREE.CylinderGeometry(0.05, 0.06, 0.34, 8), -0.36, 1.34, z), CHEST, STEEL);
  // head
  on(at(new THREE.CylinderGeometry(0.075, 0.095, 0.14, 8), 0, 1.55, 0), HEAD, bot ? JOINT : KIT);
  if (bot) { on(at(block(0.3, 0.26, 0.28, 0.06), 0.01, 1.72, 0), HEAD, STEEL); on(at(block(0.05, 0.075, 0.24, 0.02), 0.155, 1.735, 0), HEAD, '#ff3048', PLAIN, 1.6); on(at(block(0.16, 0.08, 0.2, 0.03), 0.08, 1.6, 0), HEAD, JOINT); on(at(block(0.03, 0.22, 0.03, 0.01), -0.05, 1.93, 0.1), HEAD, JOINT); on(at(new THREE.SphereGeometry(0.035, 6, 5), -0.05, 2.05, 0.1), HEAD, '#ff3048', PLAIN, 1.6); }
  else {
    on(new THREE.SphereGeometry(0.155, 12, 9).scale(1, 1.12, 0.93).translate(0.015, 1.69, 0), HEAD, SKIN); on(new THREE.SphereGeometry(0.163, 12, 8, 0, 6.3, 1.75, 1.4).scale(1, 1.08, 0.95).translate(0.02, 1.69, 0), HEAD, KIT); // face and mask
    on(new THREE.SphereGeometry(0.212, 14, 8, 0, 6.3, 0, 1.72).scale(1.06, 0.98, 0.98).translate(-0.005, 1.735, 0), HEAD, CLOTH, WEAR); on(at(block(0.13, 0.03, 0.3, 0.012), 0.195, 1.755, 0, -0.18), HEAD, CLOTH, WEAR); for (const z of [-0.195, 0.195]) on(at(block(0.13, 0.15, 0.05, 0.02), -0.01, 1.7, z), HEAD, KIT); // helmet
    on(at(block(0.075, 0.085, 0.27, 0.03), 0.15, 1.71, 0), HEAD, '#ffffff', TEAM, 0.75); on(at(block(0.07, 0.07, 0.1, 0.02), 0.2, 1.85, 0, 0.3), HEAD, KIT); on(new THREE.SphereGeometry(0.217, 14, 6, 0, 6.3, 0, 1.45).scale(1.06, 0.985, 0.17).translate(-0.005, 1.735, 0), HEAD, '#ffffff', TEAM, 0.12); // goggles, mount, stripe
  }
  for (const s of [0, 1]) {
    const m = s ? 1 : -1, z = m * SHOULDER, sh = Y.shoulder, el = sh - ARM[0], wr = el - ARM[1];
    soft(loft([[sh + 0.07, 0.05, 0.05], [sh + 0.03, 0.098, 0.09], [sh - 0.1, 0.09, 0.086], [el + 0.05, 0.075, 0.072], [el - 0.04, 0.074, 0.072], [el - 0.12, 0.074, 0.07], [wr + 0.03, 0.056, 0.054]], z, 2.2, 8), joint(el, UP[s], FORE[s], 0.05), cloth, wear);
    on(at(block(0.22, 0.17, 0.12, 0.05), 0, sh - 0.015, z + m * 0.055), UP[s], '#ffffff', TEAM); on(at(block(0.13, 0.1, 0.13, 0.04), -0.025, el, z), FORE[s], plate); on(at(block(0.13, 0.13, 0.125, 0.045), 0, wr - 0.02, z), FORE[s], BOOT); // shoulder, elbow, glove
    const h = m * HIPW, hy = Y.hip - 0.02, kn = hy - LEG[0], an = kn - LEG[1];
    soft(loft([[hy + 0.06, 0.1, 0.09], [hy - 0.06, 0.128, 0.115], [hy - 0.26, 0.108, 0.1], [kn + 0.05, 0.088, 0.085], [kn - 0.05, 0.088, 0.083], [kn - 0.17, 0.092, 0.084, -0.012], [an + 0.07, 0.066, 0.066]], h, 2.2, 8), joint(kn, THIGH[s], SHIN[s], 0.06), cloth, wear);
    on(at(block(0.11, 0.16, 0.16, 0.04), 0.055, kn, h), SHIN[s], bot ? STEEL : KIT, bot ? PLAIN : 0.18); on(at(block(0.09, 0.17, 0.06, 0.02), 0, hy - 0.2, h + m * 0.115), THIGH[s], STRAP); // knee, holster
    on(at(block(0.17, 0.2, 0.165, 0.05), -0.005, an + 0.08, h), SHIN[s], BOOT); on(at(block(0.3, 0.12, 0.165, 0.045), 0.06, an - 0.005, h), FOOT[s], BOOT); on(at(block(0.31, 0.035, 0.175, 0.012), 0.06, an - 0.06, h), FOOT[s], bot ? '#ff3048' : '#ffffff', bot ? PLAIN : TEAM, bot ? 0.5 : 0.15);
  }
  const g = mergeGeometries(out); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, 0), 2); return g;
}

// Colour, camouflage, glow and a bright rim, on top of the ordinary lit material.
function stuff(team, skinned) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0.12 }), u = { uTeam: { value: new THREE.Color(team) }, uFlash: { value: 0 } }; m.userData.u = u;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 fx; varying vec2 vFx; varying vec3 vRest;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFx = fx; vRest = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uTeam; uniform float uFlash; varying vec2 vFx; varying vec3 vRest;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, uTeam, vFx.x); if (vFx.x > .3 && vFx.x < .7) { float q = sin(vRest.x * 26. + sin(vRest.y * 21.) * 1.7) * sin(vRest.y * 23. + vRest.z * 27.); diffuseColor.rgb *= q > .22 ? .58 : q < -.35 ? 1.3 : 1.; }')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\nfloat rim = pow(1. - clamp(dot(normal, normalize(vViewPosition)), 0., 1.), 3.); totalEmissiveRadiance += diffuseColor.rgb * (vFx.y + .06) + uTeam * rim * .2 + vec3(uFlash);');
  };
  m.customProgramCacheKey = () => 'solbr-' + !!skinned; return m;
}

/* ---------- guns ---------- */
// The right hand holds each one at 0, 0, 0. left is how far along the other hand goes, tip is the muzzle.
const TUBE = (r, l, x, y, z = 0) => new THREE.CylinderGeometry(r, r, l, 8).rotateZ(Math.PI / 2).translate(x, y, z);
const gunShapes = [
  { left: 0.25, tip: 0.56, make: (p) => { p(block(0.36, 0.11, 0.075, 0.02).translate(0.1, 0.07, 0), KIT); p(TUBE(0.026, 0.26, 0.4, 0.08), STEEL); p(block(0.055, 0.13, 0.055, 0.015).translate(0, -0.03, 0), BOOT); p(block(0.2, 0.05, 0.055, 0.015).translate(-0.17, 0.05, 0), BOOT); p(block(0.24, 0.028, 0.085, 0.01).translate(0.12, 0.075, 0), '#ffffff', TEAM, 0.9); p(TUBE(0.036, 0.05, 0.53, 0.08), '#ffffff', TEAM, 0.7); } },
  { left: 0.27, tip: 0.55, make: (p) => { p(block(0.4, 0.13, 0.085, 0.025).translate(0.08, 0.07, 0), STEEL); p(block(0.07, 0.25, 0.06, 0.015).rotateZ(0.16).translate(0.15, -0.09, 0), KIT); p(TUBE(0.045, 0.24, 0.39, 0.08), KIT); p(block(0.055, 0.13, 0.055, 0.015).translate(0, -0.03, 0), BOOT); p(block(0.18, 0.1, 0.045, 0.02).translate(-0.19, 0.04, 0), BOOT); for (const x of [0.3, 0.36, 0.42]) p(TUBE(0.05, 0.022, x, 0.08), '#ffffff', TEAM, 0.9); p(block(0.1, 0.05, 0.04, 0.012).translate(0.03, 0.16, 0), '#ffffff', TEAM, 0.5); } },
  { left: 0.29, tip: 0.66, make: (p) => { p(block(0.36, 0.15, 0.11, 0.03).translate(0.07, 0.06, 0), KIT); for (const z of [-0.036, 0.036]) p(TUBE(0.04, 0.4, 0.44, 0.09, z), STEEL); p(block(0.19, 0.09, 0.13, 0.03).translate(0.31, 0.03, 0), '#ffffff', TEAM, 0.35); p(block(0.055, 0.13, 0.06, 0.015).translate(0, -0.04, 0), BOOT); p(block(0.24, 0.12, 0.065, 0.03).rotateZ(0.12).translate(-0.2, 0.02, 0), '#6b3f34'); for (const z of [-0.036, 0.036]) p(TUBE(0.046, 0.03, 0.64, 0.09, z), '#ffffff', TEAM, 0.9); } },
  { left: 0.29, tip: 1.0, make: (p) => { p(block(0.42, 0.14, 0.085, 0.025).translate(0.06, 0.06, 0), STEEL); for (const y of [0.045, 0.125]) p(block(0.68, 0.035, 0.05, 0.01).translate(0.62, y, 0), KIT); p(TUBE(0.02, 0.66, 0.62, 0.085), '#ffffff', TEAM, 1.3); p(TUBE(0.035, 0.24, 0.04, 0.19), KIT); p(TUBE(0.037, 0.02, 0.165, 0.19), '#ffffff', TEAM, 1.2); p(block(0.055, 0.13, 0.055, 0.015).translate(0, -0.04, 0), BOOT); p(block(0.24, 0.13, 0.06, 0.03).translate(-0.23, 0.02, 0), KIT); } },
];
let gunGeo = null, gunStuff = null;
export const muzzle = (k) => 0.36 + gunShapes[k].tip;
export function makeGun(k, colors) {
  if (!gunGeo) gunGeo = gunShapes.map((g) => { const l = []; g.make((geo, c, tint = PLAIN, glow = 0) => l.push(dress(geo, c, tint, glow, () => [0]))); const m = mergeGeometries(l); m.deleteAttribute('skinIndex'); m.deleteAttribute('skinWeight'); return m; }); if (!gunStuff) gunStuff = colors.map((c) => stuff(c, false));
  const m = new THREE.Mesh(gunGeo[k], gunStuff[k]); m.castShadow = true; return m;
}

/* ---------- moving ---------- */
const DOWN = new THREE.Vector3(0, -1, 0), a3 = new THREE.Vector3(), b3 = new THREE.Vector3(), e3 = new THREE.Vector3(), p3 = new THREE.Vector3(), qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), UPV = new THREE.Vector3(0, 1, 0);
// Bends two bones so that the end of the second reaches a point, with the middle joint pointing towards pole.
function reach(b1, b2, from, to, pole, l1, l2) {
  a3.subVectors(to, from); let d = a3.length(); const far = (l1 + l2) * 0.998; if (d > far) { a3.multiplyScalar(far / d); d = far; } if (d < 0.12) { a3.set(0, -0.12, 0); d = 0.12; } b3.copy(a3).divideScalar(d);
  const x = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); p3.copy(pole).addScaledVector(b3, -pole.dot(b3)).normalize(); e3.copy(b3).multiplyScalar(x).addScaledVector(p3, h);
  qa.setFromUnitVectors(DOWN, p3.copy(e3).normalize()); b1.quaternion.copy(qa); p3.copy(a3).sub(e3).normalize(); qb.setFromUnitVectors(DOWN, p3.applyQuaternion(qa.invert())); b2.quaternion.copy(qb);
}
const v3 = (x, y, z) => new THREE.Vector3(x, y, z), angle = (a) => Math.atan2(Math.sin(a), Math.cos(a)), mix = (a, b, k) => a + (b - a) * k, KNEE = v3(1, 0, 0), geos = {};
const shoulderAt = [v3(0, Y.shoulder - Y.chest, -SHOULDER), v3(0, Y.shoulder - Y.chest, SHOULDER)], hipAt = [v3(0, -0.02, -HIPW), v3(0, -0.02, HIPW)], elbow = [v3(0.1, -1, -0.75), v3(-0.35, -1, 0.7)], TWIST = -0.62;

export function makeSoldier(team, bot, gunColors) {
  const geo = geos[bot] || (geos[bot] = build(bot)), mat = stuff(team, true), mesh = new THREE.SkinnedMesh(geo, mat), b = Array.from({ length: 13 }, () => new THREE.Bone()), put = (i, parent, x, y, z) => { b[i].position.set(x, y, z); if (parent >= 0) b[parent].add(b[i]); };
  put(HIPS, -1, 0, Y.hip, 0); put(CHEST, HIPS, 0, Y.chest - Y.hip, 0); put(HEAD, CHEST, 0, Y.neck - Y.chest, 0);
  for (const s of [0, 1]) { put(UP[s], CHEST, ...shoulderAt[s].toArray()); put(FORE[s], UP[s], 0, -ARM[0], 0); put(THIGH[s], HIPS, ...hipAt[s].toArray()); put(SHIN[s], THIGH[s], 0, -LEG[0], 0); put(FOOT[s], SHIN[s], 0, -LEG[1], 0); }
  const root = new THREE.Group(); mesh.add(b[HIPS]); root.add(mesh); mesh.updateMatrixWorld(true); mesh.bind(new THREE.Skeleton(b)); mesh.castShadow = true; mesh.receiveShadow = false; mesh.frustumCulled = false;
  const guns = gunShapes.map((_, k) => { const g = makeGun(k, gunColors); g.visible = !k; b[CHEST].add(g); return g; }), t = v3(0, 0, 0), f = v3(0, 0, 0);
  const s = { px: 0, pz: 0, vx: 0, vz: 0, step: Math.random() * 6, yaw: 0, run: 0, kick: 0, flash: 0, dash: 0, jolt: 0, cheer: 0, fall: -1, fx: 1, fz: 0, breath: Math.random() * 6, fresh: true };
  return {
    root, get falling() { return s.fall >= 0; }, get down() { return s.fall > 3; },
    fire(k) { s.kick = k === 1 ? 0.6 : 1; }, hit() { s.flash = 1; s.jolt = 1; }, die(dx, dz) { const l = Math.hypot(dx, dz) || 1; s.fall = 0; s.fx = dx / l; s.fz = dz / l; }, reset() { s.fall = -1; s.fresh = true; s.cheer = 0; root.quaternion.identity(); root.position.set(0, 0, 0); mesh.position.y = 0; },
    dispose() { mat.dispose(); mesh.skeleton.dispose(); },
    // p: { x, z, a, gun, dashing, cheer } in the world. The root is turned here; the caller places it.
    update(p, dt) {
      if (s.fresh) { s.px = p.x; s.pz = p.z; s.vx = s.vz = 0; s.fresh = false; } const k = 1 - Math.exp(-dt * 13), up = Math.min(10, 1 / Math.max(dt, 0.004)) > 0;
      if (up && dt > 0) { s.vx = mix(s.vx, Math.max(-12, Math.min(12, (p.x - s.px) / dt)), k); s.vz = mix(s.vz, Math.max(-12, Math.min(12, (p.z - s.pz) / dt)), k); } s.px = p.x; s.pz = p.z;
      const speed = Math.hypot(s.vx, s.vz), run = Math.min(1, speed / 6.4); s.run = run; s.breath += dt; s.kick = Math.max(0, s.kick - dt * 8); s.jolt = Math.max(0, s.jolt - dt * 6); s.flash = Math.max(0, s.flash - dt * 11); s.dash = mix(s.dash, p.dashing ? 1 : 0, 1 - Math.exp(-dt * (p.dashing ? 30 : 9))); s.cheer = mix(s.cheer, p.cheer ? 1 : 0, 1 - Math.exp(-dt * 6)); mat.userData.u.uFlash.value = s.flash * 0.8;
      // Hips turn towards the way they are going, or directly away from it when backing off, and the chest turns back to the aim.
      let way = run > 0.08 ? angle(Math.atan2(s.vz, s.vx) - p.a) : 0, back = 1; if (Math.abs(way) > 1.75) { way = angle(way + Math.PI); back = -1; } const want = Math.max(-0.95, Math.min(0.95, way)) * Math.min(1, run * 1.6); s.yaw = mix(s.yaw, want, 1 - Math.exp(-dt * 11)); const side = way - s.yaw, alive = s.fall < 0;
      s.step += dt * (6 + 8.6 * run) * back * (run > 0.05 ? 1 : 0); const st = s.step, breathe = Math.sin(s.breath * 2.1) * (1 - run), limp = alive ? 0 : Math.min(1, s.fall * 3.2), lean = (0.05 + 0.2 * run * back) * (1 - limp) + s.dash * 0.62;
      const bob = Math.abs(Math.cos(st)) * 0.055 * run, crouch = 0.055 + 0.03 * run + s.dash * 0.2 + limp * 0.16; b[HIPS].position.y = Y.hip - crouch + bob; b[HIPS].rotation.set(0, -s.yaw, -lean * 0.45, 'YZX');
      const turn = s.yaw + TWIST * (1 - limp * 0.6) + Math.sin(st) * 0.06 * run; b[CHEST].rotation.set(Math.sin(st) * 0.03 * run, turn, -lean * 0.4 + s.jolt * 0.22 + breathe * 0.012 + s.kick * 0.05 + limp * 0.3 + s.cheer * 0.1, 'YZX'); b[HEAD].rotation.set(0.1 * (1 - limp), -(turn - s.yaw) * 0.9, lean * 0.55 - s.jolt * 0.2 + limp * 0.35 + s.cheer * 0.2, 'YZX');
      // Feet: half of each step on the floor going back, half in the air coming forward.
      for (const i of [0, 1]) {
        const q = st + i * Math.PI, reachX = 0.36 * run, sx = Math.cos(q) * reachX, lift = Math.max(0, -Math.sin(q)) * 0.27 * run, stand = (1 - run) * (i ? -0.09 : 0.11);
        t.set(Math.cos(side) * sx + stand - s.dash * (i ? 0.45 : 0.1), 0.08 - b[HIPS].position.y + lift + s.dash * (i ? 0.22 : 0.05), Math.sin(side) * sx + (i ? 1 : -1) * (HIPW + 0.035 * (1 - run))); if (limp) { t.x = mix(t.x, i ? 0.1 : -0.22, limp); t.y = mix(t.y, i ? -0.72 : -0.55, limp); }
        reach(b[THIGH[i]], b[SHIN[i]], hipAt[i], t, KNEE, LEG[0], LEG[1]); qa.copy(b[THIGH[i]].quaternion).multiply(b[SHIN[i]].quaternion).invert(); b[FOOT[i]].quaternion.copy(qa).multiply(qb.setFromAxisAngle(p3.set(0, 0, 1), (-lift * 2.6 + Math.max(0, Math.cos(q)) * 0.3 * run) * (1 - limp) - limp * 0.6));
      }
      // The gun, held along the aim whatever the chest does, and thrown up in the air by a winner.
      const back2 = b[CHEST].rotation.y - s.yaw, c = Math.cos(back2), n = Math.sin(back2), g = guns[p.gun] || guns[0], L = gunShapes[p.gun] ? gunShapes[p.gun].left : 0.25; guns.forEach((x) => { x.visible = x === g; });
      const gx = 0.27 - s.kick * 0.1 - limp * 0.02, gy = 0.2 + breathe * 0.008 - limp * 0.22 + s.cheer * (0.5 + Math.sin(s.breath * 9) * 0.05), gz = 0.13 + s.cheer * 0.12, tilt = lean * 0.85 - s.jolt * 0.22 + s.kick * 0.07 - limp * 0.7 + s.cheer * 1.15; g.position.set(gx * c - gz * n, gy, gx * n + gz * c); g.rotation.set(0, -back2, tilt, 'YZX');
      f.copy(g.position); f.y -= 0.03; reach(b[UP[1]], b[FORE[1]], shoulderAt[1], f, elbow[1], ARM[0], ARM[1]); f.set(L, 0.0, -0.01).applyEuler(g.rotation).add(g.position);
      if (limp || s.cheer > 0.02) { t.set(0.1, 0.05, -0.62); if (limp) f.lerp(t, limp); t.set(0.12, 0.92 + Math.sin(s.breath * 9) * 0.05, -0.34); if (alive) f.lerp(t, s.cheer); } reach(b[UP[0]], b[FORE[0]], shoulderAt[0], f, elbow[0], ARM[0], ARM[1]);
      root.quaternion.setFromAxisAngle(UPV, -p.a);
      if (!alive) { s.fall += dt; const u = Math.min(1, s.fall / 0.62), y = u < 1 ? u * u : 1 - Math.sin(Math.min(1, (s.fall - 0.62) / 0.22) * Math.PI) * 0.05; qb.setFromAxisAngle(p3.set(s.fz, 0, -s.fx), y * 1.5); root.quaternion.premultiply(qb); const slide = (1 - (1 - u) * (1 - u)) * 0.55; root.position.set(s.fx * slide, 0.2 * u - Math.max(0, s.fall - 2.3) * 0.7, s.fz * slide); }
    },
  };
}

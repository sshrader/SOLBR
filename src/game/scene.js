// The camera, the light, the people, shots, sparks and supply drops. The island itself is in world.js and the soldiers in soldier.js.
// All of it is made in code, so there is nothing to download but the script.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GUNS, MED, ARMOR, cast } from '../../shared/sim.js';
import { makeWorld } from './world.js';
import { makeSoldier, makeGun, muzzle, GUN_HEIGHT } from './soldier.js';

export const COLORS = ['#ff7eb6', '#ffc94d', '#58e6c4', '#7fb2ff', '#ff8f5c', '#c792ff', '#e8f06a', '#f3f0ff'], BOT = '#b9c2e8';
export const colorOf = (i, bot) => (bot ? BOT : COLORS[i % COLORS.length]);
const SHOT = ['#ffd27a', '#7ff0ff', '#ff9ac8', '#c8a6ff'], WORDS = ['GM', 'HODL', 'WAGMI', 'NO REFUNDS', 'DYOR', 'WEN'];
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), C = new THREE.Color();
const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };

export function makeScene(canvas, touch) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'high-performance' }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, 0.5, 700);
  gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.0; gl.shadowMap.enabled = !touch; gl.shadowMap.type = THREE.PCFShadowMap;
  let ratio = Math.min(window.devicePixelRatio || 1, touch ? 1.6 : 1.75), composer = null, bloom = null, W = 1, H = 1;
  const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 d; void main(){ vec3 n = normalize(d); float y = max(n.y, 0.); float s = pow(max(dot(n, normalize(vec3(-27., 14., 20.))), 0.), 6.); vec3 c = mix(vec3(.60, .63, .52), vec3(.27, .47, .68), smoothstep(0., .22, y)); c = mix(c, vec3(.10, .24, .48), smoothstep(.15, .8, y)); gl_FragColor = vec4(c + vec3(.35, .22, .08) * s * (1. - y), 1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' })); sky.renderOrder = -10; sky.frustumCulled = false; scene.add(sky);
  scene.fog = new THREE.Fog('#c9cdbb', 70, 420);
  // Late afternoon: a low warm sun and a blue sky filling the shadows.
  scene.add(new THREE.HemisphereLight('#c3dbf2', '#76704a', 1.45)); const sun = new THREE.DirectionalLight('#ffe2b4', 3.1); sun.castShadow = !touch; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -30, right: 30, top: 30, bottom: -30, near: 5, far: 110 }); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.05; scene.add(sun, sun.target);
  if (!touch) { composer = new EffectComposer(gl); composer.addPass(new RenderPass(scene, cam)); bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.22, 0.5, 0.95); composer.addPass(bloom); composer.addPass(new OutputPass()); }

  /* ---------- shared bits ---------- */
  const box = new THREE.BoxGeometry(1, 1, 1), glowMap = paint(128, 128, (g, w) => { const l = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); l.addColorStop(0, 'rgba(255,255,255,1)'); l.addColorStop(0.35, 'rgba(255,255,255,.32)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect(0, 0, w, w); });
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glow = (color, size, k = 0.5) => { const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: glowMap, color, transparent: true, opacity: k, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.scale.set(size, 1, size); return m; };
  const lit = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }), solid = (c, o) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, metalness: 0.15, ...o });
  // A painted hoarding, a bit weathered.
  const board = (text, small) => { const t = paint(1024, 544, (g, w, h) => { g.fillStyle = small ? '#e9dfc4' : '#2f4a3a'; g.fillRect(0, 0, w, h); g.strokeStyle = small ? '#2f4a3a' : '#e9dfc4'; g.lineWidth = 14; g.strokeRect(24, 24, w - 48, h - 48); let s = 250; g.font = '400 ' + s + 'px Stencil, sans-serif'; const m = g.measureText(text).width; if (m > w * 0.82) { s *= (w * 0.82) / m; g.font = '400 ' + s + 'px Stencil, sans-serif'; } g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = small ? '#b5482c' : '#ffc533'; g.fillText(text, w / 2, h * (small ? 0.52 : 0.44)); if (!small) { g.font = '600 62px Familjen, sans-serif'; g.fillStyle = '#e9dfc4'; g.fillText('to the last one standing', w / 2, h * 0.76); } for (let i = 0; i < 900; i++) { g.fillStyle = 'rgba(40,30,14,' + Math.random() * 0.12 + ')'; g.fillRect(Math.random() * w, Math.random() * h, Math.random() * 9, Math.random() * 5); } }); return new THREE.MeshStandardMaterial({ map: t, roughness: 0.85 }); };
  let map = null, pot = 'JUST FOR FUN', ticker = 'SOLBR', drawnPot = ''; const drawBoards = () => { drawnPot = pot + ticker; for (const [m, i] of world.boards) { const k = i >> 1, old = m.material; m.material = k % 3 === 0 ? board(pot) : board(k % 3 === 1 ? '$' + ticker : WORDS[k % WORDS.length], true); if (old) { old.map && old.map.dispose(); old.dispose(); } } };
  const world = makeWorld(scene, { touch, onText: () => drawBoards() }), h = world.h;
  const zoneU = { t: { value: 0 } }, zoneWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 11, 128, 1, true), new THREE.ShaderMaterial({ uniforms: zoneU, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float t; varying vec2 u; void main(){ float a = pow(1. - u.y, 1.6) * .5 * (.75 + .25 * sin(u.x * 700. + t * 3.)); gl_FragColor = vec4(1., .12, .16, a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}' }));
  zoneWall.position.y = 4.4; scene.add(zoneWall);

  /* ---------- people ---------- */
  const DARK = solid('#1d1547'), ring = new THREE.RingGeometry(0.62, 0.74, 32).rotateX(-Math.PI / 2), SIZE = 1.08;
  const label = (text, color) => { const t = paint(320, 56, (g, w, h) => { g.font = '600 34px Familjen, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = 'rgba(16,9,48,.9)'; g.lineJoin = 'round'; g.strokeText(text, w / 2, h / 2); g.fillStyle = color; g.fillText(text, w / 2, h / 2); }); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, fog: false })); s.scale.set(3.1, 0.54, 1); s.renderOrder = 6; return s; };
  const bar = (c) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: c, depthTest: false, fog: false })); s.center.set(0, 0.5); s.renderOrder = 5; return s; };
  const canopy = new THREE.SphereGeometry(1.9, 16, 6, 0, 6.3, 0, 1.15).scale(1, 0.75, 1), cords = new THREE.CylinderGeometry(1.7, 0.12, 2.6, 8, 1, true);
  function makeChute(c) { const g = new THREE.Group(), top = new THREE.Mesh(canopy, solid(c, { side: THREE.DoubleSide })), l = new THREE.Mesh(cords, new THREE.MeshBasicMaterial({ color: '#efe9d6', wireframe: true, transparent: true, opacity: 0.5 })); top.position.y = 3.95; top.castShadow = !touch; l.position.y = 3.25; top.userData.own = l.userData.own = true; g.add(top, l); return g; }
  let folk = [], mine = -1;
  function people(list, seat) {
    mine = seat;
    folk.forEach((f) => { scene.remove(f.g); f.man.dispose(); f.g.traverse((o) => { if (o.isSprite || o.userData.own) { o.material.map && o.material.map !== glowMap && o.material.map.dispose(); o.material.dispose(); } }); });
    folk = list.map((p, i) => {
      const g = new THREE.Group(), man = makeSoldier(colorOf(i, p.bot), !!p.bot, SHOT), under = (m) => { m.userData.own = true; g.add(m); return m; }; man.root.scale.setScalar(SIZE); g.add(man.root);
      const blob = under(new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: glowMap, color: '#05021c', transparent: true, opacity: touch ? 0.6 : 0.3, depthWrite: false }))); blob.scale.set(1.9, 1, 1.9); blob.position.y = 0.08; if (i === seat) under(new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false }))).position.y = 0.1;
      const tag = i === seat ? null : label(p.name, p.bot ? '#c3c9e6' : '#ffffff'), back = bar('#130a38'), hp = bar(i === seat ? '#7dff9b' : '#ff5c7a'), sh = bar('#59d9ff'); if (tag) { tag.position.y = 3.05; g.add(tag); } g.add(back, hp, sh);
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowMap, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, transparent: true })); flash.visible = false; g.add(flash); const chute = makeChute(colorOf(i, p.bot)); chute.visible = false; g.add(chute);
      g.visible = false; scene.add(g); return { g, man, tag, back, hp, sh, flash, chute, lit: 0, last: null };
    });
  }
  // p is null for somebody who is out or out of sight. Somebody who has just gone down finishes falling first.
  function pose(i, p, dt) {
    const f = folk[i]; if (!f) return; const falling = f.man.falling; if (falling) p = f.man.down ? null : f.last; if (!p) { if (f.g.visible && !falling) f.man.reset(); f.g.visible = false; return; }
    f.last = p; f.g.visible = true; f.g.position.set(p.x, h(p.x, p.z) + (p.lift || 0), p.z); f.chute.visible = p.lift > 0.25; if (f.chute.visible) f.chute.scale.setScalar(Math.min(1, p.lift / 2.5)); f.man.update(p, dt); if (p.dashing && !falling) spark(p.x, 0.8, p.z, colorOf(i, false), 1, 0.6);
    f.lit = Math.max(0, f.lit - dt); f.flash.visible = f.lit > 0; if (f.flash.visible) { const m = muzzle(p.gun) * SIZE + 0.1, w = 0.9 + Math.random() * 0.7; f.flash.position.set(Math.cos(p.a) * m, GUN_HEIGHT, Math.sin(p.a) * m); f.flash.scale.set(w, w, 1); f.flash.material.color.set(SHOT[p.gun]); }
    const w = 1.5, k = p.hp / 100, show = !falling && !p.cheer && !p.lift && !(i !== mine && Math.hypot(p.x - fx, p.z - fz) > 6 && world.hidden(p.x, p.z)); f.back.visible = f.hp.visible = show; const out = i !== mine && !p.lift && Math.hypot(p.x - fx, p.z - fz) > 6 && world.hidden(p.x, p.z); if (f.tag) f.tag.visible = !falling && !out; f.back.scale.set(w + 0.1, 0.24, 1); f.back.position.set(-w / 2 - 0.05, 2.62, 0); f.hp.scale.set(Math.max(0.001, w * k), 0.14, 1); f.hp.position.set(-w / 2, 2.62, 0); f.sh.visible = show && p.shield > 0; f.sh.scale.set(Math.max(0.001, (w * p.shield) / 50), 0.07, 1); f.sh.position.set(-w / 2, 2.78, 0);
  }
  function die(i, dx, dz) { const f = folk[i]; if (f && f.last && f.g.visible) f.man.die(dx, dz); }

  /* ---------- things lying about ---------- */
  const items = new Map(), itemLit = { [MED]: lit('#7dff9b', 1.1), [ARMOR]: lit('#59d9ff', 1.1) }, gem = new THREE.OctahedronGeometry(0.42), pad = new THREE.CylinderGeometry(0.62, 0.7, 0.1, 6);
  function addItem([id, kind, x, z]) {
    const g = new THREE.Group(), spin = new THREE.Group(), c = GUNS[kind] ? SHOT[kind] : kind === MED ? '#7dff9b' : '#59d9ff'; if (GUNS[kind]) { const q = makeGun(kind, SHOT); q.scale.setScalar(1.7); q.position.x = -(muzzle(kind) - 0.55) * 0.85; spin.add(q); } else if (kind === MED) { for (const [a, b] of [[0.72, 0.24], [0.24, 0.72]]) { const m = new THREE.Mesh(box, itemLit[MED]); m.scale.set(a, b, 0.24); spin.add(m); } } else spin.add(new THREE.Mesh(gem, itemLit[ARMOR]));
    const p = new THREE.Mesh(pad, DARK); p.position.y = 0.05; const l = glow(c, 3, 0.55); l.position.y = 0.11; spin.position.y = 0.95; g.add(spin, p, l); g.position.set(x, h(x, z), z); g.userData = { spin, l, kind, x, z }; scene.add(g); items.set(id, g);
  }
  function dropItem(id) { const g = items.get(id); if (!g) return; const { x, z, kind } = g.userData; for (let i = 0; i < 8; i++) spark(x, 1, z, GUNS[kind] ? SHOT[kind] : kind === MED ? '#7dff9b' : '#59d9ff', 1, 3); g.userData.l.material.dispose(); scene.remove(g); items.delete(id); }

  /* ---------- shots and sparks ---------- */
  const NB = 260, NS = 420, shotMesh = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: '#fff', fog: false }), NB), sparkMesh = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: '#fff', fog: false }), NS); shotMesh.frustumCulled = sparkMesh.frustumCulled = false; for (const m of [shotMesh, sparkMesh]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, C.set('#fff')); m.count = 0; scene.add(m); }
  let shots = [], sparks = [];
  function spark(x, up, z, color, n = 1, v = 5) { const gy = h(x, z), y = gy + up; for (let i = 0; i < n && sparks.length < NS; i++) { const a = Math.random() * 6.283; sparks.push({ x, y: y, z, g: gy + 0.08, vx: Math.cos(a) * v * Math.random(), vy: Math.random() * v * 0.9, vz: Math.sin(a) * v * Math.random(), t: 0.25 + Math.random() * 0.35, c: color, s: 0.09 + Math.random() * 0.1 }); } }
  const color = SHOT.map((c) => new THREE.Color(c).multiplyScalar(1.15));
  function shoot(e, local) { const dx = Math.cos(e.a), dz = Math.sin(e.a), f = folk[e.p]; if (f) { f.man.fire(e.gun); f.lit = 0.05; }
    // Shots count from the middle of whoever fires, but look right coming out of the gun, unless that is already through a wall.
    const m = muzzle(e.gun) * SIZE, t = map ? cast(map, e.x, e.z, dx * m, dz * m) : 1; if (t < 1) { spark(e.x + dx * m * t, GUN_HEIGHT, e.z + dz * m * t, SHOT[e.gun], 4, 5); return; } if (shots.length < NB) shots.push({ id: e.id, o: e.p, x: e.x + dx * m, z: e.z + dz * m, dx, dz, left: GUNS[e.gun].range - m, gun: e.gun, local, age: 0 }); }
  function hit(e, meHit) { let i = shots.findIndex((s) => s.id === e.id); if (i < 0) { let best = 9; shots.forEach((s, k) => { const d = Math.hypot(s.x - e.x, s.z - e.z); if (s.local && s.o === e.by && d < best) { best = d; i = k; } }); } if (i >= 0) shots.splice(i, 1); spark(e.x, GUN_HEIGHT, e.z, '#ffffff', 5, 6); const f = folk[e.p]; if (f) f.man.hit(); if (meHit) shake = Math.min(1, shake + 0.35); }
  const burst = (x, z, c) => { spark(x, 1.2, z, c, 16, 8); spark(x, 1.2, z, '#ffffff', 8, 6); };

  /* ---------- supply drops ---------- */
  let drops = []; const smoke = paint(64, 64, (g, w) => { const l = g.createRadialGradient(32, 32, 2, 32, 32, 32); l.addColorStop(0, 'rgba(255,255,255,.85)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect(0, 0, w, w); });
  function drop(x, z, secs) { const g = new THREE.Group(), b = new THREE.Mesh(box, solid('#c8762c')), s = new THREE.Mesh(box, solid('#e9dfc4')), c = makeChute('#e9dfc4'); b.scale.set(1.5, 1.2, 1.5); b.position.y = 0.6; s.scale.set(1.54, 0.2, 1.54); s.position.y = 0.6; b.castShadow = !touch; c.scale.setScalar(1.7); c.position.y = -1.2; g.add(b, s, c); const puffs = Array.from({ length: 14 }, (_, i) => { const p = new THREE.Sprite(new THREE.SpriteMaterial({ map: smoke, color: '#ff8a3c', transparent: true, depthWrite: false })); p.visible = false; p.userData.t = i / 14; scene.add(p); return p; }); g.position.set(x, 60, z); scene.add(g); drops.push({ g, c, puffs, x, z, t: -secs, own: [b, s] }); }
  const clearDrop = (d) => { scene.remove(d.g); d.g.traverse((o) => { if (o.isMesh) o.material.dispose(); }); d.puffs.forEach((p) => { scene.remove(p); p.material.dispose(); }); };
  function moveDrops(dt) { drops = drops.filter((d) => { d.t += dt; const y = h(d.x, d.z); d.g.position.y = y + Math.max(0, -d.t * 6.5); d.g.visible = d.t < 0.4; d.puffs.forEach((p) => { p.userData.t = (p.userData.t + dt / 3.4) % 1; const k = p.userData.t, a = p.id * 2.4; p.visible = d.t < 26; p.position.set(d.x + Math.cos(a) * k * 0.9 + k * 1.6, y + 0.4 + k * 7, d.z + Math.sin(a) * k * 0.9); p.scale.setScalar(0.7 + k * 3); p.material.opacity = (1 - k) * 0.55 * Math.min(1, (26 - d.t) / 4); }); if (d.t > 26) { clearDrop(d); return false; } return true; }); }

  /* ---------- the camera ---------- */
  let shake = 0, fx = 0, fz = 0, angle = 0.6, near = 0, gy = 0, time = 0, slowFor = 0, frames = 0; const ray = new THREE.Raycaster(), ground = new THREE.Plane(UP, -GUN_HEIGHT);
  function size() { W = canvas.clientWidth; H = canvas.clientHeight; if (!W || !H) return; gl.setPixelRatio(ratio); gl.setSize(W, H, false); if (composer) { composer.setPixelRatio(ratio); composer.setSize(W, H); } cam.aspect = W / H; cam.updateProjectionMatrix(); }
  new ResizeObserver(size).observe(canvas); size();
  // focus: { x, z } to follow, or null to circle the roof. side: how far to the right the middle of the picture should sit.
  function draw(dt, focus, side = 0, eye = null) {
    time += dt; zoneU.t.value = time; moveDrops(dt); near += ((focus ? 1 : 0) - near) * Math.min(1, dt * 3.5);
    if (focus) { if (near < 0.05 || Math.hypot(focus.x - fx, focus.z - fz) > 30) { fx = focus.x; fz = focus.z; } const k = 1 - Math.exp(-dt * 11); fx += (focus.x - fx) * k; fz += (focus.z - fz) * k; } else { angle += dt * 0.03; fx *= 0.97; fz *= 0.97; }
    const wide = Math.max(1, Math.min(1.5, 1.15 / cam.aspect)), r = map ? map.half : 80, k = near * near * (3 - 2 * near), sw = Math.sin(angle) * 0.7, ox = sw * r * 0.9, oy = r * 0.3, oz = Math.cos(sw) * r * 0.9;
    const lift = (eye && eye.lift) || 0; gy = lift ? h(fx, fz) + lift : gy + (h(fx, fz) - gy) * Math.min(1, dt * 6); world.update(time, { x: fx, z: fz }, near > 0.6 ? eye || focus : null); shake = Math.max(0, shake - dt * 2.6); const s = shake * shake * 0.5; cam.position.set(fx + ox * (1 - k) + (Math.random() - 0.5) * s, gy + oy * (1 - k) + 21.5 * wide * k, fz + oz * (1 - k) + 14 * wide * k + (Math.random() - 0.5) * s); sky.position.copy(cam.position); cam.lookAt(fx, gy + k * 0.5, fz - (1 - k) * r * 0.12); cam.setViewOffset(W, H, -side * W, 0, W, H);
    const snap = 60 / 2048, sx = Math.round(fx / snap) * snap, sz = Math.round(fz / snap) * snap; sun.position.set(sx - 27, gy + 40, sz + 20); sun.target.position.set(sx, gy, sz);
    for (const g of items.values()) { g.userData.spin.rotation.y = time * 1.8; g.userData.spin.position.y = 0.98 + Math.sin(time * 2.4 + g.userData.x) * 0.12; }
    shots = shots.filter((b) => { const v = GUNS[b.gun].speed, len = Math.min(b.left, v * dt), t = map ? cast(map, b.x, b.z, b.dx * len, b.dz * len) : 1; b.x += b.dx * len * t; b.z += b.dz * len * t; b.left -= len; b.age += dt; if (t < 1) spark(b.x, GUN_HEIGHT, b.z, SHOT[b.gun], 4, 5); return t === 1 && b.left > 0.01; });
    shots.forEach((b, i) => { const l = Math.min(b.gun === 3 ? 4.5 : 1.3, 0.3 + b.age * GUNS[b.gun].speed), w = b.gun === 3 ? 0.17 : 0.12; shotMesh.setMatrixAt(i, M.compose(V.set(b.x - (b.dx * l) / 2, h(b.x, b.z) + GUN_HEIGHT, b.z - (b.dz * l) / 2), Q.setFromAxisAngle(UP, -Math.atan2(b.dz, b.dx)), new THREE.Vector3(l, w, w))); shotMesh.setColorAt(i, color[b.gun]); });
    shotMesh.count = shots.length; shotMesh.instanceMatrix.needsUpdate = true; shotMesh.instanceColor.needsUpdate = true;
    sparks = sparks.filter((p) => { p.t -= dt; p.vy -= 16 * dt; p.x += p.vx * dt; p.y = Math.max(p.g, p.y + p.vy * dt); p.z += p.vz * dt; return p.t > 0; }); sparks.forEach((p, i) => { const q = p.s * Math.min(1, p.t * 5); sparkMesh.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.identity(), new THREE.Vector3(q, q, q))); sparkMesh.setColorAt(i, C.set(p.c).multiplyScalar(1.3)); });
    sparkMesh.count = sparks.length; sparkMesh.instanceMatrix.needsUpdate = true; sparkMesh.instanceColor.needsUpdate = true;
    if (composer) composer.render(); else gl.render(scene, cam);
    // A machine that cannot keep up gets a plainer picture: first no glow, then fewer pixels.
    frames++; slowFor = dt > 0.026 ? slowFor + 1 : Math.max(0, slowFor - 1.5); if (frames > 90 && slowFor > 45) { slowFor = 0; if (composer) { composer = null; gl.shadowMap.enabled = false; sun.castShadow = false; } else if (ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.75); size(); } }
  }
  function zone(z) { world.zone(z); zoneWall.position.x = z.x; zoneWall.position.z = z.z; const r = Math.max(z.r, 0.01); zoneWall.scale.set(r, 1, r); zoneWall.visible = r < 900; }
  return {
    load(m, list, folks, seat) { for (const id of [...items.keys()]) { scene.remove(items.get(id)); items.delete(id); } shots = []; sparks = []; drops.forEach(clearDrop); drops = []; map = m; world.load(m); list.forEach(addItem); people(folks, seat); },
    addItem, dropItem, pose, die, shoot, hit, burst, zone, draw, size,
    pot(text, sym) { pot = text; ticker = sym || ticker; if (pot + ticker !== drawnPot) drawBoards(); }, redraw: drawBoards, drop, picture: () => [world.picture, world.ext],
    aim(px, py) { ground.constant = -GUN_HEIGHT - gy; ray.setFromCamera(V.set((px / W) * 2 - 1, 1 - (py / H) * 2, 0), cam); const o = new THREE.Vector3(); return ray.ray.intersectPlane(ground, o) ? [o.x, o.z] : null; },
    onScreen(x, y, z) { V.set(x, y + h(x, z), z).project(cam); return [((V.x + 1) / 2) * W, ((1 - V.y) / 2) * H]; }, get info() { return { calls: gl.info.render.calls, tris: gl.info.render.triangles, plain: !composer, ratio }; },
  };
}

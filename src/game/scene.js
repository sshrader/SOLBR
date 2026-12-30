// Everything you see: the rooftop, the city round it, the people, shots and sparks. All of it is made here from simple shapes and
// pictures drawn in code, so there is nothing to download but the script.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { GUNS, MED, ARMOR, cast } from '../../shared/sim.js';

const PINK = '#ff4fa3', CYAN = '#3fe3ff', AMBER = '#ffb638', ROOF = '#2a2160';
export const COLORS = ['#ff7eb6', '#ffc94d', '#58e6c4', '#7fb2ff', '#ff8f5c', '#c792ff', '#e8f06a', '#f3f0ff'], BOT = '#b9c2e8';
export const colorOf = (i, bot) => (bot ? BOT : COLORS[i % COLORS.length]);
const SHOT = ['#ffd27a', '#7ff0ff', '#ff9ac8', '#c8a6ff'], WORDS = ['GM', 'HODL', 'REKT', 'WAGMI', 'NGMI', 'ATH', 'NO REFUNDS', 'OPEN 24/7', 'WEN', 'DYOR', 'NOODLES', 'GAS', 'EXIT', 'SER'];
const V = new THREE.Vector3(), Q = new THREE.Quaternion(), M = new THREE.Matrix4(), UP = new THREE.Vector3(0, 1, 0), ONE = new THREE.Vector3(1, 1, 1), C = new THREE.Color();
const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; };
let seedling = 7; const rnd = () => { seedling = (seedling * 16807) % 2147483647; return seedling / 2147483647; }; // the same city for everybody

export function makeScene(canvas, touch) {
  const gl = new THREE.WebGLRenderer({ canvas, antialias: !touch, powerPreference: 'high-performance' }), scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(38, 1, 0.5, 420);
  gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.05; gl.shadowMap.enabled = !touch; gl.shadowMap.type = THREE.PCFShadowMap;
  let ratio = Math.min(window.devicePixelRatio || 1, touch ? 1.6 : 1.75), composer = null, bloom = null, W = 1, H = 1;
  scene.background = paint(4, 256, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); [[0, '#0d0930'], [0.35, '#2c1160'], [0.6, '#7a1f77'], [0.78, '#e2527a'], [0.9, '#ff9a5e']].forEach(([k, c]) => l.addColorStop(k, c)); g.fillStyle = l; g.fillRect(0, 0, w, h); });
  scene.fog = new THREE.Fog('#4a1a6b', 48, 190);
  scene.add(new THREE.HemisphereLight('#a9b4ff', '#8a2a72', 1.5)); const sun = new THREE.DirectionalLight('#ffd9c4', 2.1); sun.castShadow = !touch; sun.shadow.mapSize.set(2048, 2048); Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 5, far: 90 }); sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.04; scene.add(sun, sun.target);
  if (!touch) { composer = new EffectComposer(gl); composer.addPass(new RenderPass(scene, cam)); bloom = new UnrealBloomPass(new THREE.Vector2(2, 2), 0.45, 0.5, 0.85); composer.addPass(bloom); composer.addPass(new OutputPass()); }

  /* ---------- shared bits ---------- */
  const box = new THREE.BoxGeometry(1, 1, 1), glowMap = paint(128, 128, (g, w) => { const l = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2); l.addColorStop(0, 'rgba(255,255,255,1)'); l.addColorStop(0.35, 'rgba(255,255,255,.32)'); l.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = l; g.fillRect(0, 0, w, w); });
  const flat = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), glow = (color, size, k = 0.5) => { const m = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: glowMap, color, transparent: true, opacity: k, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); m.scale.set(size, 1, size); return m; };
  const lit = (c, k = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k) }), solid = (c, o) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.62, metalness: 0.15, ...o });
  const free = (o) => { o.traverse((x) => { if (x.userData.own) { x.geometry && x.geometry !== box && x.geometry !== flat && x.geometry.dispose(); if (x.material.map && x.material.map !== glowMap) x.material.map.dispose(); x.material.dispose(); } if (x.isInstancedMesh) x.dispose(); }); scene.remove(o); };
  function many(geo, mat, list, parent, shadow) { // list: [x, y, z, w, h, d, color, turn]
    if (!list.length) return null; const m = new THREE.InstancedMesh(geo, mat, list.length); list.forEach(([x, y, z, w, h, d, c, r], i) => { m.setMatrixAt(i, M.compose(V.set(x, y, z), Q.setFromAxisAngle(UP, r || 0), new THREE.Vector3(w, h, d))); if (c) m.setColorAt(i, C.set(c)); }); m.castShadow = !!shadow; m.receiveShadow = !!shadow; m.frustumCulled = false; parent.add(m); return m;
  }
  const board = (text, color, w, h, dark = '#150c38') => { const t = paint(Math.round(512 * Math.min(2, w / 3)), Math.round((512 * Math.min(2, w / 3) * h) / w), (g, cw, ch) => { g.fillStyle = dark; g.fillRect(0, 0, cw, ch); g.strokeStyle = color; g.lineWidth = ch * 0.05; g.strokeRect(ch * 0.07, ch * 0.07, cw - ch * 0.14, ch - ch * 0.14); let s = ch * 0.62; g.font = '400 ' + s + 'px Bungee, sans-serif'; const m = g.measureText(text).width; if (m > cw * 0.84) { s *= (cw * 0.84) / m; g.font = '400 ' + s + 'px Bungee, sans-serif'; } g.textAlign = 'center'; g.textBaseline = 'middle'; g.shadowColor = color; g.shadowBlur = ch * 0.16; g.fillStyle = color; g.fillText(text, cw / 2, ch * 0.54); g.shadowBlur = 0; g.globalAlpha = 0.75; g.fillStyle = '#fff'; g.fillText(text, cw / 2, ch * 0.54); }); return new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }); };

  /* ---------- the city ---------- */
  const windows = paint(128, 256, (g, w, h) => { g.fillStyle = '#1a1244'; g.fillRect(0, 0, w, h); for (let y = 4; y < h; y += 12) for (let x = 4; x < w; x += 12) { const r = rnd(); if (r > 0.52) continue; g.fillStyle = r < 0.24 ? '#ffc46b' : r < 0.37 ? '#ff6fae' : r < 0.46 ? '#59d9ff' : '#6a5bd0'; g.globalAlpha = 0.35 + rnd() * 0.65; g.fillRect(x, y, 7, 7); } });
  windows.wrapS = windows.wrapT = THREE.RepeatWrapping; let city = null, cityHalf = 0;
  function buildCity(half) {
    if (cityHalf === half) return; if (city) free(city); cityHalf = half; seedling = 7; city = new THREE.Group(); const list = [], tops = [];
    for (let ring = 0; ring < 6; ring++) { const d = half + 20 + ring * 24, count = Math.round((d * 6.28) / 19); for (let i = 0; i < count; i++) { const a = (i / count) * 6.283 + rnd() * 0.1, x = Math.cos(a) * d * (1 + rnd() * 0.12), z = Math.sin(a) * d * (1 + rnd() * 0.12), w = 9 + rnd() * 8, back = z < -half * 0.4, top = back ? -4 + rnd() * (10 + ring * 9) : -10 - rnd() * 14; list.push([x, top - 45, z, w, 90, 9 + rnd() * 8]); if (rnd() < 0.55) tops.push([x, top + 0.15, z, w * 0.98, 0.3, 0.5, [PINK, CYAN, AMBER][Math.floor(rnd() * 3)]]); if (back && rnd() < 0.3) tops.push([x, top + 3, z, 0.3, 6, 0.3, '#ff3b5c']); } }
    const side = windows.clone(); side.repeat.set(1, 6); side.needsUpdate = true; many(box, new THREE.MeshBasicMaterial({ map: side, color: '#8d84c4' }), list, city); many(box, lit('#fff'), tops, city);
    const base = windows.clone(); base.repeat.set(5, 6); base.needsUpdate = true; const b = new THREE.Mesh(box, new THREE.MeshBasicMaterial({ map: base, color: '#7a72b0' })); b.scale.set(half * 2 + 4, 90, half * 2 + 4); b.position.y = -45.6; city.add(b); scene.add(city);
  }

  /* ---------- the rooftop ---------- */
  const floorMap = paint(512, 512, (g, w) => {
    g.fillStyle = ROOF; g.fillRect(0, 0, w, w); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = (i + j) % 2 ? '#2d2468' : '#282059'; g.fillRect(i * 128 + 2, j * 128 + 2, 124, 124); } g.strokeStyle = '#1b1446'; g.lineWidth = 3; for (let i = 0; i <= 4; i++) { g.beginPath(); g.moveTo(i * 128, 0); g.lineTo(i * 128, w); g.moveTo(0, i * 128); g.lineTo(w, i * 128); g.stroke(); }
    for (let i = 0; i < 40; i++) { g.fillStyle = rnd() < 0.5 ? 'rgba(10,6,40,.16)' : 'rgba(150,130,255,.05)'; g.beginPath(); g.ellipse(rnd() * w, rnd() * w, 10 + rnd() * 50, 6 + rnd() * 26, rnd() * 3, 0, 7); g.fill(); } g.fillStyle = 'rgba(120,225,255,.5)'; for (const [x, y] of [[0, 0], [w, 0], [0, w], [w, w]]) { g.fillRect(x - 16, y - 2, 32, 4); g.fillRect(x - 2, y - 16, 4, 32); } });
  floorMap.wrapS = floorMap.wrapT = THREE.RepeatWrapping;
  const zoneU = { c: { value: new THREE.Vector3(0, 0, 999) }, n: { value: new THREE.Vector3(0, 0, 0) }, t: { value: 0 }, e: { value: 30 } };
  const zoneFloor = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ uniforms: zoneU, transparent: true, depthWrite: false, vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 c, n; uniform float t, e; varying vec2 p; void main(){ if (max(abs(p.x), abs(p.y)) > e) discard; float d = distance(p, c.xy) - c.z; float s = step(.5, fract((p.x + p.y) * .35 - t * .5)); vec4 o = d > 0. ? vec4(1., .12, .25, .26 + .1 * s) : vec4(1., .2, .35, smoothstep(-.9, 0., d) * .8); float q = abs(distance(p, n.xy) - n.z); if (n.z > .2 && d < 0. && q < .1) o = vec4(1., 1., 1., .85); gl_FragColor = o; }' }));
  zoneFloor.position.y = 0.05; zoneFloor.renderOrder = 2;
  const zoneWall = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 7, 96, 1, true), new THREE.ShaderMaterial({ uniforms: zoneU, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform float t; varying vec2 u; void main(){ float b = floor(u.x * 160.); float h = fract(sin(b * 12.9898) * 43758.5) * .7 + .15 + .12 * sin(t * 2. + b); float a = step(u.y, h) * (1. - u.y) * .5 * step(.25, fract(u.x * 160.)); gl_FragColor = vec4(vec3(1., .16, .32) * a, a); }' })); // a wall of falling candles
  zoneWall.position.y = 3.5; scene.add(zoneFloor, zoneWall);

  let roof = null, map = null, billboard = null, pot = 'JUST FOR FUN', ticker = 'SOLBR';
  function drawBoard() { if (!billboard) return; const m = billboard.material; billboard.material = board(pot, AMBER, 15, 4.4); if (m) { m.map && m.map.dispose(); m.dispose(); } }
  function load(m) {
    if (roof) free(roof); map = m; roof = new THREE.Group(); const own = (o) => { o.userData.own = true; return o; }, h = m.half, e = m.edge; zoneU.e.value = e; buildCity(h); seedling = 11 + m.blocks.length;
    const fm = floorMap.clone(); fm.repeat.set((e * 2) / 8, (e * 2) / 8); fm.offset.set(-1.6 / 8, 1.6 / 8 - Math.floor((e * 2) / 8) * 0); fm.needsUpdate = true; const floor = own(new THREE.Mesh(new THREE.PlaneGeometry(e * 2, e * 2).rotateX(-Math.PI / 2), solid('#ffffff', { map: fm, roughness: 0.8 }))); floor.receiveShadow = true; roof.add(floor);
    const bodies = [], trims = [], fans = [];
    for (const [x, z, w, d] of [[0, -e, e * 2 + 0.6, 0.6], [0, e, e * 2 + 0.6, 0.6], [-e, 0, 0.6, e * 2 + 0.6], [e, 0, 0.6, e * 2 + 0.6]]) { bodies.push([x + Math.sign(x) * 0.3, 0.35, z + Math.sign(z) * 0.3, w, 0.7, d, '#43378c']); trims.push([x + Math.sign(x) * 0.3, 0.74, z + Math.sign(z) * 0.3, w, 0.09, d * 0.35, x ? CYAN : PINK]); }
    for (const b of m.blocks) {
      const x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, w = b.x1 - b.x0, d = b.z1 - b.z0;
      if (b.kind === 'vent') { const t = 1.9 + rnd() * 0.5; bodies.push([x, t / 2, z, w, t, d, '#5a4fae']); bodies.push([x, t + 0.06, z, w * 0.9, 0.14, d * 0.9, '#3b3183']); fans.push([x, t + 0.15, z, Math.min(w, d) * 0.72, 1, Math.min(w, d) * 0.72, '#17103d']); for (const s of [-1, 1]) trims.push([x, t * 0.82, z + s * (d / 2 + 0.01), w * 0.7, 0.07, 0.05, CYAN]); }
      else if (b.kind === 'crate') { const t = 1.5 + rnd() * 0.4, c = ['#c2497f', '#d07a35', '#2f8f9c'][Math.floor(rnd() * 3)]; bodies.push([x, t / 2, z, w, t, d, c]); bodies.push([x, t + 0.04, z, w + 0.08, 0.1, d + 0.08, '#2a2160']); for (const s of [-1, 1]) bodies.push([x + s * w * 0.25, t / 2, z, 0.14, t * 1.01, d + 0.07, '#2a2160']); }
      else if (b.kind === 'glass') { bodies.push([x, 0.2, z, w, 0.4, d, '#3b3183']); const c = rnd() < 0.5 ? CYAN : AMBER; trims.push([x, 0.41, z, w * 0.88, 0.08, d * 0.88, new THREE.Color(c).multiplyScalar(0.5).getStyle()]); for (const k of [-0.22, 0.22]) { bodies.push([x + w * k, 0.44, z, 0.12, 0.12, d * 0.9, '#3b3183']); bodies.push([x, 0.44, z + d * k, w * 0.9, 0.12, 0.12, '#3b3183']); } const g = own(glow(c, w * 2.3, 0.3)); g.position.set(x, 0.06, z); roof.add(g); }
      else { const long = Math.max(w, d), wide = w > d, c = [PINK, CYAN, AMBER][Math.floor(rnd() * 3)], word = rnd() < 0.22 ? '$' + ticker : WORDS[Math.floor(rnd() * WORDS.length)], t = 2.4; bodies.push([x, t / 2, z, w, t, d, '#2b2167']); trims.push([x, t + 0.05, z, wide ? w : 0.12, 0.08, wide ? 0.12 : d, c]); for (const s of [-1, 1]) { const p = own(new THREE.Mesh(new THREE.PlaneGeometry(long * 0.96, t * 0.84), board(word, c, long, t * 0.9))); if (wide) { p.position.set(x, t * 0.52, z + s * (d / 2 + 0.02)); p.rotation.y = s > 0 ? 0 : Math.PI; } else { p.position.set(x + s * (w / 2 + 0.02), t * 0.52, z); p.rotation.y = (s * Math.PI) / 2; } roof.add(p); } const g = own(glow(c, 1, 0.42)); g.scale.set(wide ? long * 1.7 : 5, 1, wide ? 5 : long * 1.7); g.position.set(x, 0.07, z); roof.add(g); }
    }
    many(box, solid('#fff'), bodies, roof, true); many(box, lit('#fff', 1.15), trims, roof); many(new THREE.CylinderGeometry(0.5, 0.5, 0.08, 20), solid('#fff'), fans, roof);
    // The pot, on the big billboard at the back of the roof.
    billboard = new THREE.Mesh(new THREE.PlaneGeometry(15, 4.4), null); billboard.userData.own = true; billboard.position.set(0, 5.4, -e - 1.6); billboard.rotation.x = -0.12; drawBoard(); const legs = []; for (const s of [-5, 0, 5]) legs.push([s, 1.2, -e - 2, 0.3, 5, 0.3, '#43378c']); many(box, solid('#fff'), legs, roof); const bg = own(glow(AMBER, 22, 0.32)); bg.position.set(0, 0.08, -e + 1); roof.add(billboard, bg); scene.add(roof);
  }

  /* ---------- people ---------- */
  const G = { leg: new THREE.BoxGeometry(0.2, 0.5, 0.22).translate(0, -0.25, 0), body: new THREE.CapsuleGeometry(0.34, 0.42, 4, 12), head: new THREE.SphereGeometry(0.31, 16, 12), visor: new THREE.BoxGeometry(0.16, 0.14, 0.42), square: new THREE.BoxGeometry(0.52, 0.46, 0.52), pack: new THREE.BoxGeometry(0.26, 0.46, 0.46), ring: new THREE.RingGeometry(0.62, 0.74, 32).rotateX(-Math.PI / 2) }, DARK = solid('#1d1547'), skins = new Map();
  const skin = (c) => { if (!skins.has(c)) skins.set(c, solid(c, { emissive: c, emissiveIntensity: 0.16 })); return skins.get(c); }, SIZES = [[0.62, 0.15], [0.7, 0.2], [0.62, 0.3], [1.15, 0.14]], gunLit = SHOT.map((c) => lit(c, 1.2)), eyes = lit('#c9f6ff', 1.3), botEyes = lit('#ff4a5e', 1.5);
  const makeGun = (k) => { const g = new THREE.Group(), [l, w] = SIZES[k], b = new THREE.Mesh(box, DARK), s = new THREE.Mesh(box, gunLit[k]); b.scale.set(l, 0.2, w); b.position.x = l / 2; s.scale.set(l * 0.8, 0.07, w * 1.08); s.position.set(l / 2, 0.06, 0); g.add(b, s); return g; };
  const label = (text, color) => { const t = paint(320, 56, (g, w, h) => { g.font = '600 34px Familjen, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 8; g.strokeStyle = 'rgba(16,9,48,.9)'; g.lineJoin = 'round'; g.strokeText(text, w / 2, h / 2); g.fillStyle = color; g.fillText(text, w / 2, h / 2); }); const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, transparent: true, fog: false })); s.scale.set(3.1, 0.54, 1); s.renderOrder = 6; return s; };
  const bar = (c) => { const s = new THREE.Sprite(new THREE.SpriteMaterial({ color: c, depthTest: false, fog: false })); s.center.set(0, 0.5); s.renderOrder = 5; return s; };
  let folk = [], mine = -1;
  function people(list, seat) {
    folk.forEach((f) => { scene.remove(f.g); f.g.traverse((o) => { if (o.isSprite) { o.material.map && o.material.map.dispose(); o.material.dispose(); } }); }); mine = seat;
    folk = list.map((p, i) => {
      const g = new THREE.Group(), turn = new THREE.Group(), c = skin(colorOf(i, p.bot)), mesh = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = true; return m; };
      const l = mesh(G.leg, DARK, 0, 0.55, 0.17), r = mesh(G.leg, DARK, 0, 0.55, -0.17), body = mesh(G.body, c, 0, 0.98, 0), head = mesh(p.bot ? G.square : G.head, p.bot ? c : c, 0.02, 1.72, 0), face = mesh(G.visor, p.bot ? botEyes : eyes, p.bot ? 0.21 : 0.22, 1.74, 0), hand = new THREE.Group(); hand.position.set(0.24, 1.06, 0.26); const guns = GUNS.map((_, k) => { const q = makeGun(k); q.visible = !k; hand.add(q); return q; });
      turn.add(l, r, body, head, face, hand); if (p.bot) turn.add(mesh(box, DARK, 0, 2.08, 0)); else turn.add(mesh(G.pack, DARK, -0.36, 1.08, 0)); if (p.bot) turn.children[turn.children.length - 1].scale.set(0.05, 0.3, 0.05);
      const blob = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: glowMap, color: '#05021c', transparent: true, opacity: touch ? 0.75 : 0.35, depthWrite: false })); blob.scale.set(1.9, 1, 1.9); blob.position.y = 0.08; g.add(turn, blob); if (i === seat) { const q = new THREE.Mesh(G.ring, new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.9, depthWrite: false })); q.position.y = 0.1; g.add(q); }
      const tag = i === seat ? null : label(p.name, p.bot ? '#c3c9e6' : '#ffffff'), back = bar('#130a38'), hp = bar(i === seat ? '#7dff9b' : '#ff5c7a'), sh = bar('#59d9ff'); if (tag) { tag.position.y = 2.95; g.add(tag); } g.add(back, hp, sh); g.visible = false; g.scale.setScalar(1.08); scene.add(g); return { g, turn, l, r, hand, guns, back, hp, sh, walk: 0, px: 0, pz: 0, kick: 0, flash: 0, body, c, gone: false };
    });
  }
  const white = lit('#ffffff', 1.4);
  function pose(i, p, dt) {
    const f = folk[i]; if (!f) return; if (!p) { f.g.visible = false; return; }
    if (!f.g.visible) { f.px = p.x; f.pz = p.z; } f.g.visible = true; f.g.position.set(p.x, 0, p.z); f.turn.rotation.y = -p.a; const v = Math.hypot(p.x - f.px, p.z - f.pz) / Math.max(dt, 0.001); f.px = p.x; f.pz = p.z; f.walk += Math.min(v, 9) * dt * 1.9; const s = Math.sin(f.walk) * Math.min(1, v / 5) * 0.75; f.l.rotation.z = s; f.r.rotation.z = -s; f.turn.position.y = Math.abs(Math.sin(f.walk)) * Math.min(1, v / 5) * 0.07;
    f.turn.rotation.z = p.dashing ? -0.35 : 0; if (p.dashing) spark(p.x, 0.9, p.z, colorOf(i, false), 1, 0.6); f.guns.forEach((g, k) => { g.visible = k === p.gun; }); f.kick = Math.max(0, f.kick - dt * 7); f.hand.position.x = 0.24 - f.kick * 0.22; f.flash = Math.max(0, f.flash - dt); f.body.material = f.flash > 0 ? white : f.c;
    const w = 1.5, k = p.hp / 100; f.back.scale.set(w + 0.1, 0.24, 1); f.back.position.set(-w / 2 - 0.05, 2.5, 0); f.hp.scale.set(Math.max(0.001, w * k), 0.14, 1); f.hp.position.set(-w / 2, 2.5, 0); f.sh.visible = p.shield > 0; f.sh.scale.set(Math.max(0.001, (w * p.shield) / 50), 0.07, 1); f.sh.position.set(-w / 2, 2.66, 0);
  }

  /* ---------- things lying about ---------- */
  const items = new Map(), itemLit = { [MED]: lit('#7dff9b', 1.1), [ARMOR]: lit('#59d9ff', 1.1) }, gem = new THREE.OctahedronGeometry(0.42), pad = new THREE.CylinderGeometry(0.62, 0.7, 0.1, 6);
  function addItem([id, kind, x, z]) {
    const g = new THREE.Group(), spin = new THREE.Group(), c = GUNS[kind] ? SHOT[kind] : kind === MED ? '#7dff9b' : '#59d9ff'; if (GUNS[kind]) { const q = makeGun(kind); q.scale.setScalar(1.5); q.position.x = -SIZES[kind][0] * 0.75; spin.add(q); } else if (kind === MED) { for (const [a, b] of [[0.72, 0.24], [0.24, 0.72]]) { const m = new THREE.Mesh(box, itemLit[MED]); m.scale.set(a, b, 0.24); spin.add(m); } } else spin.add(new THREE.Mesh(gem, itemLit[ARMOR]));
    const p = new THREE.Mesh(pad, DARK); p.position.y = 0.05; const l = glow(c, 3, 0.55); l.position.y = 0.11; spin.position.y = 0.95; g.add(spin, p, l); g.position.set(x, 0, z); g.userData = { spin, l, kind, x, z }; scene.add(g); items.set(id, g);
  }
  function dropItem(id) { const g = items.get(id); if (!g) return; const { x, z, kind } = g.userData; for (let i = 0; i < 8; i++) spark(x, 1, z, GUNS[kind] ? SHOT[kind] : kind === MED ? '#7dff9b' : '#59d9ff', 1, 3); g.userData.l.material.dispose(); scene.remove(g); items.delete(id); }

  /* ---------- shots and sparks ---------- */
  const NB = 260, NS = 420, shotMesh = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: '#fff', fog: false }), NB), sparkMesh = new THREE.InstancedMesh(box, new THREE.MeshBasicMaterial({ color: '#fff', fog: false }), NS); shotMesh.frustumCulled = sparkMesh.frustumCulled = false; for (const m of [shotMesh, sparkMesh]) { m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.setColorAt(0, C.set('#fff')); m.count = 0; scene.add(m); }
  let shots = [], sparks = [];
  function spark(x, y, z, color, n = 1, v = 5) { for (let i = 0; i < n && sparks.length < NS; i++) { const a = Math.random() * 6.283; sparks.push({ x, y, z, vx: Math.cos(a) * v * Math.random(), vy: Math.random() * v * 0.9, vz: Math.sin(a) * v * Math.random(), t: 0.25 + Math.random() * 0.35, c: color, s: 0.09 + Math.random() * 0.1 }); } }
  const color = SHOT.map((c) => new THREE.Color(c).multiplyScalar(1.15));
  function shoot(e, local) { if (shots.length < NB) shots.push({ id: e.id, o: e.p, x: e.x, z: e.z, dx: Math.cos(e.a), dz: Math.sin(e.a), left: GUNS[e.gun].range, gun: e.gun, local, age: 0 }); const f = folk[e.p]; if (f) f.kick = 1; }
  function hit(e, meHit) { let i = shots.findIndex((s) => s.id === e.id); if (i < 0) { let best = 9; shots.forEach((s, k) => { const d = Math.hypot(s.x - e.x, s.z - e.z); if (s.local && s.o === e.by && d < best) { best = d; i = k; } }); } if (i >= 0) shots.splice(i, 1); spark(e.x, 1.1, e.z, '#ffffff', 5, 6); const f = folk[e.p]; if (f) f.flash = 0.07; if (meHit) shake = Math.min(1, shake + 0.35); }
  const burst = (x, z, c) => { spark(x, 1, z, c, 34, 11); spark(x, 1, z, '#ffffff', 14, 7); };

  /* ---------- the camera ---------- */
  let shake = 0, fx = 0, fz = 0, angle = 0.6, near = 0, time = 0, slowFor = 0, frames = 0; const ray = new THREE.Raycaster(), ground = new THREE.Plane(UP, -1);
  function size() { W = canvas.clientWidth; H = canvas.clientHeight; if (!W || !H) return; gl.setPixelRatio(ratio); gl.setSize(W, H, false); if (composer) { composer.setPixelRatio(ratio); composer.setSize(W, H); } cam.aspect = W / H; cam.updateProjectionMatrix(); }
  new ResizeObserver(size).observe(canvas); size();
  // focus: { x, z } to follow, or null to circle the roof. side: how far to the right the middle of the picture should sit.
  function draw(dt, focus, side = 0) {
    time += dt; zoneU.t.value = time; near += ((focus ? 1 : 0) - near) * Math.min(1, dt * 3.5);
    if (focus) { if (near < 0.05 || Math.hypot(focus.x - fx, focus.z - fz) > 30) { fx = focus.x; fz = focus.z; } const k = 1 - Math.exp(-dt * 11); fx += (focus.x - fx) * k; fz += (focus.z - fz) * k; } else { angle += dt * 0.045; fx *= 0.97; fz *= 0.97; }
    const wide = Math.max(1, Math.min(1.75, 1.15 / cam.aspect)), r = map ? map.half : 20, k = near * near * (3 - 2 * near), sw = Math.sin(angle) * 0.7, ox = sw * r * 1.75, oy = r * 0.72, oz = Math.cos(sw) * r * 1.75;
    shake = Math.max(0, shake - dt * 2.6); const s = shake * shake * 0.5; cam.position.set(fx + ox * (1 - k) + (Math.random() - 0.5) * s, oy * (1 - k) + 19.5 * wide * k, fz + oz * (1 - k) + 13 * wide * k + (Math.random() - 0.5) * s); cam.lookAt(fx, (1 - k) * -1 + k * 0.5, fz - (1 - k) * r * 0.3); cam.setViewOffset(W, H, -side * W, 0, W, H);
    sun.position.set(fx + 16, 34, fz + 14); sun.target.position.set(fx, 0, fz);
    for (const g of items.values()) { g.userData.spin.rotation.y = time * 1.8; g.userData.spin.position.y = 0.98 + Math.sin(time * 2.4 + g.userData.x) * 0.12; }
    shots = shots.filter((b) => { const v = GUNS[b.gun].speed, len = Math.min(b.left, v * dt), t = map ? cast(map, b.x, b.z, b.dx * len, b.dz * len) : 1; b.x += b.dx * len * t; b.z += b.dz * len * t; b.left -= len; b.age += dt; if (t < 1) spark(b.x, 1.1, b.z, SHOT[b.gun], 4, 5); return t === 1 && b.left > 0.01; });
    shots.forEach((b, i) => { const l = Math.min(b.gun === 3 ? 4.5 : 1.3, 0.3 + b.age * GUNS[b.gun].speed), w = b.gun === 3 ? 0.17 : 0.12; shotMesh.setMatrixAt(i, M.compose(V.set(b.x - (b.dx * l) / 2, 1.1, b.z - (b.dz * l) / 2), Q.setFromAxisAngle(UP, -Math.atan2(b.dz, b.dx)), new THREE.Vector3(l, w, w))); shotMesh.setColorAt(i, color[b.gun]); });
    shotMesh.count = shots.length; shotMesh.instanceMatrix.needsUpdate = true; shotMesh.instanceColor.needsUpdate = true;
    sparks = sparks.filter((p) => { p.t -= dt; p.vy -= 16 * dt; p.x += p.vx * dt; p.y = Math.max(0.08, p.y + p.vy * dt); p.z += p.vz * dt; return p.t > 0; }); sparks.forEach((p, i) => { const q = p.s * Math.min(1, p.t * 5); sparkMesh.setMatrixAt(i, M.compose(V.set(p.x, p.y, p.z), Q.identity(), new THREE.Vector3(q, q, q))); sparkMesh.setColorAt(i, C.set(p.c).multiplyScalar(1.3)); });
    sparkMesh.count = sparks.length; sparkMesh.instanceMatrix.needsUpdate = true; sparkMesh.instanceColor.needsUpdate = true;
    if (composer) composer.render(); else gl.render(scene, cam);
    // A machine that cannot keep up gets a plainer picture: first no glow, then fewer pixels.
    frames++; slowFor = dt > 0.026 ? slowFor + 1 : Math.max(0, slowFor - 1.5); if (frames > 90 && slowFor > 45) { slowFor = 0; if (composer) { composer = null; gl.shadowMap.enabled = false; sun.castShadow = false; } else if (ratio > 0.8) { ratio = Math.max(0.75, ratio * 0.75); size(); } }
  }
  function zone(z) { zoneU.c.value.set(z.x, z.z, z.r); zoneU.n.value.set(z.nx, z.nz, z.nr); zoneWall.position.x = z.x; zoneWall.position.z = z.z; const r = Math.max(z.r, 0.01); zoneWall.scale.set(r, 1, r); }
  return {
    load(m, list, folks, seat) { for (const id of [...items.keys()]) { scene.remove(items.get(id)); items.delete(id); } shots = []; sparks = []; load(m); list.forEach(addItem); people(folks, seat); },
    addItem, dropItem, pose, shoot, hit, burst, zone, draw, size,
    pot(text, sym) { const t = sym || ticker; if (text === pot && t === ticker) return; pot = text; ticker = t; drawBoard(); }, redraw: drawBoard,
    aim(px, py) { ray.setFromCamera(V.set((px / W) * 2 - 1, 1 - (py / H) * 2, 0), cam); const o = new THREE.Vector3(); return ray.ray.intersectPlane(ground, o) ? [o.x, o.z] : null; },
    onScreen(x, y, z) { V.set(x, y, z).project(cam); return [((V.x + 1) / 2) * W, ((1 - V.y) / 2) * H]; }, get info() { return { calls: gl.info.render.calls, tris: gl.info.render.triangles, plain: !composer, ratio }; },
  };
}

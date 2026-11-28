// ARtifire, the game (0.2.0): solo on the phone screen (founder's route 1, Nov 28 2026). Rules v5.
// The tower falls into place with real physics (Rapier). Every piece that comes to rest is FROZEN: the tower never shakes
// (founder, Nov 28: "the whole tower doesn't shake at all"). A piece moves again only if what it rests on is taken away.
// Turn the tower with the arrows; one finger moves the tongs, pinch two fingers to grip; pull the embers out.
// Every wire edge is live: touching one zaps (-30). An ember you pull out is kept; one that falls to the table is lost.
import * as THREE from 'three';
import * as RAPIER from './lib/rapier.mjs';
import { LineSegments2 } from './lib/LineSegments2.js';
import { LineSegmentsGeometry } from './lib/LineSegmentsGeometry.js';
import { LineMaterial } from './lib/LineMaterial.js';
import { PIECES, EMBER, makePiece, HEAT, EMBER_COLOUR, partsOf, edgesOf } from './pieces.js';

const A = window.Android, ES = (navigator.language || '').toLowerCase().startsWith('es');
const T = (en, es) => ES ? es : en;
const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);

// ---------- tuning (Rules v5 values; numbers get tuned in tests)
const R = 2.4;                 // tower radius (the invisible mould the pieces fall into)
const EMBER_R = EMBER.r;
const KEEP_R = R + 0.9;        // pull an ember this far from the middle: kept
const TIP_R = 0.10, EMBER_ZAP_R = 0.22;   // how close to a wire counts as touching it
const ZAP_PTS = -30, EMBER_PTS = 100, CLEAN_HANDS = 300, NOT_ONE_LOST = 200;
const EMBER_SPEED = 6;         // the ember follows the tongs this fast; pull faster and it slips out
const SLIP_GAP = 1.5;
// steady tongs (founder, Nov 28: players hold the phone in ONE hand while pulling with the other, so hands tremble):
// the tongs follow real moves and ignore small trembles (a One-Euro filter on the finger), and a pinch NEAR an ember
// is enough: it jumps into the tongs. In AR (later) the tongs stay anchored to the tower, so a moving phone does not move them.
const STEADY = { minCutoff: 1.0, beta: 0.012, dCutoff: 1.0 };
const GRAB_WORLD = 1.0, GRAB_SCREEN = 72;   // how near counts as "near an ember": in the tower, or on the screen
const ZAP_COOLDOWN = 0.6;
const TURN_SPEED = 1.5;        // radians per second
const FINGER_LIFT = 84;        // the tongs sit above your finger so you can see what you grab (css px)
const levelSpec = (n) => ({ pieces: Math.min(16 + 2 * n, 34), embers: Math.min(2 + n, 8), colour: HEAT[Math.min(5, Math.floor((n - 1) / 2))] });
const LEVELS = 12;

// ---------- seeded randomness: the same seed builds the same tower
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ---------- sound: real recorded instruments (CC0 VSCO), the zap is made from noise
const AC = new (window.AudioContext || window.webkitAudioContext)();
const loud = () => !A || !A.loud || A.loud();
const buf = {};
for (const n of ['harp_G4', 'harp_G5', 'timpani_1', 'rim_1', 'strings_D4']) fetch('sfx/' + n + '.ogg').then(r => r.arrayBuffer()).then(b => AC.decodeAudioData(b)).then(d => buf[n] = d).catch(() => {});
function play(n, rate = 1, vol = 1) {
  if (!buf[n] || !loud()) return;
  const s = AC.createBufferSource(), g = AC.createGain(); s.buffer = buf[n]; s.playbackRate.value = rate; g.gain.value = vol; s.connect(g).connect(AC.destination); s.start();
}
const noise = (() => { const b = AC.createBuffer(1, AC.sampleRate * 0.3, AC.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (Math.random() < 0.15 ? 1 : 0.25); return b; })();
function zapSound() {
  if (!loud()) return;
  const t = AC.currentTime, s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();
  s.buffer = noise; f.type = 'bandpass'; f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(900, t + 0.18); f.Q.value = 2.5;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.9, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
  s.connect(f).connect(g).connect(AC.destination); s.start(t); s.stop(t + 0.25);
}
const buzz = (ms) => { if (A && A.buzz) A.buzz(ms); else if (navigator.vibrate) navigator.vibrate(ms); };
addEventListener('pointerdown', () => { if (AC.state !== 'running') AC.resume(); }, { capture: true });

// ---------- scene
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(1.75, devicePixelRatio)); renderer.setSize(innerWidth, innerHeight); renderer.setClearColor(0x040714);
document.body.prepend(renderer.domElement);
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(46, innerWidth / innerHeight, 0.1, 200);
scene.fog = new THREE.Fog(0x040714, 18, 40);
const RES = new THREE.Vector2(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
const lineMats = [];   // every LineMaterial, so a resize can fix their pixel widths
function wire(positions, colour, width, opacity = 1) {
  const g = new LineSegmentsGeometry(); g.setPositions(positions);
  const m = new LineMaterial({ color: colour, linewidth: width, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, resolution: RES });
  lineMats.push(m); return new LineSegments2(g, m);
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix();
  RES.set(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
});

// the turntable: a dark disc with a glowing rim and marks (the marks show the turning)
const table = new THREE.Group(); scene.add(table);
table.add(new THREE.Mesh(new THREE.CircleGeometry(4.6, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x07102a })));
const rimPts = [], markPts = [];
for (let i = 0; i < 96; i++) { const a = i / 96 * Math.PI * 2, b = (i + 1) / 96 * Math.PI * 2; rimPts.push(4.6 * Math.cos(a), 0.01, 4.6 * Math.sin(a), 4.6 * Math.cos(b), 0.01, 4.6 * Math.sin(b)); }
for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r0 = i % 6 ? 4.25 : 3.9; markPts.push(r0 * Math.cos(a), 0.01, r0 * Math.sin(a), 4.5 * Math.cos(a), 0.01, 4.5 * Math.sin(a)); }
const rim = wire(rimPts, 0x39c8ff, 3, 0.9), marks = wire(markPts, 0x39c8ff, 2.5, 0.55); table.add(rim, marks);

// the reach plane: where the tongs live (a faint sheet facing you, through the middle of the tower)
const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0.03, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide }));
scene.add(sheet);

// the tongs: two glowing jaws that close when you pinch
const tongs = new THREE.Group(); scene.add(tongs); tongs.visible = false;
const jawGeo = new LineSegmentsGeometry(); jawGeo.setPositions(new Array(12).fill(0));
const jawHalo = new LineSegments2(jawGeo, new LineMaterial({ color: 0xffb84a, linewidth: 18, transparent: true, opacity: 0.25, depthWrite: false, blending: THREE.AdditiveBlending, resolution: RES }));
const jawCore = new LineSegments2(jawGeo, new LineMaterial({ color: 0xfff1cc, linewidth: 6, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, resolution: RES }));
lineMats.push(jawHalo.material, jawCore.material);
const tipDot = new THREE.Mesh(new THREE.SphereGeometry(0.1, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffffff }));
tongs.add(jawHalo, jawCore, tipDot);
for (const o of [jawHalo, jawCore, tipDot]) { o.material.depthTest = false; o.renderOrder = 20; }

// sparks
const sparks = [];
const sparkMat = new THREE.PointsMaterial({ size: 0.12, color: 0xffffff, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
function spark(at, colour) {
  const n = 22, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), v = [];
  for (let i = 0; i < n; i++) { p.set([at.x, at.y, at.z], i * 3); const d = new THREE.Vector3().randomDirection().multiplyScalar(2 + Math.random() * 4); v.push(d); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = sparkMat.clone(); m.color.set(colour).lerp(new THREE.Color(0xffffff), 0.5);
  const pts = new THREE.Points(g, m); scene.add(pts); sparks.push({ pts, v, life: 0.45 });
}

// ---------- the game state
let world, items = [], embers = [], walls = [], phase = 'build', level = 1, seed = 1;
let theta = 0.6, turnDir = 0, top = 8, camTargetY = 4, camDist = 16;
let score = 0, zaps = 0, kept = 0, lost = 0, streak = 1, keptPts = 0, lastZap = -9, now = 0, buildT = 0;
const touching = new Set();  // pieces the tongs (or the held ember) touch now
let grace = new Set();       // pieces already touched at the moment of gripping (no zap until let go of)

function heat() { return levelSpec(level).colour; }
function setHeatCss() { document.documentElement.style.setProperty('--heat', '#' + heat().toString(16).padStart(6, '0')); }

function clearLevel() {
  for (const it of items) scene.remove(it.mesh);
  items = []; embers = []; walls = []; touching.clear(); grace = new Set();
  if (world) world.free(); world = null;
}

function startLevel(n, newSeed = true) {
  clearLevel(); level = n; if (newSeed) seed = (Q.get('seed') | 0) || (Date.now() & 0xffffff);
  score = 0; zaps = 0; kept = 0; lost = 0; streak = 1; keptPts = 0; phase = 'build'; buildT = 0; held = null;
  setHeatCss(); rim.material.color.set(heat()); marks.material.color.set(heat());
  $('lvlName').textContent = T('LEVEL ', 'NIVEL ') + n; $('lvlSub').textContent = T('the tower falls into place…', 'la torre cae en su lugar…');
  world = new RAPIER.World({ x: 0, y: -18, z: 0 });
  world.integrationParameters.numSolverIterations = 8;
  // the table and the mould (the mould goes away once the tower stands)
  world.createCollider(RAPIER.ColliderDesc.cuboid(6, 0.5, 6).setTranslation(0, -0.5, 0).setFriction(0.9));
  for (let i = 0; i < 20; i++) {
    const a = i / 20 * Math.PI * 2, c = RAPIER.ColliderDesc.cuboid(0.2, 20, R * Math.tan(Math.PI / 20) + 0.05)
      .setTranslation((R + 0.2) * Math.cos(a), 20, (R + 0.2) * Math.sin(a)).setRotation(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -a));
    walls.push(world.createCollider(c));
  }
  // what falls, in order: the embers go in among the pieces so they end up inside
  const r = rng(seed), spec = levelSpec(n), pool = PIECES.slice(), order = [];
  for (let i = 0; i < spec.pieces; i++) order.push(pool.splice(Math.floor(r() * pool.length), 1)[0] || PIECES[Math.floor(r() * PIECES.length)]);
  for (let e = 0; e < spec.embers; e++) order.splice(Math.round((0.25 + 0.55 * (e + 0.5) / spec.embers) * order.length) + e, 0, EMBER);
  spawnQueue = order.map(p => ({ p, rx: r(), rz: r(), q: new THREE.Quaternion().setFromEuler(new THREE.Euler(r() * 6.3, r() * 6.3, r() * 6.3)) }));
  updateTray(); updateScore(); hint(T('Watch where the embers land', 'Mira dónde caen las brasas'));
  play('timpani_1', 1, 0.7);
}
let spawnQueue = [], spawnClock = 0;

function spawn(s) {
  const p = s.p, isEmber = p === EMBER;
  const mesh = makePiece(p, isEmber ? EMBER_COLOUR : heat(), isEmber ? { res: RES, body: 0.2, halo: 14, core: 3.6 } : { res: RES, body: 0.07 });
  lineMats.push(mesh.userData.halo.material, mesh.userData.core.material);
  if (isEmber) {   // embers stay orange over the blue glass (no adding up to white) and show through everything
    for (const k of ['body', 'halo', 'core']) { const m = mesh.userData[k].material; m.blending = THREE.NormalBlending; m.depthTest = false; m.needsUpdate = true; mesh.userData[k].renderOrder = 10; }
    mesh.userData.core.material.color.set(0xffb070); mesh.userData.halo.material.color.set(0xff5a00); mesh.userData.body.material.color.set(0xff6a10);
  }
  const rad = mesh.userData.radius, dr = Math.max(0, R - 0.5 - Math.min(rad, R) * 0.6) * Math.sqrt(s.rx), da = s.rz * Math.PI * 2;
  const y = Math.max(top + 3 + rad, 7);
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(dr * Math.cos(da), y, dr * Math.sin(da)).setRotation(s.q)
    .setLinvel(0, -5, 0).setLinearDamping(0.35).setAngularDamping(isEmber ? 2.5 : 0.9).setCcdEnabled(true));
  const cols = [];
  if (isEmber) cols.push(world.createCollider(RAPIER.ColliderDesc.ball(EMBER_R).setDensity(2).setFriction(1).setRestitution(0.05), body));
  else for (const part of partsOf(p)) {
    const d = part.box ? RAPIER.ColliderDesc.cuboid(...part.box).setTranslation(...part.at) : RAPIER.ColliderDesc.convexHull(part.hull);
    if (d) cols.push(world.createCollider(d.setDensity(1).setFriction(0.85).setRestitution(0.04), body));
  }
  const it = { p, mesh, body, cols, isEmber, frozen: false, still: 0, age: 0, home: null, deps: new Set(), moved: false, edges: null, edgeR: rad, flash: 0 };
  for (const c of cols) colOwner.set(c.handle, it);
  items.push(it); if (isEmber) { it.state = 'in'; embers.push(it); }
  scene.add(mesh); sync(it);
}
const colOwner = new Map();

function sync(it) { const t = it.body.translation(), q = it.body.rotation(); it.mesh.position.set(t.x, t.y, t.z); it.mesh.quaternion.set(q.x, q.y, q.z, q.w); }

// a piece at rest is frozen: it cannot move or shake. It remembers who it rests on, so it can wake if that goes away.
function freeze(it) {
  if (it.frozen) return;
  for (const c of it.cols) world.contactPairsWith(c, (other) => {
    const o = colOwner.get(other.handle); if (!o || o === it) return;
    let touchingNow = false; world.contactPair(c, other, (m) => { if (m.numContacts() > 0) touchingNow = true; });
    if (!touchingNow) return;
    if (o.body.translation().y < it.body.translation().y + 0.15) o.deps.add(it); else it.deps.add(o);
  });
  it.body.setLinvel({ x: 0, y: 0, z: 0 }, false); it.body.setAngvel({ x: 0, y: 0, z: 0 }, false);
  it.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
  it.frozen = true; it.still = 0; sync(it);
  it.home = it.home || it.mesh.position.clone();
  it.restAt = it.mesh.position.clone();
  if (!it.isEmber) it.edges = worldEdges(it);
}
function wake(it) {
  if (!it.frozen || it.state === 'kept') return;
  it.frozen = false; it.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); it.body.wakeUp(); it.restAt = it.mesh.position.clone();
}
function worldEdges(it) {
  it.mesh.updateMatrixWorld(true);
  const a = edgesOf(it.p), out = new Float32Array(a.length), v = new THREE.Vector3(), m = it.mesh.matrixWorld;
  for (let i = 0; i < a.length; i += 3) { v.set(a[i], a[i + 1], a[i + 2]).applyMatrix4(m); out[i] = v.x; out[i + 1] = v.y; out[i + 2] = v.z; }
  return out;
}
// distance from a point to the nearest live edge of a piece (and where)
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _ab = new THREE.Vector3(), _c = new THREE.Vector3();
function edgeDist(it, p, out) {
  const e = it.edges; let best = 1e9;
  for (let i = 0; i < e.length; i += 6) {
    _a.set(e[i], e[i + 1], e[i + 2]); _b.set(e[i + 3], e[i + 4], e[i + 5]); _ab.subVectors(_b, _a);
    const t = Math.max(0, Math.min(1, _c.subVectors(p, _a).dot(_ab) / Math.max(1e-9, _ab.lengthSq())));
    _c.copy(_a).addScaledVector(_ab, t); const d = _c.distanceToSquared(p);
    if (d < best) { best = d; if (out) out.copy(_c); }
  }
  return Math.sqrt(best);
}

// nearest distance between segment p0-p1 and each live edge of a piece (the tongs' shaft against the wires)
const _d1 = new THREE.Vector3(), _d2 = new THREE.Vector3(), _r = new THREE.Vector3(), _q1 = new THREE.Vector3(), _q2 = new THREE.Vector3();
function shaftDist(it, p0, p1, out) {
  const e = it.edges; let best = 1e9; _d1.subVectors(p1, p0); const a = _d1.lengthSq();
  for (let i = 0; i < e.length; i += 6) {
    _a.set(e[i], e[i + 1], e[i + 2]); _d2.set(e[i + 3] - e[i], e[i + 4] - e[i + 1], e[i + 5] - e[i + 2]); _r.subVectors(p0, _a);
    const b = _d1.dot(_d2), c = _d2.lengthSq(), d = _d1.dot(_r), f = _d2.dot(_r), den = a * c - b * b;
    let s1 = den > 1e-9 ? Math.max(0, Math.min(1, (b * f - c * d) / den)) : 0, t1 = c > 1e-9 ? (b * s1 + f) / c : 0;
    if (t1 < 0) { t1 = 0; s1 = Math.max(0, Math.min(1, -d / a)); } else if (t1 > 1) { t1 = 1; s1 = Math.max(0, Math.min(1, (b - d) / a)); }
    _q1.copy(p0).addScaledVector(_d1, s1); _q2.copy(_a).addScaledVector(_d2, t1); const dd = _q1.distanceToSquared(_q2);
    if (dd < best) { best = dd; if (out) out.copy(_q2); }
  }
  return Math.sqrt(best);
}

// ---------- input: arrows turn, one finger aims, two fingers pinch to grip
const fingers = new Map();
let held = null, gripping = false, pinch0 = 0, jaw = 1, tipScreen = null, tip = new THREE.Vector3(), tipOn = false;
for (const [id, dir] of [['left', -1], ['right', 1]]) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => { e.stopPropagation(); b.setPointerCapture(e.pointerId); turnDir = dir; b.classList.add('on'); play('rim_1', dir > 0 ? 1.1 : 0.95, 0.35); });
  const off = () => { if (turnDir === dir) turnDir = 0; b.classList.remove('on'); };
  b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
}
// tongsHand 'right' = the right hand pulls, the left hand holds the phone: arrows on the LEFT (and the other way round).
// Chosen in "How to play"; it also switches by itself when 4 of the last 5 tongs touches start clearly on the other side.
let tongsHand = localStorage.getItem('artifire.hand') || 'right';
const handStarts = [];
function setHand(h, save = true) {
  tongsHand = h; document.body.classList.toggle('arrows-left', h === 'right'); document.body.classList.toggle('arrows-right', h === 'left');
  if (save) localStorage.setItem('artifire.hand', h);
  const b = $('handBtn'); if (b) b.textContent = T('Tongs hand: ', 'Mano de las pinzas: ') + (h === 'right' ? T('RIGHT', 'DERECHA') : T('LEFT', 'IZQUIERDA'));
}
function noteHand(x) {
  handStarts.push(x / innerWidth); if (handStarts.length > 5) handStarts.shift();
  if (handStarts.length < 5) return;
  const r = handStarts.filter(v => v > 0.62).length, l = handStarts.filter(v => v < 0.38).length;
  if (r >= 4 && tongsHand !== 'right') { setHand('right'); handStarts.length = 0; }
  else if (l >= 4 && tongsHand !== 'left') { setHand('left'); handStarts.length = 0; }
}
setHand(tongsHand, false);
const cv = renderer.domElement;
cv.addEventListener('pointerdown', (e) => {
  fingers.set(e.pointerId, { x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse' });
  if (fingers.size === 1 && e.pointerType !== 'mouse' && phase === 'play') noteHand(e.clientX);
  if (fingers.size === 2) pinch0 = pinchDist();
  if (e.pointerType === 'mouse') setGrip(true);
});
cv.addEventListener('pointermove', (e) => {
  if (e.pointerType === 'mouse' && !fingers.has(e.pointerId)) { tipScreen = { x: e.clientX, y: e.clientY }; return; }   // desktop: hover aims
  const f = fingers.get(e.pointerId); if (f) { f.x = e.clientX; f.y = e.clientY; }
});
const up = (e) => {
  const f = fingers.get(e.pointerId); fingers.delete(e.pointerId);
  if (f && f.mouse) { setGrip(false); tipScreen = { x: e.clientX, y: e.clientY }; return; }
  if (fingers.size < 2) setGrip(false);
  if (fingers.size === 0) { tipScreen = null; fx1.reset(); fy1.reset(); }
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
function oneEuro() {
  let x = null, dx = 0, tPrev = 0;
  const alpha = (cut, dt) => { const r = 2 * Math.PI * cut * dt; return r / (r + 1); };
  return { reset() { x = null; }, f(v, t) {
    if (x === null) { x = v; tPrev = t; dx = 0; return v; }
    const dt = Math.max(1 / 240, t - tPrev); tPrev = t;
    const d = (v - x) / dt; dx += alpha(STEADY.dCutoff, dt) * (d - dx);
    x += alpha(STEADY.minCutoff + STEADY.beta * Math.abs(dx), dt) * (v - x); return x;
  } };
}
const fx1 = oneEuro(), fy1 = oneEuro();
function steady(raw) { const t = performance.now() / 1000; return { x: fx1.f(raw.x, t), y: fy1.f(raw.y, t) }; }
function pinchDist() { const [a, b] = [...fingers.values()]; return Math.hypot(a.x - b.x, a.y - b.y); }
function readFingers() {
  const fs = [...fingers.values()];
  if (!fs.length) return;
  if (fs[0].mouse) { tipScreen = steady({ x: fs[0].x, y: fs[0].y }); return; }
  if (fs.length === 1) { tipScreen = steady({ x: fs[0].x, y: fs[0].y - FINGER_LIFT }); jaw = 1; return; }
  const [a, b] = fs, d = Math.hypot(a.x - b.x, a.y - b.y);
  tipScreen = steady({ x: (a.x + b.x) / 2, y: Math.min(a.y, b.y) - FINGER_LIFT });
  jaw = Math.max(0, Math.min(1, d / Math.max(80, pinch0)));
  if (!gripping && (d / pinch0 < 0.62 || d < 60)) setGrip(true);
  else if (gripping && d / pinch0 > 0.8 && d > 80) setGrip(false);
}
function setGrip(on) {
  if (on === gripping) return; gripping = on;
  if (on) {
    if (phase !== 'play' || !tipScreen) return;
    let best = null, bd = 1e9;
    for (const e of embers) if (e.state === 'in' || e.state === 'falling') {
      const d = e.mesh.position.distanceTo(tip), v = e.mesh.position.clone().project(cam);
      const sd = Math.hypot((v.x + 1) / 2 * innerWidth - tipScreen.x, (1 - v.y) / 2 * innerHeight - tipScreen.y);
      const near = d < GRAB_WORLD || (sd < GRAB_SCREEN && Math.abs(e.mesh.position.dot(_n)) < 0.6);
      if (near && d < bd) { bd = d; best = e; }
    }
    if (best) grab(best); else play('rim_1', 1.4, 0.25);
  } else if (held) letGo();
}
function grab(e) {
  held = e; e.state = 'held'; e.frozen = false;
  e.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
  grace = new Set(touching); for (const it of items) if (!it.isEmber && it.edges && edgeDist(it, e.mesh.position) < EMBER_ZAP_R + 0.05) grace.add(it);
  lastEmber.copy(e.mesh.position); hadEmber = e; e.snap = 0.3;
  play('rim_1', 0.8, 0.6); buzz(15); hint(T('Pull it out, slowly', 'Sácala, despacio'));
}
function letGo(slipped) {
  const e = held; held = null; if (!e) return;
  e.state = 'falling'; e.still = 0; e.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true); e.body.wakeUp();
  if (slipped) { streak = 1; message(T('It slipped!', '¡Se resbaló!'), T('pull slower', 'jala más despacio')); buzz(60); }
  hint('');
}

// ---------- the rules
function zap(it, at) {
  if (now - lastZap < ZAP_COOLDOWN) return; lastZap = now;
  zaps++; score += ZAP_PTS; streak = 1; updateScore();
  spark(at, heat()); it.flash = 0.3; zapSound(); buzz(40);
  const f = $('flash'); f.style.opacity = 0.55; setTimeout(() => f.style.opacity = 0, 90);
  pop(at, String(ZAP_PTS), '#ff6a6a');
}
function keep(e) {
  held = null; e.state = 'kept'; kept++;
  const pts = EMBER_PTS * streak; score += pts; keptPts += pts; updateScore(); updateTray();
  pop(e.mesh.position, '+' + pts + (streak > 1 ? '  x' + streak : ''), '#3dff9a');
  play('harp_G4', 1, 0.9); setTimeout(() => play('harp_G5', 1 + 0.06 * (streak - 1), 0.7), 110); buzz(25);
  streak++;
  world.removeRigidBody(e.body); e.fly = 0; e.from = e.mesh.position.clone();
  message(T('Ember saved!', '¡Brasa salvada!')); hint('');
  checkEnd();
}
function loseEmber(e) {
  if (e === held) held = null;
  e.state = 'lost'; lost++; streak = 1; updateTray();
  e.mesh.setColour(0x3a4660); e.body.setBodyType(RAPIER.RigidBodyType.Fixed, false);
  play('strings_D4', 0.7, 0.5); buzz(80);
  message(T('Ember lost', 'Brasa perdida'), T('it fell to the table', 'cayó a la mesa'));
  checkEnd();
}
function checkEnd() {
  if (phase !== 'play') return;
  if (embers.every(e => e.state === 'kept' || e.state === 'lost')) { phase = 'ending'; setTimeout(showEnd, 1400); }
}
function towerFell() {
  const moved = items.filter(it => !it.isEmber && it.home && it.mesh.position.distanceTo(it.home) > 1.2).length;
  return moved >= Math.max(3, items.filter(it => !it.isEmber).length * 0.3);
}

// ---------- the loop
let last = performance.now(), acc = 0;
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t; now += dt;
  if (world) {
    if (phase === 'build') buildStep(dt);
    readFingers();
    theta += turnDir * TURN_SPEED * dt;
    aim();
    if (held) carry(dt);
    acc += dt; let n = 0;
    while (acc >= 1 / 60 && n < 3) { world.step(); acc -= 1 / 60; n++; }
    if (n === 3) acc = 0;
    afterStep(dt);
    if (phase === 'play') { checkZaps(); if (towerFell()) { phase = 'ending'; message(T('The tower fell!', '¡Se cayó la torre!')); play('timpani_1', 0.6, 1); buzz(200); setTimeout(() => showEnd(true), 1800); } }
  }
  placeCamera(dt); drawTongs(); fx(dt);
  renderer.render(scene, cam);
  requestAnimationFrame(frame);
}

function buildStep(dt) {
  buildT += dt; spawnClock -= dt;
  if (spawnQueue.length && spawnClock <= 0) { spawn(spawnQueue.shift()); spawnClock = 0.26; }
  if (!spawnQueue.length && items.every(it => it.frozen)) {
    for (const w of walls) world.removeCollider(w, false); walls = [];
    phase = 'play'; play('timpani_1', 1.2, 0.6);
    $('lvlSub').textContent = T('rescue the embers', 'rescata las brasas');
    hint(T('One finger: aim the tongs · Pinch: grip', 'Un dedo: apunta las pinzas · Pellizca: agarra'));
    if (!localStorage.getItem('artifire.how')) showHow();
  }
}
function afterStep(dt) {
  top = 2;
  for (const it of items) {
    if (it.state === 'kept') continue;
    if (!it.frozen) sync(it);
    if (it.frozen && it.state !== 'lost') top = Math.max(top, it.mesh.position.y + it.edgeR * 0.6);   // only what stands counts
    if (it.frozen || it.state === 'lost') continue;
    // wake whoever rests on me once I have really moved (only they move: the rest of the tower stays frozen)
    if (it.restAt && !it.movedDeps && it.mesh.position.distanceTo(it.restAt) > 0.05) { it.movedDeps = true; for (const d of it.deps) { d.movedDeps = false; wake(d); } it.deps.clear(); }
    if (it.state === 'held') continue;
    it.age += dt;
    const v = it.body.linvel(), w = it.body.angvel(), sp = Math.hypot(v.x, v.y, v.z) + 0.5 * Math.hypot(w.x, w.y, w.z);
    if (it.isEmber && it.state === 'falling') {
      if (it.mesh.position.y < EMBER_R + 0.06 || it.mesh.position.y < -2) { loseEmber(it); continue; }
    }
    it.still = sp < 0.12 ? it.still + dt : 0;
    const settleTime = phase === 'build' ? 0.3 : 0.45;
    if ((it.still > settleTime || it.body.isSleeping() || (phase === 'build' && it.age > 6)) && it.age > 0.35) {
      if (it.isEmber && it.state === 'falling') it.state = 'in';
      it.movedDeps = false; freeze(it);
    }
  }
}
// the tongs live on the reach plane: through the tower's middle, facing you
const _n = new THREE.Vector3(), _ray = new THREE.Raycaster(), _plane = new THREE.Plane(), _ndc = new THREE.Vector2();
function aim() {
  _n.set(Math.sin(theta), 0, Math.cos(theta)); _plane.set(_n, 0);
  tipOn = !!tipScreen && phase === 'play';
  if (!tipOn) return;
  _ndc.set(tipScreen.x / innerWidth * 2 - 1, -(tipScreen.y / innerHeight) * 2 + 1); _ray.setFromCamera(_ndc, cam);
  if (!_ray.ray.intersectPlane(_plane, tip)) { tipOn = false; return; }
  tip.y = Math.max(0.12, tip.y);
}
const _to = new THREE.Vector3();
function carry(dt) {
  const e = held, p = e.mesh.position;
  if (!tipOn) { letGo(true); return; }
  if (e.snap > 0) e.snap -= dt;   // just gripped: it is still jumping into the tongs, it cannot slip yet
  _to.subVectors(tip, p); const d = _to.length();
  if (d > SLIP_GAP && !(e.snap > 0)) { letGo(true); return; }
  const step = Math.min(d, (e.snap > 0 ? EMBER_SPEED * 2 : EMBER_SPEED) * dt); if (d > 1e-6) _to.multiplyScalar(step / d);
  const np = p.clone().add(_to); np.y = Math.max(EMBER_R + 0.1, np.y);
  e.body.setNextKinematicTranslation(np); p.copy(np);
  if (Math.hypot(np.x, np.z) > KEEP_R) keep(e);
}
const _hit = new THREE.Vector3(), lastTip = new THREE.Vector3(), lastEmber = new THREE.Vector3(), _st = new THREE.Vector3(), _sb = new THREE.Vector3(), _sc = new THREE.Vector3();
let hadTip = false, hadEmber = null;
// the tongs come from your side: a shaft from the tip back out of the tower toward you (what you see on screen is what touches)
function shaftBase(t, out) {
  _sc.subVectors(cam.position, t).normalize(); _up.setFromMatrixColumn(cam.matrixWorld, 1);
  return out.copy(t).addScaledVector(_sc, R * 2 + 1.5).addScaledVector(_up, -1.0);
}
function checkZaps() {
  const now2 = new Set();
  // swept: test in-between positions too, so a fast move cannot jump over a wire
  if (tipOn) {
    const from = hadTip ? lastTip : tip, steps = Math.min(12, Math.max(1, Math.ceil(from.distanceTo(tip) / 0.08)));
    for (let k = 1; k <= steps; k++) {
      _st.lerpVectors(from, tip, k / steps); shaftBase(_st, _sb);
      for (const it of items) {
        if (it.isEmber || !it.edges || !it.frozen) continue;
        if (shaftDist(it, _st, _sb, _hit) < TIP_R) { now2.add(it); if (!touching.has(it) && !grace.has(it)) zap(it, _hit); }
      }
    }
    lastTip.copy(tip);
  }
  hadTip = tipOn;
  if (held) {
    const p = held.mesh.position, from = hadEmber === held ? lastEmber : p, steps = Math.min(12, Math.max(1, Math.ceil(from.distanceTo(p) / 0.08)));
    for (let k = 1; k <= steps; k++) {
      _st.lerpVectors(from, p, k / steps);
      for (const it of items) {
        if (it.isEmber || !it.edges || !it.frozen) continue;
        if (it.mesh.position.distanceTo(_st) > it.edgeR + EMBER_ZAP_R + 0.05) continue;
        if (edgeDist(it, _st, _hit) < EMBER_ZAP_R) { now2.add(it); if (!touching.has(it) && !grace.has(it)) zap(it, _hit); }
      }
    }
    lastEmber.copy(p);
  }
  hadEmber = held;
  for (const g of [...grace]) if (!now2.has(g)) grace.delete(g);
  touching.clear(); for (const it of now2) touching.add(it);
}

function placeCamera(dt) {
  const fit = Math.max(top + 1.5, 7);
  camTargetY += ((fit * 0.46) - camTargetY) * Math.min(1, dt * 2);
  const vfov = cam.fov * Math.PI / 180, need = Math.max((fit * 0.62) / Math.tan(vfov / 2), (R + 1.6) / (Math.tan(vfov / 2) * cam.aspect));
  camDist += (need - camDist) * Math.min(1, dt * 2);
  const h = camTargetY + camDist * 0.28;
  cam.position.set(Math.sin(theta) * camDist, h, Math.cos(theta) * camDist); cam.lookAt(0, camTargetY, 0);
  sheet.position.set(0, fit / 2, 0); sheet.scale.set(R * 2 + 1.2, fit, 1); sheet.lookAt(cam.position.x, fit / 2, cam.position.z);
  sheet.material.opacity = phase === 'play' ? (tipOn ? 0.07 : 0.03) : 0;
}
const _up = new THREE.Vector3(), _side = new THREE.Vector3();
function drawTongs() {
  tongs.visible = tipOn;
  if (!tipOn) return;
  _side.setFromMatrixColumn(cam.matrixWorld, 0); _up.setFromMatrixColumn(cam.matrixWorld, 1);
  const g = (gripping ? (held ? 0.55 : 0.12) : 1) * Math.max(0.25, jaw);
  _side.setFromMatrixColumn(cam.matrixWorld, 0); _up.setFromMatrixColumn(cam.matrixWorld, 1); _sc.subVectors(cam.position, tip).normalize();
  const base = tip.clone().addScaledVector(_up, -2.6).addScaledVector(_sc, 1.2);
  const tl = tip.clone().addScaledVector(_side, -0.3 * g), tr = tip.clone().addScaledVector(_side, 0.3 * g);
  const bl = base.clone().addScaledVector(_side, -0.45), br = base.clone().addScaledVector(_side, 0.45);
  const ml = tl.clone().lerp(bl, 0.35).addScaledVector(_side, -0.12 * g), mr = tr.clone().lerp(br, 0.35).addScaledVector(_side, 0.12 * g);
  jawGeo.setPositions([bl.x, bl.y, bl.z, ml.x, ml.y, ml.z, ml.x, ml.y, ml.z, tl.x, tl.y, tl.z, br.x, br.y, br.z, mr.x, mr.y, mr.z, mr.x, mr.y, mr.z, tr.x, tr.y, tr.z]);
  tipDot.position.copy(tip);
  const z = touching.size > 0;
  jawCore.material.color.set(z ? 0xff4040 : 0xfff1cc); tipDot.material.color.set(z ? 0xff4040 : 0xffd27a);
}
function fx(dt) {
  const pulse = 0.5 + 0.5 * Math.sin(now * 5);
  for (const e of embers) {
    if (e.state === 'kept') {   // fly up and away to the tray
      e.fly += dt / 0.6; const k = Math.min(1, e.fly);
      e.mesh.position.lerpVectors(e.from, cam.position.clone().add(new THREE.Vector3(0, 3, 0)), k * k); e.mesh.scale.setScalar(1 - k * 0.8);
      if (k >= 1) e.mesh.visible = false; continue;
    }
    if (e.state === 'lost') continue;
    const reach = phase === 'play' && Math.abs(e.mesh.position.dot(_n)) < 0.4;   // on the reach plane: you can grip it
    e.mesh.userData.halo.material.opacity = (reach ? 0.32 : 0.16) + (reach ? 0.22 : 0.08) * pulse;
    e.mesh.userData.body.material.opacity = reach ? 0.32 : 0.2;
    e.mesh.scale.setScalar(reach || e.state === 'held' ? 1.12 + 0.06 * pulse : 1);
  }
  for (const it of items) if (it.flash > 0) {
    it.flash -= dt; const k = Math.max(0, it.flash / 0.3);
    it.mesh.userData.core.material.color.set(heat()).lerp(new THREE.Color(0xffffff), 0.35 + 0.65 * k);
  }
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]; s.life -= dt; const a = s.pts.geometry.attributes.position;
    for (let j = 0; j < s.v.length; j++) { s.v[j].y -= 9 * dt; a.setXYZ(j, a.getX(j) + s.v[j].x * dt, a.getY(j) + s.v[j].y * dt, a.getZ(j) + s.v[j].z * dt); }
    a.needsUpdate = true; s.pts.material.opacity = Math.max(0, s.life / 0.45);
    if (s.life <= 0) { scene.remove(s.pts); s.pts.geometry.dispose(); s.pts.material.dispose(); sparks.splice(i, 1); }
  }
}

// ---------- the screen around the game
function updateScore() { $('pts').textContent = score; }
function updateTray() {
  const t = $('tray'); t.innerHTML = '';
  const n = levelSpec(level).embers;
  for (let i = 0; i < n; i++) { const d = document.createElement('div'); d.className = 'em' + (i < kept ? ' kept' : i < kept + lost ? ' lost' : ''); t.appendChild(d); }
}
let msgTimer;
function message(big, small = '') { const m = $('msg'); m.innerHTML = big + (small ? '<small>' + small + '</small>' : ''); m.classList.add('on'); clearTimeout(msgTimer); msgTimer = setTimeout(() => m.classList.remove('on'), 1300); }
function hint(s) { $('hint').textContent = s; }
function pop(at, text, colour) {
  const v = at.clone().project(cam), el = document.createElement('div'); el.className = 'pop'; el.textContent = text; el.style.color = colour;
  el.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px'; document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'translate(-50%,-160%)'; el.style.opacity = 0; }); setTimeout(() => el.remove(), 850);
}

function showEnd(fell = false) {
  const rows = [];
  rows.push([T('Embers kept', 'Brasas salvadas') + ' ' + kept + '/' + embers.length, keptPts, 'plus']);
  if (zaps) rows.push([T('Zaps', 'Toques') + ' ' + zaps + ' × 30', ZAP_PTS * zaps, 'minus']);
  let bonus = 0;
  if (!fell && kept > 0 && zaps === 0) { rows.push([T('CLEAN HANDS', 'MANOS LIMPIAS'), CLEAN_HANDS, 'plus bonus']); bonus += CLEAN_HANDS; }
  if (!fell && kept > 0 && lost === 0) { rows.push([T('NOT ONE LOST', 'NI UNA PERDIDA'), NOT_ONE_LOST, 'plus bonus']); bonus += NOT_ONE_LOST; }
  const total = fell ? 0 : keptPts + ZAP_PTS * zaps + bonus;
  if (fell) rows.push([T('The tower fell: round lost', 'La torre cayó: ronda perdida'), -(keptPts + ZAP_PTS * zaps), 'minus']);
  $('endT').textContent = fell ? T('The tower fell', 'Se cayó la torre') : T('Level ' + level + ' done', 'Nivel ' + level + ' completo');
  $('totL').textContent = T('Total', 'Total'); $('tot').textContent = '0';
  const box = $('rows'); box.innerHTML = '';
  rows.forEach(([l, v, c], i) => {
    const d = document.createElement('div'); d.className = 'row ' + c; d.innerHTML = '<span>' + l + '</span><span>' + (v > 0 ? '+' : '') + v + '</span>'; box.appendChild(d);
    setTimeout(() => { d.classList.add('on'); play(c.includes('bonus') ? 'harp_G5' : 'rim_1', 1, 0.5); }, 350 + i * 380);
  });
  const key = 'artifire.best.' + level, best = +(localStorage.getItem(key) || 0), isBest = total > best;
  if (isBest) localStorage.setItem(key, total);
  setTimeout(() => {
    const t0 = performance.now(); (function count() { const k = Math.min(1, (performance.now() - t0) / 700); $('tot').textContent = Math.round(total * k); if (k < 1) requestAnimationFrame(count); })();
    $('best').textContent = isBest && total > 0 ? T('NEW BEST', 'NUEVO RÉCORD') : best ? T('best ', 'récord ') + best : '';
    if (isBest && total > 0) play('harp_G5', 1.5, 0.8);
  }, 350 + rows.length * 380);
  const nx = $('next'); nx.style.display = !fell && level < LEVELS ? '' : 'none';
  nx.textContent = T('Next level, hotter', 'Siguiente nivel, más caliente');
  $('again').textContent = fell ? T('Try again', 'Otra vez') : T('A new tower', 'Otra torre');
  $('home').textContent = T('Home', 'Inicio');
  $('end').classList.add('on');
}
$('next').onclick = () => { $('end').classList.remove('on'); startLevel(level + 1); };
$('again').onclick = () => { $('end').classList.remove('on'); startLevel(level); };
$('home').onclick = () => { if (history.length > 1) history.back(); else location.href = 'pieces.html?home=1'; };

function showHow() {
  $('howT').textContent = T('How to play', 'Cómo se juega');
  const steps = [
    ['◀ ▶', T('<em>Turn the tower</em> with the thumb of the hand that holds the phone. The arrows sit on that side.', '<em>Gira la torre</em> con el pulgar de la mano que sostiene el teléfono. Las flechas están de ese lado.')],
    ['1', T('<em>One finger</em> moves the tongs. They reach into the tower on the bright sheet facing you.', '<em>Un dedo</em> mueve las pinzas. Entran a la torre por la hoja brillante frente a ti.')],
    ['2', T('<em>Pinch two fingers</em> near an ember: it jumps into the tongs. Pull it out of the tower, slowly. Open your fingers and it falls.', '<em>Pellizca con dos dedos</em> cerca de una brasa: salta a las pinzas. Sácala de la torre, despacio. Si abres los dedos, se cae.')],
    ['⚡', T('Every glowing edge is <em>live</em>: touching one zaps you, −30. An ember that falls to the table is lost.', 'Cada borde brillante <em>tiene corriente</em>: si lo tocas, te da un toque, −30. Una brasa que cae a la mesa se pierde.')],
  ];
  $('howSteps').innerHTML = steps.map(([b, p]) => '<div class="step"><b>' + b + '</b><p>' + p + '</p></div>').join('');
  $('howGo').textContent = T('Play', 'A jugar');
  setHand(tongsHand, false);
  const ending = $('howEnd'); ending.textContent = T('End this level', 'Terminar este nivel'); ending.style.display = phase === 'play' && localStorage.getItem('artifire.how') ? '' : 'none';
  $('how').classList.add('on');
}
$('howEnd').onclick = () => { $('how').classList.remove('on'); if (phase === 'play') { for (const e of embers) if (e.state === 'in' || e.state === 'falling' || e.state === 'held') { if (e === held) held = null; e.state = 'lost'; lost++; e.mesh.setColour(0x3a4660); } updateTray(); phase = 'ending'; showEnd(); } };
$('howGo').onclick = () => { $('how').classList.remove('on'); localStorage.setItem('artifire.how', '1'); };
$('help').onclick = showHow;
$('handBtn').onclick = () => setHand(tongsHand === 'right' ? 'left' : 'right');
$('ptsLbl').textContent = T('POINTS', 'PUNTOS');

// ---------- go
await RAPIER.init();
startLevel(Math.max(1, Math.min(LEVELS, Q.get('level') | 0 || 1)));
requestAnimationFrame((t) => { last = t; frame(t); });
window.__game = { get phase() { return phase; }, get items() { return items; }, get embers() { return embers; }, get score() { return score; }, get zaps() { return zaps; }, get kept() { return kept; }, cam, setTheta: (v) => theta = v };

// ARtifire, the game (0.3.0). Founder, Nov 28 2026: "It's like a Jenga tower. The only difference is that the pieces
// are not just sticks: imagine the Tetris pieces being used to form a tower."
// - The tower: the cube family of pieces.js (the Tetris-like ones) packed into a solid 4 x 4 column, no gaps.
// - Embers sit in hollows in the tower's core. They only shine where there is a clear line from your eye to them: pull a
//   piece out and an ember behind it shows through the hole the piece left. Turn the tower and the hole faces away: hidden.
// - No tongs: touch a piece and slide your finger the way you think it comes out. Right way: it slides out. Wrong way: it
//   drags, zaps (-30) and shoves its neighbours. Every move moves the tower a little, wrong ones a lot ("moves and
//   wobbles are ok as you say"). The tower leans, standing still (never trembling); too much and it falls (real physics).
// - Founder, Nov 29: the embers had no reason to exist -> DROPPED. Pure Jenga: the score is how many pieces you pull
//   before the tower falls. The fire stays in the look: the wires warm from blue to white-hot as the count climbs.
//   (The ember code is still here, switched off with 0 embers, in case they come back with a reason.)
import * as THREE from 'three';
import * as RAPIER from './lib/rapier.mjs';
import { LineSegments2 } from './lib/LineSegments2.js';
import { LineSegmentsGeometry } from './lib/LineSegmentsGeometry.js';
import { LineMaterial } from './lib/LineMaterial.js';
import { PIECES, EMBER, makePiece, HEAT } from './pieces.js';

const A = window.Android, ES = (navigator.language || '').toLowerCase().startsWith('es');
const T = (en, es) => ES ? es : en;
const $ = (id) => document.getElementById(id);
const Q = new URLSearchParams(location.search);

// ---------- tuning (numbers get tuned in tests)
const W = 4;                                   // the tower is W x W cells wide
const ZAP_PTS = -30, EMBER_PTS = 100, CLEAN_HANDS = 300, NOT_ONE_LOST = 200, STEADY_HAND = 150;
const WOBBLE_MOVE = 0.5, WOBBLE_WRONG = 3, WOBBLE_PER_BLOCKER = 2, WOBBLE_DROP = 1;
const SWIPE_PX = 26;                           // slide this far to make the move
const TURN_SPEED = 1.5;
const levelSpec = (n) => ({ h: 10, embers: 0, maxWobble: 26, colour: HEAT[0] });
const PULLS_PER_HEAT = 6;   // every 6 pieces pulled, the wires burn one step hotter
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
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 200);
const RES = new THREE.Vector2(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
function wire(positions, colour, width, opacity = 1) {
  const g = new LineSegmentsGeometry(); g.setPositions(positions);
  return new LineSegments2(g, new LineMaterial({ color: colour, linewidth: width, transparent: true, opacity, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending, resolution: RES }));
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight); cam.aspect = innerWidth / innerHeight; cam.updateProjectionMatrix();
  RES.set(innerWidth * renderer.getPixelRatio(), innerHeight * renderer.getPixelRatio());
});
// the turntable
const table = new THREE.Group(); scene.add(table);
const disc = new THREE.Mesh(new THREE.CircleGeometry(4.6, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x07102a, depthWrite: false })); disc.renderOrder = -2; table.add(disc);
const rimPts = [], markPts = [];
for (let i = 0; i < 96; i++) { const a = i / 96 * Math.PI * 2, b = (i + 1) / 96 * Math.PI * 2; rimPts.push(4.6 * Math.cos(a), 0.01, 4.6 * Math.sin(a), 4.6 * Math.cos(b), 0.01, 4.6 * Math.sin(b)); }
for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, r0 = i % 6 ? 4.25 : 3.9; markPts.push(r0 * Math.cos(a), 0.01, r0 * Math.sin(a), 4.5 * Math.cos(a), 0.01, 4.5 * Math.sin(a)); }
const rim = wire(rimPts, 0x39c8ff, 3, 0.9), marks = wire(markPts, 0x39c8ff, 2.5, 0.55); table.add(rim, marks);

// the tower lives in one group: it leans as a whole when the wobble grows (standing still, never trembling)
const tower = new THREE.Group(); scene.add(tower);

// sparks
const sparks = [];
function spark(at, colour) {
  const n = 24, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3), v = [];
  for (let i = 0; i < n; i++) { p.set([at.x, at.y, at.z], i * 3); v.push(new THREE.Vector3().randomDirection().multiplyScalar(2 + Math.random() * 4)); }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  const m = new THREE.PointsMaterial({ size: 0.13, color: new THREE.Color(colour).lerp(new THREE.Color(0xffffff), 0.5), transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
  const pts = new THREE.Points(g, m); pts.renderOrder = 30; scene.add(pts); sparks.push({ pts, v, life: 0.45 });
}

// ---------- the tower's pieces: the cube family in every turn they can take (+ small fillers to close the last gaps)
const BLOCKS = PIECES.filter(p => p.kind === 'cubes');
const FILLERS = [
  { id: 'trio', en: 'Trio', es: 'Trío', kind: 'cubes', cells: [[0,0,0],[1,0,0],[2,0,0]] },
  { id: 'bend', en: 'Bend', es: 'Codo', kind: 'cubes', cells: [[0,0,0],[1,0,0],[0,1,0]] },
  { id: 'duo',  en: 'Duo',  es: 'Dúo',  kind: 'cubes', cells: [[0,0,0],[1,0,0]] },
  { id: 'bit',  en: 'Bit',  es: 'Pieza', kind: 'cubes', cells: [[0,0,0]] },
];
function turnsOf(cells) {   // all the distinct 3D turns of a set of cubes (up to 24)
  const rx = ([x, y, z]) => [x, -z, y], ry = ([x, y, z]) => [z, y, -x], seen = new Map();
  const norm = (cs) => { const m = [0, 1, 2].map(k => Math.min(...cs.map(c => c[k]))); const n = cs.map(c => c.map((v, k) => v - m[k])).sort((a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2]); return n; };
  let frontier = [cells];
  while (frontier.length) {
    const next = [];
    for (const cs of frontier) { const n = norm(cs), key = JSON.stringify(n); if (seen.has(key)) continue; seen.set(key, n); next.push(cs.map(rx), cs.map(ry)); }
    frontier = next;
  }
  return [...seen.values()];
}
const TURNS = new Map([...BLOCKS, ...FILLERS].map(p => [p.id, turnsOf(p.cells)]));

// grid: index of a cell; -1 empty, -2 ember, >=0 a piece
let H = 10;
const idx = (x, y, z) => (y * W + z) * W + x;
const inside = (x, y, z) => x >= 0 && x < W && z >= 0 && z < W && y >= 0 && y < H;
// a cell's middle in tower space (the tower stands centred on the table)
const cellPos = (x, y, z, out = new THREE.Vector3()) => out.set(x - (W - 1) / 2, y + 0.5, z - (W - 1) / 2);

function buildTower(r, emberCount) {
  const grid = new Int16Array(W * W * H).fill(-1), pieces = [], emberCells = [];
  // embers first: in the core (never on the outside), spread through the height
  const core = []; for (let y = 1; y < H - 1; y++) for (let z = 1; z < W - 1; z++) for (let x = 1; x < W - 1; x++) core.push([x, y, z]);
  for (let i = core.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [core[i], core[j]] = [core[j], core[i]]; }
  for (const c of core) {
    if (emberCells.length >= emberCount) break;
    if (emberCells.some(e => Math.abs(e[1] - c[1]) < 2)) continue;   // never two on the same floor or right above each other
    emberCells.push(c); grid[idx(...c)] = -2;
  }
  // then fill every other cell, bottom up, with a random piece in a random turn that fits
  const shuffled = (a) => { const b = a.slice(); for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  for (let y = 0; y < H; y++) for (let z = 0; z < W; z++) for (let x = 0; x < W; x++) {
    if (grid[idx(x, y, z)] !== -1) continue;
    let placed = null;
    for (const list of [shuffled(BLOCKS), FILLERS]) {
      for (const p of list) {
        for (const turn of shuffled(TURNS.get(p.id))) {
          for (const a of turn) {   // put this cube of the piece on the empty cell
            const cells = turn.map(c => [c[0] - a[0] + x, c[1] - a[1] + y, c[2] - a[2] + z]);
            if (cells.every(c => inside(...c) && grid[idx(...c)] === -1)) { placed = { p, cells }; break; }
          }
          if (placed) break;
        }
        if (placed) break;
      }
      if (placed) break;
    }
    const id = pieces.length; pieces.push(placed);
    for (const c of placed.cells) grid[idx(...c)] = id;
  }
  return { grid, pieces, emberCells };
}

// ---------- the game state
let world = null, grid, pieces = [], embers = [], phase = 'build', level = 1, seed = 1;
let theta = 0.65, turnDir = 0, camY = 5, camDist = 18, buildT = 0, now = 0;
let pulled = 0, heatStage = 0, score = 0, zaps = 0, kept = 0, lost = 0, streak = 1, keptPts = 0, moves = 0, wrongMoves = 0, wobble = 0, maxWobble = 20, leanDir = 0;
let selected = null, anim = [];   // running animations: { t, dur, step(k), done() }
const heat = () => HEAT[heatStage];
function setHeatCss() { document.documentElement.style.setProperty('--heat', '#' + heat().toString(16).padStart(6, '0')); }

// the hidden-ember trick: every piece also writes an invisible "depth" copy of itself first. Embers are drawn after that
// and only where no piece is in front of them, so they show only through holes. The glass and wires are depth-tested too:
// you see the pieces facing you, and through a hole the pieces inside it (an X-ray of all 40 pieces was a white blur).
// (pushed back a hair so the wires lying on a piece's own faces still pass the depth test)
const occluderMat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 });

function clearLevel() {
  for (const pc of pieces) if (pc.mesh) { pc.mesh.removeFromParent(); }
  for (const e of embers) e.mesh.removeFromParent();
  pieces = []; embers = []; anim = []; selected = null; falling = null;
  if (world) world.free(); world = null;
  tower.quaternion.identity(); tower.position.set(0, 0, 0);
}

function startLevel(n, newSeed = true) {
  clearLevel(); level = n; if (newSeed) seed = (Q.get('seed') | 0) || (Date.now() & 0xffffff);
  const spec = levelSpec(n); H = spec.h; maxWobble = spec.maxWobble;
  pulled = 0; heatStage = 0; score = 0; zaps = 0; kept = 0; lost = 0; streak = 1; keptPts = 0; moves = 0; wrongMoves = 0; wobble = 0; phase = 'build'; buildT = 0;
  const r = rng(seed); leanDir = r() * Math.PI * 2;
  setHeatCss(); rim.material.color.set(heat()); marks.material.color.set(heat());
  $('lvlName').textContent = 'ARTIFIRE'; $('lvlSub').textContent = T('the tower falls into place…', 'la torre cae en su lugar…');
  const built = buildTower(r, spec.embers); grid = built.grid;
  const base = new THREE.Color(heat());
  pieces = built.pieces.map((pl, id) => {
    const min = [0, 1, 2].map(k => Math.min(...pl.cells.map(c => c[k]))), max = [0, 1, 2].map(k => Math.max(...pl.cells.map(c => c[k])));
    const local = pl.cells.map(c => c.map((v, k) => v - min[k]));
    const shape = { id: pl.p.id + '@' + JSON.stringify(local), kind: 'cubes', cells: local };
    const tint = base.clone().lerp(new THREE.Color(0xffffff), 0.08 + 0.22 * r()).getHex();   // neighbours tell apart a little
    const mesh = makePiece(shape, tint, { res: RES, body: 0.12 });
    for (const k of ['body', 'halo', 'core']) { mesh.userData[k].material.depthTest = true; mesh.userData[k].renderOrder = 2; }
    const occ = new THREE.Mesh(mesh.userData.body.geometry, occluderMat); occ.renderOrder = -1; occ.userData.piece = id; mesh.add(occ);
    const home = cellPos((min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2);
    mesh.position.copy(home); mesh.position.y += 12; mesh.visible = false; tower.add(mesh);
    return { id, p: pl.p, cells: pl.cells, mesh, occ, tint, home, push: new THREE.Vector3(), out: false, lowest: min[1] };
  });
  embers = built.emberCells.map(c => {
    const mesh = makePiece(EMBER, 0xff6a10, { res: RES, body: 0.55, halo: 16, core: 4 });
    mesh.userData.core.material.color.set(0xffc080); mesh.userData.halo.material.color.set(0xff5a00);
    for (const k of ['body', 'halo', 'core']) { const m = mesh.userData[k].material; m.blending = THREE.NormalBlending; m.depthTest = true; mesh.userData[k].renderOrder = 0; }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xff7a1a, transparent: true, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.setScalar(1.6); glow.renderOrder = 1; mesh.add(glow);
    const home = cellPos(...c); mesh.position.copy(home); mesh.position.y += 12; mesh.visible = false; tower.add(mesh);
    return { cell: c.slice(), mesh, glow, home, state: 'in', seen: false, shine: 0, vis: false };
  });
  // the falling-in order: floor by floor; within a floor, the pieces whose lowest cube is lower first
  buildOrder = [...pieces.map(pc => ({ y: pc.lowest, pc })), ...embers.map(e => ({ y: e.cell[1] - 0.01, e }))].sort((a, b) => a.y - b.y);
  updateScore(); updateWobble(); hint('');
  play('timpani_1', 1, 0.7);
}
let buildOrder = [], falling = null;
const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.3, 'rgba(255,160,60,.6)'); gr.addColorStop(1, 'rgba(255,90,0,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();

// ---------- moves
const DIRS = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]];   // out sideways, or lift up (never down into the table)
// can this piece slide out along d? Returns the pieces (and embers, as -2) in the way.
function blockersOf(pc, d) {
  const bl = new Set();
  for (const c of pc.cells) {
    let [x, y, z] = c;
    for (;;) {
      x += d[0]; y += d[1]; z += d[2];
      if (!inside(x, y, z)) break;
      const v = grid[idx(x, y, z)];
      if (v === pc.id || v === -1) continue;
      bl.add(v); break;
    }
  }
  return bl;
}
// which way did the finger go? The tower direction whose picture on screen points the same way.
const _p0 = new THREE.Vector3(), _p1 = new THREE.Vector3();
function dirFromSwipe(pc, dx, dy) {
  const len = Math.hypot(dx, dy), ux = dx / len, uy = dy / len;
  pc.mesh.getWorldPosition(_p0); const s0 = _p0.clone().project(cam);
  let best = null, bs = -2;
  for (const d of DIRS) {
    _p1.set(...d).applyQuaternion(tower.quaternion).add(_p0).project(cam);
    const sx = (_p1.x - s0.x) * innerWidth / 2, sy = -(_p1.y - s0.y) * innerHeight / 2, sl = Math.hypot(sx, sy);
    if (sl < 14) continue;   // points straight at you or away: can't be swiped
    const sc = (sx * ux + sy * uy) / sl;
    if (sc > bs) { bs = sc; best = d; }
  }
  return bs > 0.45 ? best : null;
}
function tryMove(pc, d) {
  moves++;
  const bl = blockersOf(pc, d);
  if (!bl.size) {
    slideOut(pc, d); pulled++; score = pulled; updateScore();
    pop(pc.mesh.getWorldPosition(new THREE.Vector3()), '+1', '#3dff9a');
    const st = Math.min(HEAT.length - 1, Math.floor(pulled / PULLS_PER_HEAT));
    if (st !== heatStage) { heatStage = st; reheat(); message(T('Hotter!', '¡Más caliente!'), pulled + T(' pieces', ' piezas')); play('harp_G5', 0.9 + 0.08 * st, 0.6); }
    addWobble(WOBBLE_MOVE); return true;
  }
  // wrong way: it drags, zaps, and shoves what is in the way a little out of line
  wrongMoves++;
  zaps++;
  const at = pc.mesh.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(...d).applyQuaternion(tower.quaternion).multiplyScalar(0.6));
  spark(at, heat()); zapSound(); buzz(45); flash();
  const dv = new THREE.Vector3(...d);
  for (const b of bl) if (b >= 0) { const o = pieces[b]; o.push.addScaledVector(dv, 0.05); o.push.clampLength(0, 0.22); o.flash = 0.35; placePiece(o); }
  const start = pc.mesh.position.clone();
  anim.push({ t: 0, dur: 0.32, step: (k) => pc.mesh.position.copy(start).addScaledVector(dv, 0.22 * Math.sin(k * Math.PI)), done: () => placePiece(pc) });
  message(T('Stuck!', '¡Atorada!'), T('try another way', 'prueba otro lado'));
  addWobble(WOBBLE_WRONG + WOBBLE_PER_BLOCKER * Math.min(3, bl.size));
  return false;
}
function slideOut(pc, d) {
  if (pieces.filter(q => !q.out).length === 1) setTimeout(() => { if (phase === 'play') { phase = 'ending'; message(T('Every piece!', '¡Todas las piezas!')); setTimeout(() => showEnd(false), 1200); } }, 600);
  for (const c of pc.cells) grid[idx(...c)] = -1;
  pc.out = true; if (selected === pc) selected = null;
  const dv = new THREE.Vector3(...d), start = pc.mesh.position.clone();
  play('rim_1', 0.7, 0.55); play('strings_D4', 1.5, 0.18); buzz(12);
  anim.push({ t: 0, dur: 0.55, step: (k) => { pc.mesh.position.copy(start).addScaledVector(dv, 6 * k * k); setOpacity(pc, 1 - k); }, done: () => { pc.mesh.visible = false; } });
  settle();
  hint('');
}
// pieces left with nothing under them drop down (Jenga: what you take away can let others fall)
function supported(cells, self) {
  return cells.some(([x, y, z]) => y === 0 || (grid[idx(x, y - 1, z)] !== -1 && grid[idx(x, y - 1, z)] !== self));
}
function settle() {
  let changed = true, guard = 0;
  while (changed && guard++ < 200) {
    changed = false;
    for (const pc of pieces) {
      if (pc.out || supported(pc.cells, pc.id)) continue;
      for (const c of pc.cells) grid[idx(...c)] = -1;
      for (const c of pc.cells) c[1]--;
      for (const c of pc.cells) grid[idx(...c)] = pc.id;
      pc.home.y -= 1; pc.dropped = (pc.dropped || 0) + 1; changed = true;
    }
    for (const e of embers) {
      if (e.state !== 'in') continue;
      const [x, y, z] = e.cell;
      if (y > 0 && grid[idx(x, y - 1, z)] === -1) { grid[idx(x, y, z)] = -1; e.cell[1]--; grid[idx(x, y - 1, z)] = -2; e.home.y -= 1; changed = true; }
    }
  }
  let drops = 0;
  for (const pc of pieces) if (pc.dropped) {
    drops++; const from = pc.mesh.position.clone(), n = pc.dropped; pc.dropped = 0;
    anim.push({ t: 0, dur: 0.18 + 0.06 * n, step: (k) => { pc.mesh.position.lerpVectors(from, homeOf(pc), k * k); }, done: () => placePiece(pc) });
  }
  for (const e of embers) if (e.state === 'in' && e.mesh.position.distanceTo(e.home) > 0.01) { const from = e.mesh.position.clone(); anim.push({ t: 0, dur: 0.25, step: (k) => e.mesh.position.lerpVectors(from, e.home, k * k), done: () => {} }); }
  if (drops) { setTimeout(() => { play('timpani_1', 1.6, 0.35); buzz(30); }, 200); addWobble(Math.min(3, WOBBLE_DROP * drops)); }   // one pull can cost at most +3 in drops
}
const homeOf = (pc) => pc.home.clone().add(pc.push);
function placePiece(pc) { if (!pc.out) pc.mesh.position.copy(homeOf(pc)); }
function setOpacity(pc, k) { const u = pc.mesh.userData; u.body.material.opacity = 0.12 * k; u.halo.material.opacity = 0.22 * k; u.core.material.opacity = k; }

function reheat() {   // the whole tower burns one step hotter
  const base = new THREE.Color(heat());
  for (const pc of pieces) { pc.tint = base.clone().lerp(new THREE.Color(0xffffff), 0.08 + 0.22 * ((pc.id * 0.618) % 1)).getHex(); if (!pc.out) pc.mesh.setColour(pc.tint); }
  setHeatCss(); rim.material.color.set(heat()); marks.material.color.set(heat());
}
function addWobble(n) {
  wobble += n; updateWobble();
  if (wobble >= maxWobble && phase === 'play') collapse();
}
function updateWobble() {
  const k = Math.min(1, wobble / maxWobble);
  $('wob').style.width = (k * 100) + '%';
  $('wob').style.background = k < 0.5 ? 'var(--heat)' : k < 0.8 ? '#ffb02e' : '#ff4a3a';
}

// ---------- embers: seen only through holes
const _ray = new THREE.Raycaster(), _ep = new THREE.Vector3(), _dir = new THREE.Vector3();
function emberVisible(e) {
  e.mesh.getWorldPosition(_ep); _dir.subVectors(_ep, cam.position); const dist = _dir.length(); _dir.normalize();
  _ray.set(cam.position, _dir); _ray.far = dist - 0.25;
  const occ = pieces.filter(pc => !pc.out && pc.mesh.visible).map(pc => pc.occ);
  return _ray.intersectObjects(occ, false).length === 0;
}
function collect(e) {
  e.state = 'kept'; kept++; grid[idx(...e.cell)] = -1;
  const pts = EMBER_PTS * streak; score += pts; keptPts += pts; updateScore(); updateTray();
  const at = e.mesh.getWorldPosition(new THREE.Vector3());
  pop(at, '+' + pts + (streak > 1 ? '  x' + streak : ''), '#3dff9a');
  play('harp_G4', 1, 0.9); setTimeout(() => play('harp_G5', 1 + 0.06 * (streak - 1), 0.7), 110); buzz(25);
  streak++;
  scene.attach(e.mesh); const from = e.mesh.position.clone();
  anim.push({ t: 0, dur: 0.6, step: (k) => { e.mesh.position.lerpVectors(from, cam.position.clone().add(new THREE.Vector3(0, 2, 0)), k * k); e.mesh.scale.setScalar(1 - 0.8 * k); }, done: () => { e.mesh.visible = false; } });
  message(T('Ember saved!', '¡Brasa salvada!'));
  settle();
  if (phase === 'play' && embers.every(x => x.state !== 'in')) { phase = 'ending'; setTimeout(() => showEnd(false), 1300); }
}

// ---------- the fall: real physics takes over when the wobble is too much
function collapse() {
  phase = 'falling'; select(null);
  message(T('The tower is falling!', '¡Se cae la torre!')); play('timpani_1', 0.6, 1); buzz(220);
  world = new RAPIER.World({ x: 0, y: -18, z: 0 });
  world.createCollider(RAPIER.ColliderDesc.cuboid(30, 0.5, 30).setTranslation(0, -0.5, 0).setFriction(0.8));
  const lean = new THREE.Vector3(Math.cos(leanDir), 0, Math.sin(leanDir)), bodies = [];
  for (const pc of pieces) {
    if (pc.out) continue;
    scene.attach(pc.mesh);
    const q = pc.mesh.quaternion, p = pc.mesh.position, v = 0.4 + p.y * 0.12;
    const b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(q).setLinvel(lean.x * v, 0, lean.z * v));
    const min = [0, 1, 2].map(k => Math.min(...pc.cells.map(c => c[k]))), max = [0, 1, 2].map(k => Math.max(...pc.cells.map(c => c[k])));
    for (const c of pc.cells) world.createCollider(RAPIER.ColliderDesc.cuboid(0.48, 0.48, 0.48).setTranslation(c[0] - (min[0] + max[0]) / 2, c[1] - (min[1] + max[1]) / 2, c[2] - (min[2] + max[2]) / 2).setFriction(0.7).setRestitution(0.1), b);
    bodies.push([b, pc.mesh]);
  }
  for (const e of embers) if (e.state === 'in') {
    e.state = 'lost'; lost++; scene.attach(e.mesh);
    const p = e.mesh.position, b = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z));
    world.createCollider(RAPIER.ColliderDesc.ball(EMBER.r), b); bodies.push([b, e.mesh]);
  }
  updateTray(); falling = bodies;
  setTimeout(() => showEnd(true), 2600);
}

// ---------- input: arrows turn; touch a piece and slide; tap a shining ember; drag empty space to turn
for (const [id, dir] of [['left', -1], ['right', 1]]) {
  const b = $(id);
  b.addEventListener('pointerdown', (e) => { e.stopPropagation(); b.setPointerCapture(e.pointerId); turnDir = dir; b.classList.add('on'); play('rim_1', dir > 0 ? 1.1 : 0.95, 0.3); });
  const off = () => { if (turnDir === dir) turnDir = 0; b.classList.remove('on'); };
  b.addEventListener('pointerup', off); b.addEventListener('pointercancel', off); b.addEventListener('lostpointercapture', off);
}
// the arrows sit by the thumb of the hand that holds the phone: away from the hand that pulls the pieces.
// Chosen in "How to play"; also switches by itself when 4 of the last 5 piece-touches start clearly on the other side.
let pullHand = localStorage.getItem('artifire.hand') || 'right';
const handStarts = [];
function setHand(h, save = true) {
  pullHand = h; document.body.classList.toggle('arrows-left', h === 'right'); document.body.classList.toggle('arrows-right', h === 'left');
  if (save) localStorage.setItem('artifire.hand', h);
  $('handBtn').textContent = T('Pulling hand: ', 'Mano que jala: ') + (h === 'right' ? T('RIGHT', 'DERECHA') : T('LEFT', 'IZQUIERDA'));
}
function noteHand(x) {
  handStarts.push(x / innerWidth); if (handStarts.length > 5) handStarts.shift();
  if (handStarts.length < 5) return;
  const r = handStarts.filter(v => v > 0.62).length, l = handStarts.filter(v => v < 0.38).length;
  if (r >= 4 && pullHand !== 'right') { setHand('right'); handStarts.length = 0; }
  else if (l >= 4 && pullHand !== 'left') { setHand('left'); handStarts.length = 0; }
}
setHand(pullHand, false);

const cv = renderer.domElement, _ndc = new THREE.Vector2();
let touch = null;   // { id, x, y, pc, turning, lastX }
function pickAt(x, y) {
  // a shining ember first (generous: within 40 px on screen)
  for (const e of embers) if (e.state === 'in' && e.shine > 0.5) {
    const v = e.mesh.getWorldPosition(new THREE.Vector3()).project(cam);
    if (Math.hypot((v.x + 1) / 2 * innerWidth - x, (1 - v.y) / 2 * innerHeight - y) < 40) return { ember: e };
  }
  _ndc.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); _ray.setFromCamera(_ndc, cam); _ray.far = 200;
  const hit = _ray.intersectObjects(pieces.filter(pc => !pc.out).map(pc => pc.occ), false)[0];
  return hit ? { pc: pieces[hit.object.userData.piece] } : {};
}
cv.addEventListener('pointerdown', (e) => {
  if (touch || phase !== 'play') return;
  const hit = pickAt(e.clientX, e.clientY);
  if (hit.ember) { collect(hit.ember); return; }
  touch = { id: e.pointerId, x: e.clientX, y: e.clientY, pc: hit.pc || null, turning: !hit.pc, lastX: e.clientX };
  if (hit.pc) { select(hit.pc); noteHand(e.clientX); play('rim_1', 1.3, 0.2); }
});
cv.addEventListener('pointermove', (e) => {
  if (!touch || e.pointerId !== touch.id || phase !== 'play') return;
  if (touch.turning) { theta -= (e.clientX - touch.lastX) * 0.009; touch.lastX = e.clientX; return; }
  const dx = e.clientX - touch.x, dy = e.clientY - touch.y;
  if (touch.pc && Math.hypot(dx, dy) > SWIPE_PX) {
    const pc = touch.pc; touch.pc = null; select(null);
    const d = dirFromSwipe(pc, dx, dy);
    if (d) tryMove(pc, d); else message(T('Slide along the tower', 'Desliza a lo largo de la torre'));
  }
});
const up = (e) => { if (touch && e.pointerId === touch.id) { touch = null; if (selected) setTimeout(() => { if (!touch) select(null); }, 500); } };
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
function select(pc) {
  if (selected && !selected.out) { const u = selected.mesh.userData; u.core.material.color.set(selected.tint).lerp(new THREE.Color(0xffffff), 0.35); u.halo.material.opacity = 0.22; u.body.material.opacity = 0.12; }
  selected = pc;
  if (pc) { const u = pc.mesh.userData; u.core.material.color.set(0xffffff); u.halo.material.opacity = 0.5; u.body.material.opacity = 0.22; }
}

// ---------- the loop
let last = performance.now();
const _leanAxis = new THREE.Vector3(), _leanQ = new THREE.Quaternion();
function frame(t) {
  const dt = Math.min(0.05, (t - last) / 1000); last = t; now += dt;
  if (phase === 'build') buildStep(dt);
  theta += turnDir * TURN_SPEED * dt;
  for (let i = anim.length - 1; i >= 0; i--) { const a = anim[i]; a.t += dt; const k = Math.min(1, a.t / a.dur); a.step(k); if (k >= 1) { anim.splice(i, 1); a.done(); } }
  // the lean: grows with the wobble, slowly and smoothly (a tower that is about to go, never a tremble)
  if (!falling) {
    const lk = Math.pow(Math.min(1, wobble / maxWobble), 1.6) * 0.14;
    _leanAxis.set(Math.sin(leanDir), 0, -Math.cos(leanDir)); _leanQ.setFromAxisAngle(_leanAxis, lk);
    tower.quaternion.slerp(_leanQ, Math.min(1, dt * 3));
  }
  if (falling && world) { world.step(); for (const [b, m] of falling) { const p = b.translation(), q = b.rotation(); m.position.set(p.x, p.y, p.z); m.quaternion.set(q.x, q.y, q.z, q.w); } }
  placeCamera(dt); fx(dt);
  renderer.render(scene, cam);
  requestAnimationFrame(frame);
}
let buildClock = 0;
function buildStep(dt) {
  buildT += dt; buildClock -= dt;
  while (buildOrder.length && buildClock <= 0) {
    const it = buildOrder.shift(), o = it.pc || it.e, from = o.home.clone().setY(o.home.y + 9);
    o.mesh.visible = true; o.mesh.position.copy(from);
    anim.push({ t: 0, dur: 0.38, step: (k) => o.mesh.position.lerpVectors(from, o.home, k * k), done: () => { o.mesh.position.copy(o.home); if (it.e) play('harp_G5', 0.5, 0.25); } });
    if (it.pc && it.pc.id % 4 === 0) setTimeout(() => play('rim_1', 0.6 + Math.random() * 0.2, 0.18), 380);
    buildClock += it.e ? 0.3 : 0.075;
  }
  if (!buildOrder.length && !anim.length) {
    phase = 'play'; play('timpani_1', 1.2, 0.6);
    $('lvlSub').textContent = T('pull pieces, keep it standing', 'saca piezas sin tirarla');
    hint(T('Touch a piece and slide it out', 'Toca una pieza y deslízala hacia fuera'));
    if (!localStorage.getItem('artifire.how4')) showHow();
  }
}
function placeCamera(dt) {
  const vfov = cam.fov * Math.PI / 180, h = H + 1.2;
  const need = Math.max((h * 0.6) / Math.tan(vfov / 2), (W * 0.9 + 1.5) / (Math.tan(vfov / 2) * cam.aspect));
  camDist += (need - camDist) * Math.min(1, dt * 2); camY += (h * 0.45 - camY) * Math.min(1, dt * 2);
  cam.position.set(Math.sin(theta) * camDist, camY + camDist * 0.3, Math.cos(theta) * camDist); cam.lookAt(0, camY, 0);
}
let visClock = 0;
function fx(dt) {
  const pulse = 0.5 + 0.5 * Math.sin(now * 5);
  visClock -= dt;
  if (phase === 'play' && visClock <= 0) {
    visClock = 0.12;
    for (const e of embers) if (e.state === 'in') {
      e.vis = emberVisible(e);
      if (e.vis && !e.seen) { e.seen = true; play('harp_G5', 1.25, 0.6); message(T('An ember!', '¡Una brasa!'), T('tap it to save it', 'tócala para salvarla')); }
    }
  }
  for (const e of embers) {
    if (e.state !== 'in') continue;
    e.shine += ((e.vis ? 1 : 0) - e.shine) * Math.min(1, dt * 6);
    e.glow.material.opacity = e.shine * (0.55 + 0.35 * pulse);
    e.mesh.userData.halo.material.opacity = 0.3 + 0.4 * e.shine * pulse;
    e.mesh.scale.setScalar(1 + 0.12 * e.shine * pulse);
  }
  for (const pc of pieces) if (pc.flash > 0) {
    pc.flash -= dt; const k = Math.max(0, pc.flash / 0.35);
    pc.mesh.userData.core.material.color.set(pc.tint).lerp(new THREE.Color(0xff4a3a), k);
  }
  for (let i = sparks.length - 1; i >= 0; i--) {
    const s = sparks[i]; s.life -= dt; const a = s.pts.geometry.attributes.position;
    for (let j = 0; j < s.v.length; j++) { s.v[j].y -= 9 * dt; a.setXYZ(j, a.getX(j) + s.v[j].x * dt, a.getY(j) + s.v[j].y * dt, a.getZ(j) + s.v[j].z * dt); }
    a.needsUpdate = true; s.pts.material.opacity = Math.max(0, s.life / 0.45);
    if (s.life <= 0) { scene.remove(s.pts); s.pts.geometry.dispose(); s.pts.material.dispose(); sparks.splice(i, 1); }
  }
}

// ---------- the screen around the game
function updateScore() { $('pts').textContent = pulled; }
function updateTray() {
  const t = $('tray'); t.innerHTML = '';
  for (let i = 0; i < embers.length; i++) { const d = document.createElement('div'); d.className = 'em' + (i < kept ? ' kept' : i < kept + lost ? ' lost' : ''); t.appendChild(d); }
}
let msgTimer;
function message(big, small = '') { const m = $('msg'); m.innerHTML = big + (small ? '<small>' + small + '</small>' : ''); m.classList.add('on'); clearTimeout(msgTimer); msgTimer = setTimeout(() => m.classList.remove('on'), 1300); }
function hint(s) { $('hint').textContent = s; }
function flash() { const f = $('flash'); f.style.opacity = 0.55; setTimeout(() => f.style.opacity = 0, 90); }
function pop(at, text, colour) {
  const v = at.clone().project(cam), el = document.createElement('div'); el.className = 'pop'; el.textContent = text; el.style.color = colour;
  el.style.left = ((v.x + 1) / 2 * innerWidth) + 'px'; el.style.top = ((1 - v.y) / 2 * innerHeight) + 'px'; document.body.appendChild(el);
  requestAnimationFrame(() => { el.style.transform = 'translate(-50%,-160%)'; el.style.opacity = 0; }); setTimeout(() => el.remove(), 850);
}

function showEnd(fell) {
  const rows = [[T('Pieces pulled', 'Piezas sacadas'), pulled, 'plus'], [T('Wrong moves', 'Movidas chuecas'), wrongMoves, 'minus']];
  $('endT').textContent = fell ? T('The tower fell', 'Se cayó la torre') : T('Round over', 'Ronda terminada');
  $('totL').textContent = T('Score', 'Puntos'); $('tot').textContent = '0';
  const box = $('rows'); box.innerHTML = '';
  rows.forEach(([l, v, c], i) => {
    const d = document.createElement('div'); d.className = 'row ' + c; d.innerHTML = '<span>' + l + '</span><span>' + v + '</span>'; box.appendChild(d);
    setTimeout(() => { d.classList.add('on'); play('rim_1', 1, 0.5); }, 350 + i * 380);
  });
  const key = 'artifire.jenga.best', best = +(localStorage.getItem(key) || 0), isBest = pulled > best;
  if (isBest) localStorage.setItem(key, pulled);
  setTimeout(() => {
    const t0 = performance.now(); (function count() { const k = Math.min(1, (performance.now() - t0) / 700); $('tot').textContent = Math.round(pulled * k); if (k < 1) requestAnimationFrame(count); })();
    $('best').textContent = isBest && pulled > 0 ? T('NEW BEST', 'NUEVO RÉCORD') : best ? T('best ', 'récord ') + best : '';
    if (isBest && pulled > 0) play('harp_G5', 1.5, 0.8);
  }, 350 + rows.length * 380);
  $('next').style.display = 'none';
  $('again').textContent = T('A new tower', 'Otra torre'); $('again').classList.remove('sec');
  $('home').textContent = T('Home', 'Inicio');
  $('end').classList.add('on');
}
$('next').onclick = () => { $('end').classList.remove('on'); startLevel(level + 1); };
$('again').onclick = () => { $('end').classList.remove('on'); startLevel(level); };
$('home').onclick = () => { if (history.length > 1) history.back(); else location.href = 'pieces.html?home=1'; };

function showHow() {
  $('howT').textContent = T('How to play', 'Cómo se juega');
  const steps = [
    ['◀ ▶', T('<em>Turn the tower</em> with the thumb of the hand that holds the phone (or drag empty space).', '<em>Gira la torre</em> con el pulgar de la mano que sostiene el teléfono (o arrastra en un espacio vacío).')],
    ['☝', T('<em>Touch a piece and slide your finger</em> the way you think it comes out. Right way: it slides out.', '<em>Toca una pieza y desliza el dedo</em> hacia donde crees que sale. Si es por ahí, sale.')],
    ['⚡', T('Wrong way: it gets <em>stuck</em>, zaps and shoves the tower. Every move makes it lean a little more, wrong ones a lot. Too much and it <em>falls</em>.', 'Si no: se <em>atora</em>, da un toque y empuja la torre. Cada movida la inclina un poco, las chuecas mucho. Demasiado y se <em>cae</em>.')],
    ['🔥', T('Every piece you pull is <em>one point</em>, and the tower burns hotter. <em>How many before it falls?</em>', 'Cada pieza que sacas es <em>un punto</em>, y la torre arde más. <em>¿Cuántas antes de que se caiga?</em>')],
  ];
  $('howSteps').innerHTML = steps.map(([b, p]) => '<div class="step"><b>' + b + '</b><p>' + p + '</p></div>').join('');
  $('howGo').textContent = T('Play', 'A jugar');
  setHand(pullHand, false);
  const ending = $('howEnd'); ending.textContent = T('End this round', 'Terminar esta ronda'); ending.style.display = phase === 'play' && localStorage.getItem('artifire.how4') ? '' : 'none';
  $('how').classList.add('on');
}
$('howGo').onclick = () => { $('how').classList.remove('on'); localStorage.setItem('artifire.how4', '1'); };
$('howEnd').onclick = () => { $('how').classList.remove('on'); if (phase === 'play') { phase = 'ending'; showEnd(false); } };
$('help').onclick = showHow;
$('handBtn').onclick = () => setHand(pullHand === 'right' ? 'left' : 'right');
$('ptsLbl').textContent = T('PIECES', 'PIEZAS');

// ---------- go
await RAPIER.init();
startLevel(Math.max(1, Math.min(LEVELS, Q.get('level') | 0 || 1)));
requestAnimationFrame((t) => { last = t; frame(t); });
window.__game = { get phase() { return phase; }, get pieces() { return pieces; }, get embers() { return embers; }, get score() { return score; }, get wobble() { return wobble; }, get moves() { return moves; }, cam, tower, blockersOf, tryMove, DIRS, setTheta: (v) => theta = v, emberVisible };

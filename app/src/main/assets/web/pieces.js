// ARtifire pieces: the one catalogue of shapes. The opening, the Lab's piece sheet and the game all build from here.
// Units: 1 = one cell of the tower. Every piece is a see-through body with a fluorescent wire edge (founder, Nov 27).
// Six families so the tower is never a pile of the same thing (founder, Nov 28: "more different shapes").
import * as THREE from 'three';
import { LineSegments2 } from './lib/LineSegments2.js';
import { LineSegmentsGeometry } from './lib/LineSegmentsGeometry.js';
import { LineMaterial } from './lib/LineMaterial.js';

// ---- the catalogue (data only: the game's physics will read the same list)
// kind: cubes = cells [x,y,z]; extrude = 2D outline [x,y] (+ holes) pushed to a depth; prism = n-sided column;
//       solid = a named crystal; ring = faceted torus.
export const FAMILIES = {
  cubes:   { en: 'Cubes',            es: 'Cubos' },
  beams:   { en: 'Beams and slabs',  es: 'Vigas y losas' },
  arches:  { en: 'Arches and steps', es: 'Arcos y escalones' },
  columns: { en: 'Columns',          es: 'Columnas' },
  shards:  { en: 'Crystals',         es: 'Cristales' },
  odd:     { en: 'Tricky ones',      es: 'Las traviesas' },
};
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const arc = (cx, cy, r, a0, a1, n) => Array.from({ length: n + 1 }, (_, i) => { const a = a0 + (a1 - a0) * i / n; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
const star = (n, ro, ri) => Array.from({ length: n * 2 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / n, r = i % 2 ? ri : ro; return [r * Math.cos(a), r * Math.sin(a)]; });

export const PIECES = [
  // CUBES: the falling-block heritage, in true 3D (all eight four-cube shapes, then bigger ones)
  { id: 'rod',     fam: 'cubes', en: 'Rod',     es: 'Barra',    kind: 'cubes', cells: [[0,0,0],[1,0,0],[2,0,0],[3,0,0]] },
  { id: 'square',  fam: 'cubes', en: 'Square',  es: 'Cuadro',   kind: 'cubes', cells: [[0,0,0],[1,0,0],[0,1,0],[1,1,0]] },
  { id: 'tee',     fam: 'cubes', en: 'Tee',     es: 'Te',       kind: 'cubes', cells: [[0,0,0],[1,0,0],[2,0,0],[1,1,0]] },
  { id: 'ell',     fam: 'cubes', en: 'Ell',     es: 'Ele',      kind: 'cubes', cells: [[0,0,0],[1,0,0],[2,0,0],[0,1,0]] },
  { id: 'zig',     fam: 'cubes', en: 'Zig',     es: 'Zeta',     kind: 'cubes', cells: [[0,0,0],[1,0,0],[1,1,0],[2,1,0]] },
  { id: 'tripod',  fam: 'cubes', en: 'Tripod',  es: 'Trípode',  kind: 'cubes', cells: [[0,0,0],[1,0,0],[0,1,0],[0,0,1]] },
  { id: 'screwL',  fam: 'cubes', en: 'Screw L', es: 'Tornillo I', kind: 'cubes', cells: [[0,0,0],[1,0,0],[1,1,0],[1,1,1]] },
  { id: 'screwR',  fam: 'cubes', en: 'Screw R', es: 'Tornillo D', kind: 'cubes', cells: [[0,0,0],[1,0,0],[1,1,0],[0,0,1]] },
  { id: 'cross',   fam: 'cubes', en: 'Cross',   es: 'Cruz',     kind: 'cubes', cells: [[1,0,0],[0,1,0],[1,1,0],[2,1,0],[1,2,0]] },
  { id: 'jack',    fam: 'cubes', en: 'Jack',    es: 'Matatena', kind: 'cubes', cells: [[1,1,1],[0,1,1],[2,1,1],[1,0,1],[1,2,1],[1,1,0],[1,1,2]] },
  { id: 'cup',     fam: 'cubes', en: 'Cup',     es: 'Copa',     kind: 'cubes', cells: [[0,0,0],[1,0,0],[2,0,0],[0,1,0],[2,1,0]] },
  { id: 'stair',   fam: 'cubes', en: 'Stair',   es: 'Peldaño',  kind: 'cubes', cells: [[0,0,0],[1,0,0],[1,1,0],[2,1,0],[2,2,0]] },
  { id: 'crank',   fam: 'cubes', en: 'Crank',   es: 'Manivela', kind: 'cubes', cells: [[0,0,0],[1,0,0],[2,0,0],[2,1,0],[2,1,1],[2,1,2]] },
  // BEAMS AND SLABS: the stacking-tower heritage
  { id: 'beam',    fam: 'beams', en: 'Beam',    es: 'Viga',     kind: 'extrude', outline: box(-1.5, -0.3, 1.5, 0.3), depth: 1 },
  { id: 'plank',   fam: 'beams', en: 'Plank',   es: 'Tablón',   kind: 'extrude', outline: box(-2, -0.15, 2, 0.15), depth: 1 },
  { id: 'slab',    fam: 'beams', en: 'Slab',    es: 'Losa',     kind: 'extrude', outline: box(-1, -0.2, 1, 0.2), depth: 2 },
  { id: 'tube',    fam: 'beams', en: 'Tube',    es: 'Tubo',     kind: 'extrude', outline: box(-1, -1, 1, 1), holes: [box(-0.5, -0.5, 0.5, 0.5)], depth: 2 },
  { id: 'girder',  fam: 'beams', en: 'Girder',  es: 'Riel',     kind: 'extrude', outline: [[-0.6,-0.6],[0.6,-0.6],[0.6,-0.4],[0.15,-0.4],[0.15,0.4],[0.6,0.4],[0.6,0.6],[-0.6,0.6],[-0.6,0.4],[-0.15,0.4],[-0.15,-0.4],[-0.6,-0.4]], depth: 3 },
  { id: 'frame',   fam: 'beams', en: 'Frame',   es: 'Marco',    kind: 'extrude', outline: box(-1.5, -1.5, 1.5, 1.5), holes: [box(-0.9, -0.9, 0.9, 0.9)], depth: 0.35 },
  // ARCHES AND STEPS
  { id: 'arch',    fam: 'arches', en: 'Arch',   es: 'Arco',     kind: 'extrude', outline: [[-1.5,0],[-0.8,0],...arc(0,0,0.8,Math.PI,0,8).slice(1,-1),[0.8,0],[1.5,0],[1.5,1.3],[-1.5,1.3]], depth: 1 },
  { id: 'gate',    fam: 'arches', en: 'Gate',   es: 'Portal',   kind: 'extrude', outline: [[-1.5,0],[-0.9,0],[-0.9,1],[0.9,1],[0.9,0],[1.5,0],[1.5,1.6],[-1.5,1.6]], depth: 1 },
  { id: 'ramp',    fam: 'arches', en: 'Ramp',   es: 'Rampa',    kind: 'extrude', outline: [[-1,0],[1,0],[1,1],[-1,0.15]], depth: 1 },
  { id: 'steps',   fam: 'arches', en: 'Steps',  es: 'Escalera', kind: 'extrude', outline: [[0,0],[3,0],[3,1.5],[2,1.5],[2,1],[1,1],[1,0.5],[0,0.5]], depth: 1 },
  { id: 'bridge',  fam: 'arches', en: 'Bridge', es: 'Puente',   kind: 'extrude', outline: [...arc(0,-0.6,2,Math.PI*0.84,Math.PI*0.16,10), ...arc(0,-0.6,1.5,Math.PI*0.16,Math.PI*0.84,10)], depth: 1 },
  // COLUMNS (faceted, so every side shows its wire)
  { id: 'hex',     fam: 'columns', en: 'Hex',   es: 'Hexágono', kind: 'prism', sides: 6, r: 0.6, h: 2 },
  { id: 'prism',   fam: 'columns', en: 'Prism', es: 'Prisma',   kind: 'prism', sides: 3, r: 0.75, h: 2 },
  { id: 'coin',    fam: 'columns', en: 'Coin',  es: 'Moneda',   kind: 'prism', sides: 8, r: 0.9, h: 0.35 },
  { id: 'star',    fam: 'columns', en: 'Star',  es: 'Estrella', kind: 'extrude', outline: star(5, 1, 0.45), depth: 0.5 },
  { id: 'pillar',  fam: 'columns', en: 'Pillar', es: 'Pilar',   kind: 'prism', sides: 8, r: 0.45, h: 3 },
  // CRYSTALS
  { id: 'diamond', fam: 'shards', en: 'Diamond', es: 'Diamante', kind: 'solid', shape: 'octa', r: 0.9 },
  { id: 'pyramid', fam: 'shards', en: 'Pyramid', es: 'Pirámide', kind: 'solid', shape: 'pyramid', r: 0.9 },
  { id: 'shard',   fam: 'shards', en: 'Shard',   es: 'Esquirla', kind: 'solid', shape: 'tetra', r: 0.9 },
  { id: 'crystal', fam: 'shards', en: 'Crystal', es: 'Cuarzo',   kind: 'solid', shape: 'quartz', r: 0.45 },
  { id: 'gem',     fam: 'shards', en: 'Gem',     es: 'Gema',     kind: 'solid', shape: 'dodeca', r: 0.75 },
  // TRICKY ONES: awkward to pull past, the extraction heritage
  { id: 'bone',    fam: 'odd', en: 'Bone',  es: 'Hueso',  kind: 'extrude', outline: [[-1.5,-0.5],[-0.8,-0.5],[-0.8,-0.15],[0.8,-0.15],[0.8,-0.5],[1.5,-0.5],[1.5,0.5],[0.8,0.5],[0.8,0.15],[-0.8,0.15],[-0.8,0.5],[-1.5,0.5]], depth: 1 },
  { id: 'bolt',    fam: 'odd', en: 'Bolt',  es: 'Rayo',   kind: 'extrude', outline: [[-0.3,1.4],[0.55,1.4],[0.15,0.3],[0.7,0.3],[-0.4,-1.4],[-0.05,-0.2],[-0.6,-0.2]], depth: 0.4 },
  { id: 'ring',    fam: 'odd', en: 'Ring',  es: 'Aro',    kind: 'ring', r: 0.9, tube: 0.28 },
  { id: 'comb',    fam: 'odd', en: 'Comb',  es: 'Peine',  kind: 'extrude', outline: [[-1.5,0],[1.5,0],[1.5,1.5],[1.0,1.5],[1.0,0.4],[0.25,0.4],[0.25,1.5],[-0.25,1.5],[-0.25,0.4],[-1.0,0.4],[-1.0,1.5],[-1.5,1.5]], depth: 0.5 },
  { id: 'hook',    fam: 'odd', en: 'Hook',  es: 'Gancho', kind: 'extrude', outline: [[-0.25,-1.5],[0.25,-1.5],[0.25,0.6],...arc(0.75,0.6,0.5,Math.PI,0,6).slice(1,-1),[1.25,0.6],[1.25,0.2],[1.75,0.2],[1.75,0.6],...arc(0.75,0.6,1.0,0,Math.PI,8).slice(1,-1)], depth: 0.5 },
];
// the treasure: the only piece that scores (founder, Nov 28: only embers matter)
export const EMBER = { id: 'ember', en: 'Ember', es: 'Brasa', kind: 'solid', shape: 'ember', r: 0.32 };

// ---- geometry
function cubesGeo(cells) {
  const key = (x, y, z) => x + ',' + y + ',' + z, has = new Set(cells.map(c => key(...c)));
  const pos = [], dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
  for (const [x, y, z] of cells) for (const d of dirs) {
    if (has.has(key(x + d[0], y + d[1], z + d[2]))) continue;   // inside the piece: no face, so no wire through the middle
    const a = d.findIndex(v => v !== 0), s = d[a], u = (a + 1) % 3, v = (a + 2) % 3;
    const q = (du, dv) => { const p = [x, y, z]; p[a] += s * 0.5; p[u] += du; p[v] += dv; return p; };
    const c = [q(-.5,-.5), q(.5,-.5), q(.5,.5), q(-.5,.5)];
    const t = s > 0 ? [0,1,2, 0,2,3] : [0,2,1, 0,3,2];
    for (const i of t) pos.push(...c[i]);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g;
}
function extrudeGeo(p) {
  const sh = new THREE.Shape(p.outline.map(([x, y]) => new THREE.Vector2(x, y)));
  for (const h of p.holes || []) sh.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))));
  return new THREE.ExtrudeGeometry(sh, { depth: p.depth, bevelEnabled: false, curveSegments: 4 });
}
function solidGeo(p) {
  const r = p.r;
  switch (p.shape) {
    case 'octa': return new THREE.OctahedronGeometry(r);
    case 'tetra': return new THREE.TetrahedronGeometry(r);
    case 'dodeca': return new THREE.DodecahedronGeometry(r);
    case 'pyramid': return new THREE.ConeGeometry(r, r * 1.4, 4, 1);
    case 'ember': return new THREE.IcosahedronGeometry(r);
    case 'quartz': {   // a long six-sided crystal with a point at each end
      const g = new THREE.CylinderGeometry(r, r, 2.2, 6, 1, true), top = new THREE.ConeGeometry(r, 0.7, 6, 1, true), bot = top.clone();
      top.translate(0, 1.45, 0); bot.rotateX(Math.PI); bot.translate(0, -1.45, 0);
      return merge([g, top, bot]);
    }
  }
}
function merge(gs) {   // join non-indexed parts (shared edges are welded by position when the wire is made)
  const pos = []; for (const g of gs) { const n = g.index ? g.toNonIndexed() : g; pos.push(...n.attributes.position.array); }
  const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); out.computeVertexNormals(); return out;
}
function rawGeometry(p) {
  if (p.kind === 'cubes') return cubesGeo(p.cells);
  if (p.kind === 'extrude') return extrudeGeo(p);
  if (p.kind === 'prism') return new THREE.CylinderGeometry(p.r, p.r, p.h, p.sides, 1);
  if (p.kind === 'ring') return new THREE.TorusGeometry(p.r, p.tube, 5, 8);
  return solidGeo(p);
}
function centreOf(g) { g.computeBoundingBox(); const c = new THREE.Vector3(); g.boundingBox.getCenter(c); return c; }
export function geometryOf(p) {
  const g = rawGeometry(p), c = centreOf(g);
  g.translate(-c.x, -c.y, -c.z);   // centred on its middle
  g.computeBoundingBox(); g.computeBoundingSphere();
  return g;
}

// ---- physics: each piece as a few convex parts, in the same centred frame as geometryOf (the game's Rapier reads these)
// { box: [hx,hy,hz], at: [x,y,z] } or { hull: Float32Array of xyz points }
const partCache = new Map();
const isConvex = (o) => { let sgn = 0; for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length], c = o[(i + 2) % o.length]; const z = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]); if (Math.abs(z) < 1e-9) continue; if (!sgn) sgn = Math.sign(z); else if (Math.sign(z) !== sgn) return false; } return true; };
export function partsOf(p) {
  if (partCache.has(p.id)) return partCache.get(p.id);
  const c = centreOf(rawGeometry(p)), out = [];
  const hull = (pts) => out.push({ hull: new Float32Array(pts.flatMap(([x, y, z]) => [x - c.x, y - c.y, z - c.z])) });
  if (p.kind === 'cubes') for (const [x, y, z] of p.cells) out.push({ box: [0.5, 0.5, 0.5], at: [x - c.x, y - c.y, z - c.z] });
  else if (p.kind === 'extrude') {
    const slab = (poly) => hull([...poly.map(([x, y]) => [x, y, 0]), ...poly.map(([x, y]) => [x, y, p.depth])]);
    if (!p.holes && isConvex(p.outline)) slab(p.outline);
    else {
      const contour = p.outline.map(([x, y]) => new THREE.Vector2(x, y)), holes = (p.holes || []).map(h => h.map(([x, y]) => new THREE.Vector2(x, y)));
      const all = [...contour, ...holes.flat()];
      for (const t of THREE.ShapeUtils.triangulateShape(contour, holes)) slab(t.map(i => [all[i].x, all[i].y]));
    }
  } else if (p.kind === 'ring') {   // 8 short tube segments, each convex
    const N = 8, M = 5;
    for (let k = 0; k < N; k++) {
      const pts = [];
      for (const a of [k / N * Math.PI * 2, (k + 1) / N * Math.PI * 2]) for (let j = 0; j < M; j++) {
        const b = j / M * Math.PI * 2, rr = p.r + p.tube * Math.cos(b);
        pts.push([rr * Math.cos(a), rr * Math.sin(a), p.tube * Math.sin(b)]);
      }
      hull(pts);
    }
  } else {   // prisms and crystals are convex already
    const a = rawGeometry(p).attributes.position.array, pts = [];
    for (let i = 0; i < a.length; i += 3) pts.push([a[i], a[i + 1], a[i + 2]]);
    hull(pts);
  }
  partCache.set(p.id, out); return out;
}
// the live wire edges (pairs of points, centred frame): the tongs zap when they touch one
export function edgesOf(p) { return wirePositions(p, geometryOf(p)); }

// ---- the look: see-through body + glowing wire (a wide soft halo under a bright core; no screen-wide blur, POCO-safe)
// Founder, Nov 28: the wires must be THICKER. Defaults now halo 12 px / core 3.4 px (were 7 / 1.8).
const wireCache = new Map();
function wirePositions(p, g) {
  if (wireCache.has(p.id)) return wireCache.get(p.id);
  const e = new THREE.EdgesGeometry(g, 14), a = e.attributes.position.array; wireCache.set(p.id, a); return a;
}
export function makePiece(p, colour = 0x39c8ff, opts = {}) {
  const g = geometryOf(p), grp = new THREE.Group();
  const bodyMat = new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: opts.body ?? 0.08, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const body = new THREE.Mesh(g, bodyMat);
  const lg = new LineSegmentsGeometry(); lg.setPositions(wirePositions(p, g));
  const res = opts.res || new THREE.Vector2(innerWidth, innerHeight);
  const halo = new LineSegments2(lg, new LineMaterial({ color: colour, linewidth: opts.halo ?? 12, transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending, resolution: res }));
  const core = new LineSegments2(lg, new LineMaterial({ color: colour, linewidth: opts.core ?? 3.4, transparent: true, opacity: 1, depthWrite: false, blending: THREE.AdditiveBlending, resolution: res }));
  core.material.color.lerp(new THREE.Color(0xffffff), 0.35);   // the core burns paler than its halo
  grp.add(body, halo, core);
  grp.userData = { piece: p, body, halo, core, size: g.boundingBox.getSize(new THREE.Vector3()), radius: g.boundingSphere.radius };
  grp.setColour = (c) => { const col = new THREE.Color(c); body.material.color.copy(col); halo.material.color.copy(col); core.material.color.copy(col).lerp(new THREE.Color(0xffffff), 0.35); };
  return grp;
}
// intensity levels, cool to white-hot (Rules v5, proposal order)
export const HEAT = [0x39c8ff, 0x3dff9a, 0xffe14a, 0xff9a2e, 0xff3b3b, 0xfff4e8];
export const EMBER_COLOUR = 0xff7a1a;

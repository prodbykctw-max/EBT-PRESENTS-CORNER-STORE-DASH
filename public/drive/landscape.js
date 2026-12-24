// Ground and everything that stands on it: solid terrain (extended past the playable area so there is never a
// void at the edge), parks / lawns / parking / pitches draped on the terrain, contact shadows around every
// building, and the streetscape (trees, cobra-head lamps, signal masts, benches, bins, hydrants, bus shelters).
import * as THREE from './vendor/three.module.min.js';
import { LEVEL } from './levels.js';
import { bakedGeometry, propMaterial } from './runner.js';
import { drain, slicer } from './steps.js';
import { look } from './mode.js';

const hash = (n) => { n = (n ^ 61) ^ (n >>> 16); n = Math.imul(n, 9); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };
let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // deterministic scatter

export function pointInPoly(x, y, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i], [xj, yj] = pts[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}
const polyArea = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [u, v] = p[(i + 1) % p.length]; return s + x * v - u * y; }, 0)) / 2;

function canvasTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size; draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t;
}
/** mown-lawn texture: noisy greens with faint mowing stripes */
function grassTexture() {
  return canvasTex(256, (g, s) => {
    const img = g.createImageData(s, s), d = img.data;
    for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
      const i = (y * s + x) * 4, n = Math.random(), stripe = ((x >> 5) & 1) ? 1.06 : 0.95;
      d[i] = (62 + n * 38) * stripe; d[i + 1] = (104 + n * 52) * stripe; d[i + 2] = (42 + n * 22) * stripe; d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    for (let k = 0; k < 90; k++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '40,70,25' : '140,150,70'},0.12)`; g.beginPath(); g.arc(Math.random() * s, Math.random() * s, 3 + Math.random() * 14, 0, 7); g.fill(); }
  });
}

// ------------------------------------------------------------------ terrain
export function buildTerrain(W, tex, ground) {
  // exactly the triangles ground() interpolates (see makeGround), extended 400 m past the data on every side
  // so the city sits on solid ground to the horizon
  const { x0, y0, step, nx, ny, H } = ground.grid, r = nx + 1;
  const pos = new Float32Array((nx + 1) * (ny + 1) * 3), uv = new Float32Array((nx + 1) * (ny + 1) * 2), idx = [];
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const k = j * r + i, x = x0 + i * step, y = y0 + j * step;
    pos.set([x, H[k] + LEVEL.TERRAIN, -y], k * 3); uv.set([x / 3, y / 3], k * 2);
  }
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const a = j * r + i, b = a + 1, c = a + r + 1, d = a + r;   // diagonal a–c, same split as ground()
    idx.push(a, c, b, a, d, c);                                   // wound to face up in three space (z = -y)
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx); g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex.sidewalk, color: 0xc4c1ba, roughness: 0.95 }));
  mesh.receiveShadow = true; mesh.name = 'ground';
  return mesh;
}

// ------------------------------------------------------------------ land cover
// color: tint over the procedural fallback texture; real: tint over the real lawn photo (CC0 Poly Haven leafy_grass)
const COVER = {
  park: { tex: 'grass', color: 0xd7e6c4, real: 0xffffff }, grass: { tex: 'grass', color: 0xe6efd6, real: 0xf4f6ea }, wood: { tex: 'grass', color: 0x9fb887, real: 0xb9c9a2 },
  pitch: { tex: 'grass', color: 0xc6e8a8, real: 0xe4fbd2 }, playground: { tex: null, color: 0xb85a3c }, parking: { tex: 'asphalt', color: 0x8d8c8a },
  construction: { tex: null, color: 0x8a7458 },
};
/** lawns never look tiled: a low-frequency world-space noise lays lusher and drier patches over the texture */
function lawnVariation(m) {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vLawn;')
      .replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\nvLawn = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>
      varying vec2 vLawn;
      float lawnN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5), b = fract(sin(dot(i + vec2(1, 0), vec2(127.1, 311.7))) * 43758.5);
        float c = fract(sin(dot(i + vec2(0, 1), vec2(127.1, 311.7))) * 43758.5), d = fract(sin(dot(i + vec2(1, 1), vec2(127.1, 311.7))) * 43758.5);
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }`)
      .replace('#include <map_fragment>', `#include <map_fragment>
      // the scan is a leaf-littered autumn lawn: grade it to a late-summer Atlanta green, keeping its detail
      float lawnL = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
      diffuseColor.rgb = mix(diffuseColor.rgb, lawnL * vec3(0.74, 1.2, 0.5), 0.62);
      float lush = lawnN(vLawn * 0.045) * 0.65 + lawnN(vLawn * 0.17) * 0.35, dry = smoothstep(0.62, 0.9, lawnN(vLawn * 0.021 + 7.3));
      diffuseColor.rgb *= mix(0.8, 1.1, lush);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.12, 1.05, 0.72), dry * 0.4);`);
  };
}

/** triangulate a polygon, split big triangles, and drape every vertex on the terrain. A generator: it yields every few milliseconds (steps.js) so a park of a few thousand
 *  triangles does not hold the page up in one piece. The split is a depth-first walk with its own stack (quarters taken in the order a, b, c, middle, as the recursion it replaces did), so the
 *  triangles come out in the same order. */
/** a float32 list that grows by doubling: the cover's millions of vertices go straight into float32 (the rounding the Float32BufferAttribute did later, done on the way in),
 *  instead of a JS array of doubles copied once the build is done (~100 MB of heap on the phone) */
class F32List {
  constructor() { this.a = new Float32Array(4096); this.n = 0; }
  room(k) { if (this.n + k > this.a.length) { const b = new Float32Array(Math.max(this.a.length * 2, this.n + k)); b.set(this.a); this.a = b; } }
  get array() { return this.a.subarray(0, this.n); }
}
/** How finely the ground cover (parks, lawns, lots) is cut to follow the terrain: a triangle is split while an edge is longer than `edge` m, or while it
 *  sags more than `sag` m under the ground and is longer than `min` m. Dec 9 2026 the owner picked option B (from the before/after shots): ~93% fewer
 *  cover triangles, the city build ~35% shorter, ~150 MB less memory. `?lawn=now` is the old fine cut (~1.5 million triangles), `?lawn=a` the middle one. */
export const COVER_SPLIT = { edge: 16, sag: 0.04, min: 3 };
const LAWN_OPTIONS = { now: { edge: 4, sag: 0.012, min: 1.2 }, a: { edge: 8, sag: 0.02, min: 2 } };
try { const o = LAWN_OPTIONS[new URLSearchParams(globalThis.location?.search || '').get('lawn')]; if (o) Object.assign(COVER_SPLIT, o); } catch {}
const SAG_AT = [[1 / 3, 1 / 3, 1 / 3], [0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]];   // where drapedPolygon measures the sag (barycentric weights) when the ground has no grid
/** Dec 10 2026 (the owner's screenshot: lawn drawn over the street at the parked car): how far a flat cover triangle (corners a, b, c at ground heights za, zb, zc)
 *  sinks under the terrain (DEV[0]) and floats over it (DEV[1]), exactly. The terrain is flat on each half of an 8 m grid cell (makeGround in city.js: cells cut
 *  along the diagonal), so the gap between the two is largest at a grid node inside the triangle or where the triangle's edges cross a grid line or a diagonal;
 *  those are the only points it checks. The old measurement (4 points: the centre and the edge midpoints, sag only) missed both the creases between them and
 *  every place the lawn floats: a 16 m triangle across a dip floated up to 1.2 m, over the road (roads are 0.12 m above the cover, levels.js). */
const DEV = [0, 0];
const ROAD_GAP = 0.06;   // cover never floats more than this over the ground: half the 0.12 m between the cover's level and the road's (levels.js AREA, ROAD)
function coverDev(a, b, c, za, zb, zc, ground, G) {
  const S = G.step, gx = G.x0, gy = G.y0;
  const det = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
  DEV[0] = 0; DEV[1] = 0; if (Math.abs(det) < 1e-9) return DEV;
  // the triangle's plane: z = za + px * (x - ax) + py * (y - ay)
  const px = ((zb - za) * (c[1] - a[1]) - (zc - za) * (b[1] - a[1])) / det, py = ((zc - za) * (b[0] - a[0]) - (zb - za) * (c[0] - a[0])) / det;
  let sag = 0, flt = 0;
  const at = (x, y) => { const d = ground(x, y) - (za + px * (x - a[0]) + py * (y - a[1])); if (d > sag) sag = d; else if (-d > flt) flt = -d; };
  const x0 = Math.min(a[0], b[0], c[0]), x1 = Math.max(a[0], b[0], c[0]), y0 = Math.min(a[1], b[1], c[1]), y1 = Math.max(a[1], b[1], c[1]);
  const pos = det > 0;
  for (let i = Math.ceil((x0 - gx) / S); gx + i * S <= x1; i++) {
    const x = gx + i * S;
    for (let j = Math.ceil((y0 - gy) / S); gy + j * S <= y1; j++) {
      const y = gy + j * S;
      const s1 = (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]), s2 = (c[0] - b[0]) * (y - b[1]) - (c[1] - b[1]) * (x - b[0]), s3 = (a[0] - c[0]) * (y - c[1]) - (a[1] - c[1]) * (x - c[0]);
      if (pos ? (s1 >= 0 && s2 >= 0 && s3 >= 0) : (s1 <= 0 && s2 <= 0 && s3 <= 0)) at(x, y);
    }
  }
  for (let e = 0; e < 3; e++) {
    const p = e === 0 ? a : e === 1 ? b : c, q = e === 0 ? b : e === 1 ? c : a, dx = q[0] - p[0], dy = q[1] - p[1];
    for (let k = 0; k < 3; k++) {   // vertical grid lines, horizontal ones, the cells' diagonals
      const f0 = k === 0 ? p[0] - gx : k === 1 ? p[1] - gy : (p[0] - gx) - (p[1] - gy), f1 = k === 0 ? q[0] - gx : k === 1 ? q[1] - gy : (q[0] - gx) - (q[1] - gy);
      if (Math.abs(f1 - f0) < 1e-9) continue;
      const lo = Math.min(f0, f1), hi = Math.max(f0, f1);
      for (let n = Math.ceil(lo / S); n * S <= hi; n++) { const t = (n * S - f0) / (f1 - f0); if (t > 0 && t < 1) at(p[0] + dx * t, p[1] + dy * t); }
    }
  }
  DEV[0] = sag; DEV[1] = flt; return DEV;
}
function* drapedPolygon(pts, ground, z, into, onRoad, due) {
  // (Dec 3 2026, load time: the same arithmetic in the same order as before, without the small arrays it made on every triangle (the weights, the
  //  winding list, the destructuring), and the corners' ground heights reused at the leaf instead of asked for again: tools-load/cityhash.mjs gives the same hash)
  const tris = THREE.ShapeUtils.triangulateShape(pts.map(([x, y]) => new THREE.Vector2(x, y)), []), P = into.pos, U = into.uv, G = ground.grid;
  for (const t of tris) {
    const stack = [[pts[t[0]], pts[t[1]], pts[t[2]], 0]];
    while (stack.length) {
      const e = stack.pop(), a = e[0], b = e[1], c = e[2], depth = e[3];
      const L = Math.max(Math.hypot(a[0] - b[0], a[1] - b[1]), Math.hypot(b[0] - c[0], b[1] - c[1]), Math.hypot(c[0] - a[0], c[1] - a[1]));
      // the terrain is piecewise-flat on an 8 m grid: a triangle spanning a crease sags under it. Measure the sag at
      // its centre and edge midpoints; split coarse (>4 m) or sagging triangles, so the cover follows the ground
      // exactly where it bends and stays light where it's flat
      const za = ground(a[0], a[1]), zb = ground(b[0], b[1]), zc = ground(c[0], c[1]);
      let sag = 0, spread = 0;
      if (G) { const d = coverDev(a, b, c, za, zb, zc, ground, G); sag = d[0]; spread = d[0] + d[1]; }   // lifted by the sag, the worst point floats sag + float over the ground
      else {
        for (let s = 0; s < 4; s++) {
          const w = SAG_AT[s], wa = w[0], wb = w[1], wc = w[2];
          const x = a[0] * wa + b[0] * wb + c[0] * wc, y = a[1] * wa + b[1] * wb + c[1] * wc;
          sag = Math.max(sag, ground(x, y) - (za * wa + zb * wb + zc * wc));
        }
        spread = sag;
      }
      // split: too long; or off the ground by more than `sag` and longer than `min`; or off it by more than ROAD_GAP at any size (it would cover the road)
      if ((L > COVER_SPLIT.edge || (spread > COVER_SPLIT.sag && L > COVER_SPLIT.min) || spread > ROAD_GAP) && depth < 10) {
        const ab = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], bc = [(b[0] + c[0]) / 2, (b[1] + c[1]) / 2], ca = [(c[0] + a[0]) / 2, (c[1] + a[1]) / 2];
        stack.push([ab, bc, ca, depth + 1], [ca, bc, c, depth + 1], [ab, b, bc, depth + 1], [a, ab, ca, depth + 1]);
        continue;
      }
      const lift = Math.max(0, sag + 0.005);                                  // whatever's left is a few mm
      const up = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0;
      const q1 = up ? b : c, z1 = up ? zb : zc, q2 = up ? c : b, z2 = up ? zc : zb;   // wound a, b, c (or a, c, b)
      P.room(9); U.room(6); const pa = P.a, ua = U.a; let n = P.n, k = U.n;
      pa[n] = a[0]; pa[n + 1] = za + z + lift; pa[n + 2] = -a[1]; pa[n + 3] = q1[0]; pa[n + 4] = z1 + z + lift; pa[n + 5] = -q1[1]; pa[n + 6] = q2[0]; pa[n + 7] = z2 + z + lift; pa[n + 8] = -q2[1]; P.n = n + 9;
      ua[k] = a[0] / 4; ua[k + 1] = a[1] / 4; ua[k + 2] = q1[0] / 4; ua[k + 3] = q1[1] / 4; ua[k + 4] = q2[0] / 4; ua[k + 5] = q2[1] / 4; U.n = k + 6;
      if (due()) yield 'cover';
    }
  }
}
export function buildCover(W, ground, tex, streets) { return drain(buildCoverSteps(W, ground, tex, streets)); }
/** buildCover as a generator: yields every few milliseconds of the polygon loop (steps.js) */
export function* buildCoverSteps(W, ground, tex, streets) {
  const due = slicer();
  const onRoad = (x, y) => !!streets.index.covering(x, y, null, 0.3);
  // one mesh per cover kind per 200 m tile, so the camera and the shadow pass skip every tile they can't see
  const byKind = {};
  for (const a of W.areas || []) {
    if (due()) yield 'cover';
    const cx = a.pts.reduce((t, p) => t + p[0], 0) / a.pts.length, cy = a.pts.reduce((t, p) => t + p[1], 0) / a.pts.length;
    const key = a.kind + '|' + Math.floor(cx / 200) + ',' + Math.floor(cy / 200);
    const d = byKind[key] || (byKind[key] = { kind: a.kind, pos: new F32List(), uv: new F32List() });
    // stack cover kinds a hair apart so overlapping lots never z-fight
    yield* drapedPolygon(a.pts, ground, LEVEL.AREA + (a.kind === 'parking' ? 0.012 : a.kind === 'pitch' || a.kind === 'playground' ? 0.02 : 0.006), d, onRoad, due);
  }
  const grass = tex.grass || grassTexture(), group = new THREE.Group(), mats = {}; group.name = 'cover';
  for (const d of Object.values(byKind)) {
    if (due()) yield 'cover';
    const kind = d.kind;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos.array, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv.array, 2));
    g.computeVertexNormals();
    const c = COVER[kind] || COVER.grass;
    const isGrass = c.tex === 'grass' && !!tex.grass;
    const m = mats[kind] || (mats[kind] = new THREE.MeshStandardMaterial({ color: isGrass ? c.real : c.color, roughness: 0.95, map: c.tex === 'grass' ? grass : c.tex === 'asphalt' ? tex.asphalt : null,
      normalMap: isGrass ? tex.grassNor : null, normalScale: new THREE.Vector2(0.9, 0.9),
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    if (isGrass && !m.onBeforeCompile.lawn) { lawnVariation(m); m.onBeforeCompile.lawn = true; }
    const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.name = 'cover_' + kind; group.add(mesh);
  }
  return group;
}

// ------------------------------------------------------------------ grass tufts
/** real grass standing up out of the lawns near the drive: crossed cards from the CC0 grass scans (make_grass_atlas.py,
 * 4 strips of plants, bases on the ground line), instanced in 100 m tiles. They sway with the trees' wind and sink
 * into the lawn texture 40–55 m out, so the far lawn costs nothing and nothing pops. */
export function buildGrass(W, ground, route, streets, isFree, tex) {
  const group = new THREE.Group(); group.name = 'grass';
  if (!tex.tuft) return group;
  if (look.real) return lushGrass(group, W, ground, route, streets, isFree, tex);
  const phone = matchMedia('(pointer: coarse)').matches, step = phone ? 1.3 : 0.95, NEAR = 55, CAP = phone ? 16000 : 36000;
  const onRoad = (x, y) => !!streets.index.covering(x, y, null, 0.8);
  const pts = [];
  for (const a of W.areas || []) {
    if (!/park|grass|wood/.test(a.kind)) continue;
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (const [x, y] of a.pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
    if (route.distTo((minX + maxX) / 2, (minY + maxY) / 2) - Math.hypot(maxX - minX, maxY - minY) / 2 > NEAR) continue;
    for (let y = minY; y < maxY; y += step) for (let x = minX; x < maxX; x += step) {
      const h = hash(Math.floor(x * 7.1) * 7919 + Math.floor(y * 3.3)), px = x + (h - 0.5) * step, py = y + (hash(h * 1e6) - 0.5) * step;
      if (route.distTo(px, py) > NEAR || !pointInPoly(px, py, a.pts) || onRoad(px, py) || !isFree(px, py)) continue;
      pts.push([px, py, h]);
    }
  }
  if (pts.length > CAP) pts.length = CAP;
  // one tuft: two crossed 1×1 cards, base at y 0; normals point up so the blades light like the lawn under them
  const pos = [], uv = [], nor = [], idx = [];
  for (const yaw of [0, Math.PI / 2]) {
    const c = Math.cos(yaw) / 2, s = Math.sin(yaw) / 2, b = pos.length / 3;
    pos.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s); uv.push(0, 0, 1, 0, 1, 1, 0, 1); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0);
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ map: tex.tuft, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95, color: 0xf2f6e6 });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vec3 gp = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float row = floor(fract(sin(dot(gp.xz, vec2(12.99, 78.23))) * 43758.5) * 4.0);
        vMapUv.y = (vMapUv.y * 0.97 + 0.015 + row) / 4.0;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 gw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        transformed.y *= 1.0 - smoothstep(40.0, 55.0, distance(cameraPosition.xz, gw.xz));   // sinks into the lawn far out
        transformed.x += sin(uWind * 1.9 + gw.x * 0.31 + gw.z * 0.17) * 0.06 * position.y;
        transformed.z += cos(uWind * 1.5 + gw.x * 0.13) * 0.04 * position.y;`);
    // both faces of a card light as the lawn does (DoubleSide would flip the back face's normal into the ground)
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  mat.customProgramCacheKey = () => 'grass_tuft';
  const tiles = new Map(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3();
  for (const p of pts) { const k = Math.floor(p[0] / 100) + ',' + Math.floor(p[1] / 100); (tiles.get(k) || tiles.set(k, []).get(k)).push(p); }
  for (const chunk of tiles.values()) {
    const im = new THREE.InstancedMesh(geo, mat, chunk.length);
    chunk.forEach(([x, y, h], i) => {
      const w = 1.0 + h * 0.7;
      im.setMatrixAt(i, m4.compose(v.set(x, ground(x, y) + LEVEL.AREA, -y), q.setFromEuler(e.set(0, h * 40, 0)), sc.set(w, 0.3 + hash(h * 7e5) * 0.25, w)));
    });
    im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'grass_tufts'; group.add(im);
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of chunk) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    im.userData.box = [x0, x1, y0, y1];
  }
  group.userData.count = pts.length;
  // A tuft more than 55 m from the camera has sunk flat into the lawn (the shader above), so it draws nothing, but its
  // tile was still sent through the GPU whenever it was in view. Tiles entirely past 55 m (+0.5 m to spare) are now
  // skipped: the same pixels, less vertex work. Called with the camera's position just before each render.
  group.userData.cull = (cam) => {
    const cx = cam.x, cy = -cam.z;
    for (const im of group.children) {
      const [x0, x1, y0, y1] = im.userData.box, dx = Math.max(x0 - cx, 0, cx - x1), dy = Math.max(y0 - cy, 0, cy - y1);
      im.visible = dx * dx + dy * dy < 55.5 * 55.5;
    }
  };
  return group;
}

// ------------------------------------------------------------------ the realistic look's grass
/** the grass's one-line knobs. step: metres between tufts beside the road (they thin out to `far` times that at `reach` m from the route); cap: the most tufts */
export const LAWN = { reach: 50, step: 0.62, stepPhone: 0.95, far: 2.6, cap: 42000, capPhone: 15000, tile: 50 };
/** what pushes the grass about: the car (x, z, speed m/s, and its direction x, z). drive.js moves it */
export const GRASS_CAR = { pos: { value: new THREE.Vector3(1e6, 1e6, 0) }, dir: { value: new THREE.Vector2(0, 1) } };
/** Dec 24 2026 (owner: improve the grass, Forza as the reference). The comic look keeps buildGrass above exactly as it was. Two faults of that one, not here: it asked
 *  route.distTo() how far a park's MIDDLE is, which only answers near the route, so every big park beside the road was skipped (the lawn you start on had no
 *  grass on it: 3,694 tufts in the whole city); and /park/ also matched "parking", so weeds stood in the parking lots. */
function lushGrass(group, W, ground, route, streets, isFree, tex) {
  const phone = matchMedia('(pointer: coarse)').matches, R = LAWN.reach, step = phone ? LAWN.stepPhone : LAWN.step, cap = phone ? LAWN.capPhone : LAWN.cap;
  // the route every 4 m, in 25 m cells: how far a point is from it, cheaply
  const cells = new Map(), C = 25, end = route.length || route.total || route.L || 1200;
  for (let s = 0; s < end; s += 4) { const q = route.at(s, 0), k = Math.floor(q.x / C) + ',' + Math.floor(q.y / C); (cells.get(k) || cells.set(k, []).get(k)).push(q.x, q.y); }
  const near = new Map(), n = Math.ceil(R / C);
  for (const k of cells.keys()) { const [a, b] = k.split(',').map(Number); for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const q = (a + i) + ',' + (b + j); if (!near.has(q)) near.set(q, null); } }
  const away = (x, y) => {
    const a = Math.floor(x / C), b = Math.floor(y / C), k = a + ',' + b; if (!near.has(k)) return 1e9;
    let l = near.get(k); if (!l) { l = []; for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) { const c = cells.get((a + i) + ',' + (b + j)); if (c) l.push(...c); } near.set(k, l); }
    let m = 1e9; for (let i = 0; i < l.length; i += 2) { const dx = l[i] - x, dy = l[i + 1] - y; m = Math.min(m, dx * dx + dy * dy); } return Math.sqrt(m);
  };
  const pts = [], seen = new Set();
  for (const a of W.areas || []) {
    if (!/^(park|grass|wood)$/.test(a.kind)) continue;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of a.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    for (let i = Math.floor(x0 / C); i <= Math.floor(x1 / C); i++) for (let j = Math.floor(y0 / C); j <= Math.floor(y1 / C); j++) {
      if (!near.has(i + ',' + j)) continue;
      for (let u = Math.ceil(i * C / step); u * step < (i + 1) * C; u++) for (let w = Math.ceil(j * C / step); w * step < (j + 1) * C; w++) {
        const h = hash(u * 7919 + w * 104729), h2 = hash(u * 31337 + w * 6971 + 5), x = (u + h - 0.5) * step, y = (w + h2 - 0.5) * step;
        if (x < x0 || x > x1 || y < y0 || y > y1) continue;
        const d = away(x, y); if (d > R) continue;
        const k = Math.max(0, d - 14) / (R - 14), keep = 1 / Math.pow(1 + (LAWN.far - 1) * k, 2);
        if (hash(u * 911 + w * 3571 + 9) > keep || !pointInPoly(x, y, a.pts)) continue;
        const id = u * 1e6 + w; if (seen.has(id)) continue;   // (parks overlap: one tuft per spot)
        if (streets.index.covering(x, y, null, 0.8) || !isFree(x, y)) continue;
        seen.add(id); pts.push([x, y, h, d]);
      }
    }
  }
  if (pts.length > cap) { pts.sort((a, b) => a[3] - b[3]); pts.length = cap; }   // over the limit: the ones furthest from the road go
  const pos = [], uv = [], nor = [], idx = [];
  for (const yaw of [0, Math.PI / 2]) {
    const c = Math.cos(yaw) / 2, s = Math.sin(yaw) / 2, b = pos.length / 3;
    pos.push(-c, 0, -s, c, 0, s, c, 1, s, -c, 1, -s); uv.push(0, 0, 1, 0, 1, 1, 0, 1); nor.push(0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0); idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setIndex(idx);
  const mat = new THREE.MeshStandardMaterial({ map: tex.tuft, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9, color: 0xffffff });
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uWind: WIND, uCarP: GRASS_CAR.pos, uCarD: GRASS_CAR.dir });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>
      uniform float uWind; uniform vec3 uCarP; uniform vec2 uCarD; varying float vTip; varying float vPatch; varying float vGust;`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>
        vec3 gp = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        float row = floor(fract(sin(dot(gp.xz, vec2(12.99, 78.23))) * 43758.5) * 4.0);
        vMapUv.y = (vMapUv.y * 0.97 + 0.015 + row) / 4.0;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 gw = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        transformed.y *= 1.0 - smoothstep(36.0, 50.0, distance(cameraPosition.xz, gw.xz));   // sinks into the lawn far out
        vTip = position.y;
        vPatch = 0.5 + 0.25 * sin(gw.x * 0.21 + 1.7 * sin(gw.z * 0.13)) + 0.25 * sin(gw.z * 0.37 + gw.x * 0.09);
        // wind: a gust front rolls across the lawn and each tuft shivers in it`)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        float gust = 0.5 + 0.5 * sin(uWind * 1.3 - (gw.x * 0.8 + gw.z * 0.6) * 0.16); vGust = gust * gust;
        vec2 bend = vec2(0.8, 0.6) * (0.03 + 0.13 * vGust) + vec2(sin(uWind * 3.1 + gw.x * 1.3), cos(uWind * 2.7 + gw.z * 1.1)) * 0.025;
        // the car: tufts lean away from it, and are dragged along after it when it goes by fast
        vec2 rel = gw.xz - uCarP.xy; float rd = length(rel), push = 1.0 - smoothstep(1.2, 5.5, rd);
        bend += push * (rel / max(rd, 0.3) * (0.10 + 0.012 * uCarP.z) + uCarD * 0.012 * uCarP.z);
        mvPosition.xz += bend * position.y; mvPosition.y -= dot(bend, bend) * 0.9 * position.y * transformed.y;
        mvPosition = modelViewMatrix * mvPosition;
        gl_Position = projectionMatrix * mvPosition;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vTip; varying float vPatch; varying float vGust;')
      // dark at the roots, lighter and yellower at the tips; lusher and drier patches; the gust front shows as a paler band
      .replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= mix(vec3(0.42, 0.50, 0.36), vec3(1.12, 1.12, 0.92), smoothstep(0.0, 0.75, vTip)) * mix(vec3(0.86, 1.0, 0.80), vec3(1.12, 1.04, 0.84), vPatch) * (1.0 + 0.12 * vGust * vTip);`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);')
      // sun coming through the blades when you look towards it
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        #if NUM_DIR_LIGHTS > 0
          totalEmissiveRadiance += diffuseColor.rgb * directionalLights[0].color * pow(clamp(-dot(directionalLights[0].direction, normalize(vViewPosition)), 0.0, 1.0), 2.0) * 0.22 * vTip;
        #endif`);
  };
  mat.customProgramCacheKey = () => 'grass_lush';
  const tiles = new Map(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), sc = new THREE.Vector3(), T = LAWN.tile;
  for (const p of pts) { const k = Math.floor(p[0] / T) + ',' + Math.floor(p[1] / T); (tiles.get(k) || tiles.set(k, []).get(k)).push(p); }
  for (const chunk of tiles.values()) {
    const im = new THREE.InstancedMesh(geo, mat, chunk.length); let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    chunk.forEach(([x, y, h], i) => {
      const w = 0.8 + h * 0.6; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      im.setMatrixAt(i, m4.compose(v.set(x, ground(x, y) + LEVEL.AREA, -y), q.setFromEuler(e.set(0, h * 40, 0)), sc.set(w, 0.2 + hash(Math.floor(h * 7e5)) * 0.2, w)));
    });
    im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'grass_tufts'; im.userData.box = [x0, x1, y0, y1]; group.add(im);
  }
  group.userData.count = pts.length;
  group.userData.cull = (cam) => {   // (a tile wholly past 50 m has sunk into the lawn: not sent)
    const cx = cam.x, cy = -cam.z;
    for (const im of group.children) { const [x0, x1, y0, y1] = im.userData.box, dx = Math.max(x0 - cx, 0, cx - x1), dy = Math.max(y0 - cy, 0, cy - y1); im.visible = dx * dx + dy * dy < 50.5 * 50.5; }
  };
  return group;
}

// ------------------------------------------------------------------ contact shadows
/** a soft dark apron around every building footprint: cheap, baked-looking ambient occlusion */
export function buildContactShadows(W, ground, skip) {
  const pos = [], col = [], idx = [];
  for (const b of W.buildings) {
    if (b.canopy || b.minH > 2.5 || b.pts.length < 3 || skip(b)) continue;
    const signed = b.pts.reduce((s, [x, y], i) => { const [u, v] = b.pts[(i + 1) % b.pts.length]; return s + x * v - u * y; }, 0);
    const pts = signed < 0 ? [...b.pts].reverse() : b.pts, w = Math.min(2.2, 0.8 + b.h * 0.04);
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length], L = Math.hypot(bx - ax, by - ay); if (L < 0.2) continue;
      const nx = (by - ay) / L, ny = -(bx - ax) / L; // outward for CCW rings
      const k = pos.length / 3, z = (x, y) => ground(x, y) + LEVEL.TERRAIN + 0.03;
      pos.push(ax, z(ax, ay), -ay, bx, z(bx, by), -by, bx + nx * w, z(bx + nx * w, by + ny * w), -(by + ny * w), ax + nx * w, z(ax + nx * w, ay + ny * w), -(ay + ny * w));
      col.push(0, 0, 0, 0.5, 0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 0);
      idx.push(k, k + 2, k + 1, k, k + 3, k + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); g.setIndex(idx);
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const mesh = new THREE.Mesh(g, m); mesh.name = 'contact_shadows'; mesh.renderOrder = 1;
  return mesh;
}

// ------------------------------------------------------------------ trees
export const WIND = { value: 0 };   // seconds; drive.js advances it, the canopies sway with it
// Trees closer to the camera than this (metres) aren't drawn, so they never fill the screen. 0 = off. A clean cut, not a
// dithered fade: with the ink outlines a dither turned into black speckle all over the screen (tried in the game).
// drive.js turns it on only for the chase on foot, whose camera rides high behind you along tree-lined sidewalks and
// otherwise passes right through the canopies (checked in the running game: a screen full of leaves at the start).
export const NEAR_CUT = { value: 0 };
const nearCut = (sh) => {
  sh.uniforms.uNearCut = NEAR_CUT;
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uNearCut;')
    .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      if (uNearCut > 0.0 && length(vViewPosition) < uNearCut) discard;`);
};
function treeMaterials(tex) {
  const bark = new THREE.MeshStandardMaterial({ map: tex.bark, normalMap: tex.barkNor, roughness: 0.95, metalness: 0 });
  bark.onBeforeCompile = nearCut; bark.customProgramCacheKey = () => 'tree_bark';
  const leaves = new THREE.MeshStandardMaterial({ map: tex.leaves, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8, metalness: 0 });
  leaves.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = WIND;
    // vertex colour R = height in the canopy (0 low .. 1 top), G = per-card random: the top moves most
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uWind;\nattribute vec4 color;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vec3 ip = vec3(0.0);
        #ifdef USE_INSTANCING
          ip = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
        #endif
        float wh = color.r, wph = color.g * 6.2831 + ip.x * 0.11 + ip.z * 0.07;
        transformed.x += (sin(uWind * 1.4 + wph) * 0.09 + sin(uWind * 0.45 + ip.x * 0.02) * 0.07) * wh;
        transformed.z += cos(uWind * 1.1 + wph * 1.3) * 0.07 * wh;`);
    // late-September Atlanta: still summer green (the scans lean a little autumn)
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= vec3(0.84, 1.0, 0.74);');
    nearCut(sh);
  };
  leaves.customProgramCacheKey = () => 'tree_leaves';
  return { bark, leaves };
}

// ------------------------------------------------------------------ streetscape
const TREE_GREENS = [0x5f8a3e, 0x4f7a34, 0x6e9446, 0x587f3a, 0x7a9a4c, 0x4a6e30];
export function buildStreetscape(...a) { return drain(buildStreetscapeSteps(...a)); }
export function* buildStreetscapeSteps(W, ground, route, streets, props, isFree, trees, tex = {}) {   // (yields every few ms inside the long loops: steps.js)
  const due = slicer();
  seed = 7;   // the park trees' scatter starts from the same place on every build (a restart builds the city again in the same page)
  const put = { tree_round: [], tree_upright: [], lamp: [], signal: [], bench: [], bin: [], hydrant: [], shelter: [] };
  const onRoad = (x, y) => !!streets.index.covering(x, y, null, 0.6);
  // nothing gets planted under an elevated freeway deck
  const underDeck = (x, y) => {   // (an index loop: the same test as .some() with destructuring, which was most of this function's time)
    const decks = streets.freeway.decks;
    for (let i = 0; i < decks.length; i++) {
      const d = decks[i], ax = d[0], ay = d[1], bx = d[2], by = d[3], r = d[4];
      const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy || 1)));
      if (Math.hypot(x - ax - t * dx, y - ay - t * dy) < r) return true;
    }
    return false;
  };
  const add = (type, x, y, yaw, color = 0xffffff, scale = 1) => {
    if (!isFree(x, y) || underDeck(x, y)) return false;
    put[type].push([x, y, yaw, color, scale]); return true;
  };
  const crossings = (W.points || []).filter((p) => p[0] === 'crossing');
  const nearCrossing = (x, y, r) => crossings.some((c) => Math.abs(c[1] - x) < r && Math.abs(c[2] - y) < r);

  // along the drive: street trees every ~13 m and cobra-head lamps every ~34 m on both sidewalks
  for (const side of [1, -1]) {
    for (let s = 6; s < route.length; s += 13) {
      if (due()) yield 'streetscape';
      const hw = route.hw(s), p = route.at(s, side * (hw + 1.7));
      if (onRoad(p.x, p.y) || nearCrossing(p.x, p.y, 6) || hash(s * 7 + side) < 0.22) continue;
      add(hash(s + side * 3) < 0.7 ? 'tree_round' : 'tree_upright', p.x, p.y, hash(s) * 6.28, TREE_GREENS[(hash(s * 3 + side) * 6) | 0], 0.85 + hash(s * 5) * 0.35);
    }
    for (let s = 20 + (side > 0 ? 17 : 0); s < route.length; s += 34) {
      const hw = route.hw(s), p = route.at(s, side * (hw + 0.7));
      if (onRoad(p.x, p.y)) continue;
      add('lamp', p.x, p.y, p.a + (side > 0 ? -Math.PI / 2 : Math.PI / 2));   // arm reaches over the road
    }
  }
  // OSM trees / lamps / furniture everywhere in the play area
  for (const [kind, x, y] of W.points || []) {
    if (due()) yield 'streetscape';
    if (kind === 'tree') add(hash(x * 13 + y) < 0.75 ? 'tree_round' : 'tree_upright', x, y, hash(x) * 6.28, TREE_GREENS[(hash(y) * 6) | 0], 0.9 + hash(x + y) * 0.4);
    if (kind === 'bench') add('bench', x, y, hash(x) * 6.28);
    if (kind === 'bin') add('bin', x, y, 0);
    if (kind === 'hydrant') add('hydrant', x, y, 0);
    if (kind === 'lamp' || kind === 'bus_stop') {
      const s = streets.index.nearest(x, y, 25);
      if (!s) continue;
      const [ax, ay, bx, by] = s, t = ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2 || 1);
      const cx = ax + (bx - ax) * t, cy = ay + (by - ay) * t;                 // closest road point → face it
      const yaw = Math.atan2(cy - y, cx - x);
      if (kind === 'lamp') add('lamp', x, y, yaw); else add('shelter', x, y, yaw + Math.PI);
    }
  }
  // parks get proper tree cover
  for (const a of W.areas || []) {
    if (due()) yield 'streetscape';
    if (!/park|wood/.test(a.kind)) continue;
    const A = polyArea(a.pts), n = Math.min(60, Math.floor(A / (a.kind === 'wood' ? 60 : 170)));
    let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
    for (const [x, y] of a.pts) { minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y); }
    for (let k = 0, tries = 0; k < n && tries < n * 6; tries++) {
      const x = minX + rand() * (maxX - minX), y = minY + rand() * (maxY - minY);
      if (!pointInPoly(x, y, a.pts) || onRoad(x, y)) continue;
      if (add(rand() < 0.8 ? 'tree_round' : 'tree_upright', x, y, rand() * 6.28, TREE_GREENS[(rand() * 6) | 0], 0.8 + rand() * 0.6)) k++;
    }
  }
  // traffic signals: cluster OSM signal nodes into intersections; on the drive, a mast arm on the far-right
  // corner for each direction of travel, reaching over its lanes
  const sig = (W.points || []).filter((p) => p[0] === 'signal' && route.distTo(p[1], p[2]) < 14);
  const done = [], signals = [];              // signals: every signalised intersection on the route and its masts
  for (const [, x, y] of sig) {
    if (done.some(([dx, dy]) => Math.hypot(dx - x, dy - y) < 30)) continue;
    done.push([x, y]);
    const { s } = route.project(x, y), hw = route.hw(s), node = { s, masts: [] };
    for (const dir of [1, -1]) {           // dir 1: our direction of travel; -1: oncoming
      const p = route.at(s + dir * 11, -dir * (hw + 1.1));
      // model: arm +Y, heads face -X. Map +X → travel direction, +Y → across the road (to the travel's left)
      const yaw = p.a + (dir > 0 ? Math.PI / 2 : -Math.PI / 2);
      if (!onRoad(p.x, p.y) && add('signal', p.x, p.y, yaw)) node.masts.push({ dir, x: p.x, y: p.y, z: ground(p.x, p.y) + LEVEL.TERRAIN, yaw });
    }
    signals.push(node);
  }

  // instanced meshes (one draw per prop type)
  const mat = propMaterial(), group = new THREE.Group(); group.name = 'streetscape';
  const GEO = { tree_round: 'prop_tree_round', tree_upright: 'prop_tree_upright', lamp: 'prop_lamp', signal: 'prop_signal',
    bench: 'prop_bench', bin: 'prop_bin', hydrant: 'prop_hydrant', shelter: 'prop_shelter' };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), c = new THREE.Color();
  const treeMats = trees && tex.leaves ? treeMaterials(tex) : null, white = new THREE.Color(1, 1, 1);
  for (const [type, list] of Object.entries(put)) {
    if (!list.length) continue;
    if (treeMats && /^tree_/.test(type)) {   // real trees: bark trunk + leaf-card canopy (blender_trees.py)
      // in 150 m tiles, so the camera (and the sun's shadow pass) skip every tile it can't see: phones draw a
      // fraction of the ~1900 trees instead of all of them
      const trunkGeo = bakedGeometry(trees, type + '_trunk'), crownGeo = bakedGeometry(trees, type + '_leaves'), tiles = new Map();
      for (const it of list) { const k = Math.floor(it[0] / 150) + ',' + Math.floor(it[1] / 150); (tiles.get(k) || tiles.set(k, []).get(k)).push(it); }
      for (const chunk of tiles.values()) {
        const trunk = new THREE.InstancedMesh(trunkGeo, treeMats.bark, chunk.length), crown = new THREE.InstancedMesh(crownGeo, treeMats.leaves, chunk.length);
        chunk.forEach(([x, y, yaw, color, sc], i) => {
          m4.compose(new THREE.Vector3(x, ground(x, y) + LEVEL.TERRAIN, -y), q.setFromEuler(e.set(0, yaw, 0)), new THREE.Vector3(sc, sc * (0.92 + hash(x + y) * 0.16), sc));
          trunk.setMatrixAt(i, m4); crown.setMatrixAt(i, m4);
          crown.setColorAt(i, c.set(color).lerp(white, 0.62));      // each tree a slightly different green
        });
        for (const im of [trunk, crown]) { im.castShadow = true; im.receiveShadow = true; im.computeBoundingSphere(); group.add(im); }
        trunk.name = 'street_' + type; crown.name = 'tree_leaves_' + type;
      }
      continue;
    }
    const im = new THREE.InstancedMesh(bakedGeometry(props, GEO[type]), mat, list.length);
    list.forEach(([x, y, yaw, color, sc], i) => {
      im.setMatrixAt(i, m4.compose(new THREE.Vector3(x, ground(x, y) + LEVEL.TERRAIN, -y), q.setFromEuler(e.set(0, yaw - Math.PI / 2, 0)), new THREE.Vector3(sc, sc, sc)));
      im.setColorAt(i, c.set(color));
    });
    im.castShadow = true; im.receiveShadow = true; im.name = 'street_' + type; group.add(im);
  }
  group.userData.counts = Object.fromEntries(Object.entries(put).map(([k, v]) => [k, v.length]));
  group.userData.placed = put;   // positions of every street prop (the crowd walks round them)
  group.userData.signals = signals;   // (signals.js runs them)
  return group;
}

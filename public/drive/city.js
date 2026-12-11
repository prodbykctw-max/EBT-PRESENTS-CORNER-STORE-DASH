// Runtime city: builds the whole of downtown from world.json (≈0.5 MB) instead of shipping a heavy city model.
// This file owns the buildings and orchestrates the rest: streets + freeway (roads.js), terrain, land cover,
// contact shadows and streetscape (landscape.js). Only the hand-made hero row and props come from glTF.
// Frames: world.json is metres, +x east, +y north, z up. three.js is X = x, Y = z, Z = -y.
import * as THREE from './vendor/three.module.min.js';
import { LEVEL } from './levels.js';
import { buildStreetsSteps } from './roads.js';
import { widenSidewalksSteps, SIDEWALK, bakedSetback } from './setback.js';
import { buildTerrain, buildCoverSteps, buildContactShadows, buildStreetscapeSteps, buildGrass, pointInPoly } from './landscape.js';
import { drain, slicer } from './steps.js';
export { pointInPoly };

export const toV3 = (x, y, z = 0) => new THREE.Vector3(x, z, -y);

/** THE height function of the world. The DEM is resampled onto an 8 m grid (bilinear, once) and ground(x, y)
 *  interpolates that grid with exactly the same two triangles per cell (diagonal i,j → i+1,j+1) that the
 *  terrain mesh is built from. So anything placed at ground(x, y) is ON the rendered terrain — not a smooth
 *  formula that disagrees with the flat triangles by up to half a metre on Atlanta's hills. */
/* The ground's shape (Dec 11 2026; owner: "the hill transition at the start of the driving game is weird and the movement for the runner seems warped, like the geometry is off").
   The elevation (Copernicus via Open-Meteo, world.json) is a SURFACE model in whole metres, on a 40 m grid that is often 80 m data repeated: downtown it reads rooftops as
   ground (Woodruff Park at Peachtree / Auburn sat in a 14 m pit between building tops), and a straight blend between its points made flat 40 m shelves joined by steep
   ramps, so the run began flat and broke into a 28% drop (the city's steepest: 48%). smoothGround: two passes of a 3 x 3 tent blur on the 40 m grid, then a Catmull-Rom
   (curved, continuous-slope) fit between the points: the route's steepest grade is 10%, the city's 16%; the freeway decks already stand on a smoother copy (grade, below).
   Around the corner store the ground stays exactly as it was (heroBlend), because hero.glb's sidewalk slab and floors were modelled on the old ground
   (drive/tools/blender_hero_row.py). ?terrain=old: the old ground everywhere, to compare. */
const TERRAIN = (() => { try { return new URLSearchParams(globalThis.location?.search || '').get('terrain'); } catch { return null; } })();
const TERRAIN_SMOOTH = { passes: 2 };
function smoothGround(E) {
  let Z = Float32Array.from(E.z);
  for (let p = 0; p < TERRAIN_SMOOTH.passes; p++) {
    const n = new Float32Array(Z.length);
    for (let j = 0; j < E.gy; j++) for (let i = 0; i < E.gx; i++) {
      let a = 0, c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= E.gx || jj >= E.gy) continue;
        const w = (2 - Math.abs(di)) * (2 - Math.abs(dj)); a += Z[jj * E.gx + ii] * w; c += w;
      }
      n[j * E.gx + i] = a / c;
    }
    Z = n;
  }
  const q = (a, b) => Z[Math.min(Math.max(b, 0), E.gy - 1) * E.gx + Math.min(Math.max(a, 0), E.gx - 1)];
  const cr = (p0, p1, p2, p3, t) => 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t * t * t);
  return (x, y) => {
    const fx = Math.min(Math.max((x - E.x0) / E.step, 0), E.gx - 1.001), fy = Math.min(Math.max((y - E.y0) / E.step, 0), E.gy - 1.001);
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j;
    const r0 = cr(q(i - 1, j - 1), q(i, j - 1), q(i + 1, j - 1), q(i + 2, j - 1), u), r1 = cr(q(i - 1, j), q(i, j), q(i + 1, j), q(i + 2, j), u);
    const r2 = cr(q(i - 1, j + 1), q(i, j + 1), q(i + 1, j + 1), q(i + 2, j + 1), u), r3 = cr(q(i - 1, j + 2), q(i, j + 2), q(i + 1, j + 2), q(i + 2, j + 2), u);
    return cr(r0, r1, r2, r3, v);
  };
}
// 0 on and around the hand-built row (the old ground, exactly), 1 from 60 m out, a smooth ramp between
const HERO_KEEP = { pad: 24, fade: 60 };
function heroBlend(x, y) {
  const dx = Math.max(-21 - HERO_KEEP.pad - x, 0, x - 35 - HERO_KEEP.pad), dy = Math.max(-12 - HERO_KEEP.pad - y, 0, y - 4 - HERO_KEEP.pad);
  const t = Math.min(1, Math.hypot(dx, dy) / HERO_KEEP.fade);
  return t * t * (3 - 2 * t);
}
export function makeGround(W, STEP = 8, PAD = 400) {
  const E = W.elevation;
  const bil = (x, y) => {
    const fx = Math.min(Math.max((x - E.x0) / E.step, 0), E.gx - 1.001);
    const fy = Math.min(Math.max((y - E.y0) / E.step, 0), E.gy - 1.001);
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, Z = (a, b) => E.z[b * E.gx + a];
    return (Z(i, j) * (1 - u) + Z(i + 1, j) * u) * (1 - v) + (Z(i, j + 1) * (1 - u) + Z(i + 1, j + 1) * u) * v;
  };
  const x0 = E.x0 - PAD, y0 = E.y0 - PAD;
  const nx = Math.ceil(((E.gx - 1) * E.step + 2 * PAD) / STEP), ny = Math.ceil(((E.gy - 1) * E.step + 2 * PAD) / STEP);
  const H = new Float32Array((nx + 1) * (ny + 1));
  const smooth = TERRAIN === 'old' ? null : smoothGround(E);
  for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
    const x = x0 + i * STEP, y = y0 + j * STEP, old = bil(x, y);
    H[j * (nx + 1) + i] = smooth ? old + (smooth(x, y) - old) * heroBlend(x, y) : old;
  }
  const ground = (x, y) => {
    const fx = Math.min(Math.max((x - x0) / STEP, 0), nx - 1e-6), fy = Math.min(Math.max((y - y0) / STEP, 0), ny - 1e-6);
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, r = nx + 1;
    const h00 = H[j * r + i], h10 = H[j * r + i + 1], h01 = H[(j + 1) * r + i], h11 = H[(j + 1) * r + i + 1];
    return u >= v ? h00 + u * (h10 - h00) + v * (h11 - h10) : h00 + v * (h01 - h00) + u * (h11 - h01);
  };
  ground.grid = { x0, y0, step: STEP, nx, ny, H };
  // freeway grade surface: the smooth 40 m DEM. Every deck is "grade + h", so overlapping decks (a ramp
  // merging into the Connector) share one surface instead of each following the bumps under its own centre line
  // blurred over ~120 m (3 passes of a 3×3 box on the 40 m DEM) so decks are near-level across their width
  let Z = Float32Array.from(E.z);
  for (let pass = 0; pass < 3; pass++) {
    const nz = new Float32Array(Z.length);
    for (let j = 0; j < E.gy; j++) for (let i = 0; i < E.gx; i++) {
      let a = 0, c = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj; if (ii < 0 || jj < 0 || ii >= E.gx || jj >= E.gy) continue; a += Z[jj * E.gx + ii]; c++;
      }
      nz[j * E.gx + i] = a / c;
    }
    Z = nz;
  }
  ground.grade = (x, y) => {
    const fx = Math.min(Math.max((x - E.x0) / E.step, 0), E.gx - 1.001), fy = Math.min(Math.max((y - E.y0) / E.step, 0), E.gy - 1.001);
    const i = fx | 0, j = fy | 0, u = fx - i, v = fy - j, q = (a, b) => Z[b * E.gx + a];
    return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v;
  };
  return ground;
}

// Deterministic per-building randomness, so the city looks the same every run.
const hash = (n) => { n = (n ^ 61) ^ (n >>> 16); n = Math.imul(n, 9); n ^= n >>> 4; n = Math.imul(n, 0x27d4eb2d); return ((n ^ (n >>> 15)) >>> 0) / 4294967296; };

// Hero row footprint in world coords (row frame x∈[-35,21], y∈[-4,12], rotated 180° → world).
export const HERO_BOX = { x0: -21, x1: 35, y0: -12, y1: 4 };
const inHero = (x, y) => x > HERO_BOX.x0 - 4 && x < HERO_BOX.x1 + 4 && y > HERO_BOX.y0 - 6 && y < HERO_BOX.y1 + 2;
/** the buildings the wide sidewalks leave alone (the hand-built row stands there: setBackHero moves that), and what of this the baked set-back depends on */
export const heroSetbackSkip = (b) => { let cx = 0, cy = 0; for (const [x, y] of b.pts) { cx += x; cy += y; } return inHero(cx / b.pts.length, cy / b.pts.length); };
export const SETBACK_EXTRA = heroSetbackSkip.toString() + inHero.toString() + JSON.stringify(HERO_BOX);

/** Wide sidewalks at the corner store (setback.js is the same job for the OSM buildings): the hand-built row (hero.glb) stood with its front wall (y = HERO_BOX.y1) 0.7 m from the
 *  curb, a facade on the curb: it is moved straight back (along -y) until the narrowest part of the walk, curb back to front wall, is `T` metres. Everything of the row moves
 *  with it: the three shops, their roof, parapet and rooftop units (`HERO_` `ROOF_` `PARAPET_` `RTU_`; the doors line up with the parking space as before, only the depth changes).
 *  The row's own sidewalk slab (`SIDEWALK_hero`, 0.15 m above the ground) grows back to the new front wall, its texture running on at the same scale, so the walk is slab all the way
 *  to the curb. The street-name sign and its pole (`SIGN_`), which stood in the parking lane (y 7.1, 2.4 m into the road: the slab it was made for ended at a curb that is no
 *  longer there), is put back on the walk, T-independent, 0.6 m behind the back of the curb, and returned as a pole for the crowd and the runner to walk round.
 *  Moves nodes and rewrites the slab's vertices in place; makes no three.js object (no Math.random). Returns { dy (m, negative: how far back), front (the new front wall's y), poles: [[x, y]] }. */
export function setBackHero(root, route, T = SIDEWALK.W) {
  const curbBack = (x) => {   // y of the back of the right-hand curb at world x, along the route
    let best = null;
    for (let s = 0; s < route.length; s += 0.5) { const p = route.at(s, -(route.hw(s) + SIDEWALK.CURB)); if (best === null || Math.abs(p.x - x) < Math.abs(best.x - x)) best = p; }
    return best.y;
  };
  let narrowest = Infinity;
  for (let x = HERO_BOX.x0; x <= HERO_BOX.x1 + 0.01; x += 1) narrowest = Math.min(narrowest, curbBack(x));
  const dy = Math.min(0, narrowest - T - HERO_BOX.y1), front = HERO_BOX.y1 + dy;
  root.updateMatrixWorld(true);
  const POLE_BACK = 0.6, poles = [], pole0 = root.children.find((o) => /^SIGN_pole/.test(o.name)), SIGN_Y = pole0 ? -pole0.position.z : 7.1;   // (the pole's own y: the blade and its text sit on it)
  for (const o of root.children) {
    if (/^SIDEWALK_/.test(o.name)) {
      // the slab's back face (world y 3.9, under the old front wall) goes back to just under the new one; its end faces and top and bottom run on, their UV in metres (u = -x, v = y + 1 on the top and bottom)
      const g = o.geometry, P = g.attributes.position, U = g.attributes.uv, Nn = g.attributes.normal, inv = new THREE.Matrix4().copy(o.matrixWorld).invert(), v = new THREE.Vector3();
      const back = Math.min(...Array.from({ length: P.count }, (_, i) => -v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld).z));
      const to = front - 0.1;
      for (let i = 0; i < P.count; i++) {
        v.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld);
        if (Math.abs(-v.z - back) > 0.01) continue;
        v.z = -to; v.applyMatrix4(inv); P.setXYZ(i, v.x, v.y, v.z);
        if (Math.abs(Nn.getY(i)) > 0.5) U.setY(i, to + 1.0);        // top and bottom
        else if (Math.abs(Nn.getX(i)) > 0.5) U.setX(i, -to);          // the end faces
      }
      P.needsUpdate = U.needsUpdate = true; g.computeBoundingBox(); g.computeBoundingSphere();
    } else if (/^SIGN/.test(o.name)) {
      const x = o.position.x, y = curbBack(x) - POLE_BACK;
      o.position.z -= y - SIGN_Y;
      if (/^SIGN_pole/.test(o.name)) poles.push([x, y]);
    } else if (/^(HERO|ROOF|PARAPET|RTU)_/.test(o.name)) o.position.z -= dy;
  }
  root.updateMatrixWorld(true);
  return { dy, front, poles };
}

// ---------------- buildings: merged walls with a procedural facade shader + textured roofs ----------------
// GTA Chinatown Wars palette: comic, sunny and saturated rather than photographic
const PALETTE = { // [r,g,b] wall tints by style
  brick: [[0.78, 0.3, 0.2], [0.66, 0.24, 0.17], [0.86, 0.42, 0.26], [0.58, 0.2, 0.2]],
  stucco: [[0.62, 0.86, 0.72], [0.98, 0.72, 0.52], [0.96, 0.62, 0.7], [0.98, 0.88, 0.5], [0.58, 0.78, 0.95]],
  office: [[0.9, 0.82, 0.62], [0.55, 0.72, 0.9], [0.95, 0.6, 0.48], [0.7, 0.86, 0.76]],
  tower: [[0.2, 0.55, 0.65], [0.22, 0.42, 0.7], [0.3, 0.62, 0.62], [0.26, 0.36, 0.58]],
};

const ROOFS = [[0.38, 0.62, 0.62], [0.82, 0.46, 0.3], [0.94, 0.94, 0.9], [0.6, 0.62, 0.66], [0.9, 0.78, 0.46], [0.4, 0.44, 0.6]];

function styleOf(b, r) {
  if (b.h >= 45) return 3;                                  // glass tower
  if (b.h >= 20 || /office|hotel|university|hospital/.test(b.type)) return 2;
  return r < 0.55 ? 0 : 1;                                  // brick or stucco low-rise (Sweet Auburn)
}

function buildBuildings(W, tex, ground) {
  const wall = { pos: [], uv: [], col: [], info: [], idx: [] }, roof = { pos: [], uv: [], col: [], idx: [] };
  const colliders = [], rtu = [], edges = [];
  for (const b of W.buildings) {
    if (b.pts.length < 3) continue;
    // counter-clockwise rings (seen from above) give outward-facing walls; OSM mixes both
    const signed = b.pts.reduce((s, [x, y], i) => { const [u, v] = b.pts[(i + 1) % b.pts.length]; return s + x * v - u * y; }, 0);
    const pts = signed < 0 ? [...b.pts].reverse() : b.pts;
    let cx = 0, cy = 0; for (const [x, y] of pts) { cx += x; cy += y; } cx /= pts.length; cy /= pts.length;
    if (inHero(cx, cy)) continue;                           // the hand-built row replaces these lots
    const r = hash(b.id % 2147483647), style = styleOf(b, r);
    const pal = Object.values(PALETTE)[style], tint = pal[(r * pal.length) | 0];
    const z0 = b.base + LEVEL.TERRAIN - 0.6 + (b.canopy ? b.h - 0.6 : (b.minH || 0)), z1 = b.base + b.h; // walls start below grade: never float
    // walls
    let run = 0;
    for (let i = 0; i < pts.length; i++) {
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      const L = Math.hypot(bx - ax, by - ay); if (L < 0.05) continue;
      const k = wall.pos.length / 3;
      wall.pos.push(ax, z0, -ay, bx, z0, -by, bx, z1, -by, ax, z1, -ay);
      wall.uv.push(run, z0 - b.base, run + L, z0 - b.base, run + L, z1 - b.base, run, z1 - b.base);
      for (let q = 0; q < 4; q++) { wall.col.push(...tint); wall.info.push(style, b.h, r); }
      wall.idx.push(k, k + 1, k + 2, k, k + 2, k + 3);
      run += L;
    }
    // roof (triangulated footprint)
    const contour = pts.map(([x, y]) => new THREE.Vector2(x, y));
    const tris = THREE.ShapeUtils.triangulateShape(contour, []);
    // commercial roofing reads very differently from pavement: gravel, tar, white TPO membrane, tan
    const k = roof.pos.length / 3, rc = ROOFS[(hash(b.id * 7 + 3) * ROOFS.length) | 0];
    for (const [x, y] of pts) { roof.pos.push(x, z1, -y); roof.uv.push(x / 8, y / 8); roof.col.push(...rc); }
    for (let i = 0; i < pts.length; i++) { // roof outline: crisp building edges from overhead
      const [ax, ay] = pts[i], [bx, by] = pts[(i + 1) % pts.length];
      edges.push(ax, z1 + 0.05, -ay, bx, z1 + 0.05, -by);
    }
    for (const t of tris) { // OSM rings wind both ways: make every roof triangle face up (+Y)
      const [a, b, c] = t.map((q) => pts[q]);
      // y-component of (B-A)×(C-A) once mapped to three space (x, z, -y)
      const upY = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      roof.idx.push(...(upY > 0 ? [k + t[0], k + t[1], k + t[2]] : [k + t[0], k + t[2], k + t[1]]));
    }
    // collision: everything solid except drive-under canopies
    if (!b.canopy && !(b.minH > 2.5)) colliders.push(pts); // you can drive under canopies and raised floors
    // rooftop units: the detail a top-down camera actually sees
    if (b.h < 60 && !b.canopy) {
      const area = Math.abs(pts.reduce((s, [x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return s + x * v - u * y; }, 0)) / 2;
      const n = Math.min(6, Math.floor(area / 180) + (r > 0.5 ? 1 : 0));
      for (let q = 0; q < n; q++) {
        const px = cx + (hash(b.id + q * 7) - 0.5) * Math.sqrt(area) * 0.5, py = cy + (hash(b.id + q * 13) - 0.5) * Math.sqrt(area) * 0.5;
        if (pointInPoly(px, py, pts)) rtu.push([px, py, z1, 1.4 + hash(b.id + q) * 1.6, 1 + hash(b.id * 3 + q) * 1.2, hash(b.id + q * 5) * Math.PI]);
      }
    }
  }
  const geo = (d, extra) => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(d.pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(d.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(d.col, 3));
    if (extra) g.setAttribute('aInfo', new THREE.Float32BufferAttribute(d.info, 3));
    g.setIndex(d.idx); g.computeVertexNormals(); return g;
  };
  const wallMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0 });
  wallMat.onBeforeCompile = (sh) => {
    sh.uniforms.tBrick = { value: tex.brick }; sh.uniforms.tConcrete = { value: tex.concrete };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aInfo; varying vec3 vInfo; varying vec2 vFac;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvInfo = aInfo; vFac = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D tBrick; uniform sampler2D tConcrete; varying vec3 vInfo; varying vec2 vFac;
        float h21(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float isGlass = 0.0;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float style = vInfo.x, height = vInfo.y, seed = vInfo.z;
        vec3 wallTex = style < 0.5 ? texture2D(tBrick, vFac / 2.2).rgb * 1.9 : texture2D(tConcrete, vFac / 4.0).rgb * 1.5;
        diffuseColor.rgb *= wallTex;
        float floorH = style > 2.5 ? 3.9 : 3.6, bay = style > 2.5 ? 1.55 : (style > 1.5 ? 2.4 : 3.0);
        vec2 cell = vec2(fract(vFac.x / bay), fract(vFac.y / floorH));
        vec2 id = vec2(floor(vFac.x / bay), floor(vFac.y / floorH));
        vec2 lo = style > 2.5 ? vec2(0.04, 0.06) : style > 1.5 ? vec2(0.12, 0.22) : vec2(0.22, 0.3);
        vec2 hi = style > 2.5 ? vec2(0.96, 0.94) : style > 1.5 ? vec2(0.88, 0.82) : vec2(0.78, 0.84);
        if (id.y < 0.5 && style < 2.5) { lo = vec2(0.05, 0.08); hi = vec2(0.95, 0.78); } // storefront glass on the ground floor
        vec2 aa = fwidth(vFac / vec2(bay, floorH)) * 1.2;
        float win = smoothstep(lo.x, lo.x + aa.x, cell.x) * (1.0 - smoothstep(hi.x - aa.x, hi.x, cell.x))
                  * smoothstep(lo.y, lo.y + aa.y, cell.y) * (1.0 - smoothstep(hi.y - aa.y, hi.y, cell.y));
        win *= step(0.0, vFac.y) * (1.0 - step(height - 0.9, vFac.y));  // no windows in the parapet
        float rnd = h21(id + seed * 91.0);
        vec3 glass = mix(vec3(0.05, 0.07, 0.09), vec3(0.16, 0.2, 0.25), rnd);
        if (rnd > 0.9) glass = vec3(0.55, 0.47, 0.34);                  // blinds / lit interiors
        diffuseColor.rgb = mix(diffuseColor.rgb, glass, win);
        diffuseColor.rgb *= mix(1.0, 0.8, (1.0 - smoothstep(0.0, 0.25, vFac.y)));  // grime at street level
        isGlass = win;`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.1, isGlass);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor = mix(metalnessFactor, 0.55, isGlass);');
  };
  const walls = new THREE.Mesh(geo(wall, true), wallMat); walls.castShadow = walls.receiveShadow = true; walls.name = 'walls';
  const roofMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: tex.roof, roughness: 0.9 });
  // keep the texture's grain but let the per-building roof colour lead
  roofMat.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.5);');
  };
  const roofs = new THREE.Mesh(geo(roof), roofMat); roofs.castShadow = roofs.receiveShadow = true; roofs.name = 'roofs';
  const units = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0xa9adb1, roughness: 0.45, metalness: 0.4 }), rtu.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  rtu.forEach(([x, y, z, sx, sy, rot], i) => units.setMatrixAt(i, m4.compose(new THREE.Vector3(x, z + 0.55, -y), q.setFromEuler(e.set(0, rot, 0)), new THREE.Vector3(sx, 1.1, sy))));
  units.castShadow = true; units.name = 'rooftop_units';
  const eg = new THREE.BufferGeometry(); eg.setAttribute('position', new THREE.Float32BufferAttribute(edges, 3));
  const outline = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ color: 0x15171a, transparent: true, opacity: 0.85 }));
  outline.name = 'roof_edges';
  return { group: new THREE.Group().add(walls, roofs, units, outline), colliders };
}


/** the walls people must keep off: every drawn building's footprint edges (ax, ay, bx, by). The hero row's lots are not built
 *  (the hand-built row replaces them, see inHero), so their footprints are not walls; canopies are overhead, not walls. */
export function wallSegments(W) {
  const out = [];
  for (const b of W.buildings) {
    if (b.canopy || b.pts.length < 3) continue;
    let cx = 0, cy = 0; for (const [x, y] of b.pts) { cx += x; cy += y; } cx /= b.pts.length; cy /= b.pts.length;
    if (inHero(cx, cy)) continue;
    for (let i = 0; i < b.pts.length; i++) { const [ax, ay] = b.pts[i], [bx, by] = b.pts[(i + 1) % b.pts.length]; if (Math.hypot(bx - ax, by - ay) >= 0.05) out.push(ax, ay, bx, by); }
  }
  return Float32Array.from(out);
}

/** the footprints (rings of [x, y]) of every building that is drawn and solid: the walls above without the hero lots and canopies. roam.js uses them as the "never inside a
 *  building" check on top of the wall segments. (Not isFree: its hero box also covers the store's front sidewalk, where you can run.) */
export function solidFootprints(W) {
  const out = [];
  for (const b of W.buildings) {
    if (b.canopy || b.pts.length < 3) continue;
    let cx = 0, cy = 0; for (const [x, y] of b.pts) { cx += x; cy += y; } cx /= b.pts.length; cy /= b.pts.length;
    if (inHero(cx, cy)) continue;
    out.push(b.pts);
  }
  return out;
}

/** footprint grid: "is this spot inside a building?" (for placing trees, lamps, benches) */
function footprintIndex(W) {
  const cell = 40, g = new Map();
  for (const b of W.buildings) {
    if (b.canopy) continue;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (const [x, y] of b.pts) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); }
    for (let gx = Math.floor(x0 / cell); gx <= Math.floor(x1 / cell); gx++) for (let gy = Math.floor(y0 / cell); gy <= Math.floor(y1 / cell); gy++) {
      const k = gx + ',' + gy; if (!g.has(k)) g.set(k, []); g.get(k).push(b.pts);
    }
  }
  return (x, y) => !(g.get(Math.floor(x / cell) + ',' + Math.floor(y / cell)) || []).some((p) => pointInPoly(x, y, p));
}

/** The city, built in one go. (Same code as buildCitySteps, run to the end without stopping.) */
export function buildCity(W, tex, ground, route, props, trees) {
  const it = buildCitySteps(W, tex, ground, route, props, trees);
  let r = it.next(); while (!r.done) r = it.next();
  return r.value;
}
/** The same build as a generator that yields between its parts (name of the part just finished), so a caller that wants to keep the page responsive (the drive's
 *  background prepare, drive.js) can give the browser a turn between them. The order of every call, and so of every Math.random draw and every object id, is the one buildCity always had. */
export function* buildCitySteps(W, tex, ground, route, props, trees) {
  // wide sidewalks (setback.js): every drawn building is set back from the curbs BEFORE anything reads W.buildings (the walls and roofs below, the walls and footprints the
  // runner and the crowd are kept out of, the contact shadows, the "is this spot free" grid): the street is not touched. (Idempotent: a second build finds nothing left to move.)
  const sidewalks = bakedSetback(W, SETBACK_EXTRA) || (yield* widenSidewalksSteps(W, route, { skip: heroSetbackSkip }));   // (setback.json when it was made from this world: setback.js bakedSetback)
  const b = buildBuildings(W, tex, ground); yield 'buildings';
  const streets = yield* buildStreetsSteps(W, ground, route, tex); yield 'streets';
  const outside = footprintIndex(W);
  const isFree = (x, y) => outside(x, y) && !inHero(x, y);
  const streetscape = yield* buildStreetscapeSteps(W, ground, route, streets, props, isFree, trees, tex); yield 'streetscape';
  const group = new THREE.Group();
  // (built in this order, as before: material and object ids, which three.js sorts draws by, stay the same)
  const terrain = buildTerrain(W, tex, ground); yield 'terrain';
  const cover = yield* buildCoverSteps(W, ground, tex, streets); yield 'cover';
  const contact = buildContactShadows(W, ground, (bd) => { let cx = 0, cy = 0; for (const [x, y] of bd.pts) { cx += x; cy += y; } return inHero(cx / bd.pts.length, cy / bd.pts.length); }); yield 'contact';
  const grass = buildGrass(W, ground, route, streets, isFree, tex); yield 'grass';
  group.add(terrain, cover, contact, streets.group, streets.freeway.group, b.group, streetscape, grass);

  yield* tileForCullingSteps(group); yield 'tiles';
  // what lies flat on the terrain (lawns, lots, streets, curbs, crosswalks, contact shadows): past the end of the fog
  // it is drawn in nothing but the fog colour, exactly the colour of the terrain under it there, so it can be skipped
  const flatOnly = [], corner = new THREE.Vector3();
  group.traverse((o) => { if (o.isMesh && !o.isInstancedMesh && o.visible && FLAT.test(o.name)) flatOnly.push(o); });   // (not the hidden originals of tiles)
  for (const o of flatOnly) { o.updateMatrixWorld(true); o.userData.wbox = (o.geometry.boundingBox || (o.geometry.computeBoundingBox(), o.geometry.boundingBox)).clone().applyMatrix4(o.matrixWorld); }
  const grassCull = grass.userData.cull || (() => {});
  /** per frame, just before drawing (see drive.js) */
  const cull = (camera, fog) => {
    grassCull(camera.position);
    if (!fog || !fog.isFog) return;
    // Three.js fogs by depth along the view direction, not distance: anything further than fog.far / cos(angle of
    // the screen's corners off the view axis) is past the fog's end wherever it shows on screen. (+5 m to spare)
    let minCos = 1;
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
      corner.set(x, y, 1).applyMatrix4(camera.projectionMatrixInverse);
      minCos = Math.min(minCos, -corner.z / corner.length());
    }
    const far = fog.far / Math.max(0.2, minCos) + 5, far2 = far * far, p = camera.position;
    for (const o of flatOnly) o.visible = o.userData.wbox.distanceToPoint(p) ** 2 < far2;
  };
  return { group, ground, streets, freeway: streets.freeway, surfaces: streets.surfaces, isFree, sidewalks, walls: wallSegments(W), footprints: solidFootprints(W), furniture: streetscape.userData.placed, signals: streetscape.userData.signals, cull };
}
const FLAT = /^(cover_.*|roads|roads_tile|route_road|route_road_tile|curbs|curbs_tile|junctions|junctions_tile|crosswalks|crosswalks_tile|contact_shadows|contact_shadows_tile)$/;

/** The big static city meshes (every road in downtown, the whole terrain, all the curbs, the freeway, the walls)
 *  were each ONE mesh, so the camera and the sun's shadow pass drew all of each, every frame, wherever you were:
 *  ~1.5 million triangles a frame, most of them behind the camera or kilometres off to the side. Each is now also
 *  drawn as square tiles (`cell` metres) so three.js skips every tile the camera (or the shadow camera) can't see.
 *  The tiles share the original's vertex buffers (each tile is only a list of which triangles are its own, in the
 *  original order), so the picture is the same triangles with the same materials and no vertex data is copied.
 *  The original stays in the scene, hidden: raycasts (the birds' roof heights) and the QA scanner still find it by
 *  name, and three.js never draws or uploads a hidden mesh. */
export function tileForCulling(root, opts) { return drain(tileForCullingSteps(root, opts)); }
export function* tileForCullingSteps(root, { cell = 300, minTris = 30000 } = {}) {
  const big = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh || o.isSkinnedMesh || !o.visible || !o.frustumCulled || o.children.length) return;
    const g = o.geometry, tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    if (tris >= minTris && !g.morphAttributes.position && !g.groups.length) big.push(o);
  });
  for (const o of big) {
    const tiles = yield* splitMeshSteps(o, cell);
    if (tiles.length < 2) continue;
    for (const tile of tiles) {
      tile.name = o.name + '_tile';
      Object.assign(tile, { castShadow: o.castShadow, receiveShadow: o.receiveShadow, renderOrder: o.renderOrder,
        customDepthMaterial: o.customDepthMaterial, customDistanceMaterial: o.customDistanceMaterial });
      tile.layers.mask = o.layers.mask;
      o.parent.add(tile);
    }
    o.visible = false;
    o.layers.set(31);   // (and out of raycasts: the tiles answer those, see rayTargets)
  }
}

/** a mesh's triangles grouped into square tiles (world x/z, `cell` metres) as meshes of their own that share its
 *  vertex buffers and material: each tile is just the list of its triangles, in the original order, with bounds of
 *  its own (three.js would measure the whole shared vertex buffer). Not added to anything. */
export function splitMesh(o, cell) { return drain(splitMeshSteps(o, cell)); }
export function* splitMeshSteps(o, cell) {
  const due = slicer();
  const g = o.geometry, P = g.attributes.position, I = g.index ? g.index.array : null, n = I ? I.length : P.count;
  o.updateMatrixWorld(true);
  const m = o.matrixWorld.elements, cells = new Map();
  // (a plain, not normalized, not interleaved xyz attribute: read its array directly, the very numbers getX/getY/getZ return)
  const A = !P.isInterleavedBufferAttribute && !P.normalized && P.itemSize === 3 ? P.array : null;
  for (let k = 0; k < n; k += 3) {
    if ((k & 2047) === 0 && due()) yield 'split';
    // the triangle's centre in world x/z picks its tile
    let cx = 0, cz = 0;
    for (let q = 0; q < 3; q++) {
      const v = I ? I[k + q] : k + q, x = A ? A[v * 3] : P.getX(v), y = A ? A[v * 3 + 1] : P.getY(v), z = A ? A[v * 3 + 2] : P.getZ(v);
      cx += m[0] * x + m[4] * y + m[8] * z + m[12]; cz += m[2] * x + m[6] * y + m[10] * z + m[14];
    }
    const key = Math.floor(cx / 3 / cell) * 65536 + Math.floor(cz / 3 / cell);
    let list = cells.get(key); if (!list) cells.set(key, (list = []));
    list.push(I ? I[k] : k, I ? I[k + 1] : k + 1, I ? I[k + 2] : k + 2);
  }
  const big32 = P.count > 65535, out = [];
  for (const list of cells.values()) {
    if (due()) yield 'split';
    const t = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(g.attributes)) t.setAttribute(name, attr);   // shared, not copied
    t.setIndex(new THREE.BufferAttribute(big32 ? Uint32Array.from(list) : Uint16Array.from(list), 1));
    const box = new THREE.Box3(), v = new THREE.Vector3();
    if (A) {   // (the same min / max / squared distances as expandByPoint and distanceToSquared, without a call per vertex)
      let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
      for (let j = 0; j < list.length; j++) { const i = list[j] * 3, x = A[i], y = A[i + 1], z = A[i + 2]; x0 = Math.min(x0, x); y0 = Math.min(y0, y); z0 = Math.min(z0, z); x1 = Math.max(x1, x); y1 = Math.max(y1, y); z1 = Math.max(z1, z); }
      box.min.set(x0, y0, z0); box.max.set(x1, y1, z1);
    } else for (const i of list) box.expandByPoint(v.fromBufferAttribute(P, i));
    t.boundingBox = box;
    const c = box.getCenter(new THREE.Vector3());
    let r2 = 0;
    if (A) { const cx = c.x, cy = c.y, cz = c.z; for (let j = 0; j < list.length; j++) { const i = list[j] * 3, dx = cx - A[i], dy = cy - A[i + 1], dz = cz - A[i + 2]; r2 = Math.max(r2, dx * dx + dy * dy + dz * dz); } }
    else for (const i of list) r2 = Math.max(r2, c.distanceToSquared(v.fromBufferAttribute(P, i)));
    t.boundingSphere = new THREE.Sphere(c, Math.sqrt(r2));
    const tile = new THREE.Mesh(t, o.material);
    tile.position.copy(o.position); tile.quaternion.copy(o.quaternion); tile.scale.copy(o.scale);
    if (o.parent) { tile.matrix.copy(o.matrix); tile.matrixWorld.copy(o.matrixWorld); }
    out.push(tile);
  }
  return out;
}

/** What a straight-down ray (the birds' "how high is the roof here") should test, answering exactly as the given
 *  objects would: every plain mesh among them cut into small detached tiles (same triangles, same material and
 *  placement), so a ray only tests the few hundred triangles under it instead of every roof in the city and the whole
 *  freeway (~100k triangles, which froze the game for a quarter to three seconds each time a flock was placed).
 *  Instanced meshes and the rest are passed through as they are; meshes hidden for rendering are skipped (their tiles
 *  are in the list instead). */
export function rayTargets(objects, cell = 32) {
  const out = [];
  for (const root of objects) root.traverse((o) => {
    if (o.isInstancedMesh || !o.isMesh) { if (o.isInstancedMesh || ((o.isPoints || o.isLine || o.isSprite) && o.layers.isEnabled(0))) out.push(o); return; }
    if (/_tile$/.test(o.name)) return;                                   // render tiles: their original is split here
    out.push(...splitMesh(o, cell));
  });
  return out;
}

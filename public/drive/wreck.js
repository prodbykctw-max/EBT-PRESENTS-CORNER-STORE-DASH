// What the player's car leaves behind and what a crash leaves on it (the realistic look only; the comic look never loads this file).
//   CarDamage  a hit pushes the car's own metal in where it was struck: the body, trim, glass and lamps move together, so nothing
//              tears apart; paint is scraped to primer and bare metal there. Hits add up over a run. A restart loads a clean car.
//   TyreFX     black marks on the road and grey tyre smoke when the tyres slide, brake hard or spin away from a stop;
//              thin steam from the hood once the car has taken a few big hits.
// Nothing here flashes: smoke and steam fade in and out over a second or more (the owner has epilepsy: CLAUDE.md "no flashing").
// Nothing here draws Math.random: the traffic shares that stream, so making these objects must not shift it.
import * as THREE from './vendor/three.module.min.js';

let seed = 90210; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, span = (a, b) => a + rnd() * (b - a);
function privately(fn) { const keep = Math.random; Math.random = rnd; try { return fn(); } finally { Math.random = keep; } }

// ------------------------------------------------------------------ dents
export const DENT = { max: 0.34, metal: 0.20, plastic: 0.05, limit: 9 };   // metres: the most any point may move, how deep a car / a cone pushes in; how many dents are kept
const MID = 1.475;   // car.glb's origin is its rear axle: this moves it to the car's middle, so the numbers below are measured from there
const BOX = { x: 0.98, y0: 0.35, y1: 1.15, z0: -2.42, z1: 2.42 };          // the car's own box (car space: nose at -z, y up from the road)

export class CarDamage {
  /** carModel: car.glb's scene. Call after real.js upgradeCar, before the shaders are compiled. */
  constructor(carModel) {
    this.model = carModel; this.dents = []; this.parts = []; this.hits = 0;
    carModel.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(carModel.matrixWorld).invert(), v = new THREE.Vector3(), n = new THREE.Vector3();
    carModel.traverse((o) => {
      if (!o.isMesh || !/^VEHICLE_ROOT/.test(o.name)) return;   // the body and everything fixed to it; not the wheels
      const M = new THREE.Matrix4().makeTranslation(0, 0, MID).multiply(inv).multiply(o.matrixWorld), N = new THREE.Matrix3().getNormalMatrix(M), g = o.geometry, P = g.attributes.position, Q = g.attributes.normal, c = P.count;
      const rest = new Float32Array(c * 3), nrm = new Float32Array(c * 3);
      for (let i = 0; i < c; i++) { v.fromBufferAttribute(P, i).applyMatrix4(M).toArray(rest, i * 3); n.fromBufferAttribute(Q, i).applyMatrix3(N).normalize().toArray(nrm, i * 3); }
      const wear = new THREE.BufferAttribute(new Uint8Array(c), 1, true); g.setAttribute('aWear', wear);
      this.parts.push({ g, P, Q, rest, nrm, wear, back: M.clone().invert(), backN: new THREE.Matrix3().getNormalMatrix(M.clone().invert()), c });
      if (/_\|_01_/.test(o.name)) scrapePaint(o.material);
    });
  }

  /** the push at a rest point, all dents together; returns how scraped the point is (0..1) */
  field(x, y, z, out, list = this.dents) {
    let ox = 0, oy = 0, oz = 0, wear = 0;
    for (const d of list) {
      const ax = (x - d.x) / d.rx, ay = (y - d.y) / d.ry, az = (z - d.z) / d.rz, r2 = ax * ax + ay * ay + az * az;
      if (r2 >= 1) continue;
      const w = (1 - r2) * (1 - r2);
      // sheet metal folds: ridges run across the push, so the dent is creased and not a smooth bowl
      const fold = Math.abs(((x * d.k1 + y * 2.7 + z * d.k2 + d.ph) % 1 + 1) % 1 - 0.5) * 2, fine = Math.abs(((x * d.k2 * 1.9 - y * 4.1 + z * d.k1 * 1.7) % 1 + 1) % 1 - 0.5) * 2;
      const push = d.depth * w * (0.62 + 0.38 * fold + 0.16 * (fine - 0.5));
      ox += d.nx * push; oz += d.nz * push;
      oy += d.depth * (y > 0.72 ? 0.5 : -0.12) * w * (1 - w) * 2.2 * fold;   // the panel above the dent buckles up, the sill sags a little
      wear = Math.max(wear, Math.min(1, w * d.wear * (0.75 + 0.5 * fold)));
    }
    const L = Math.hypot(ox, oy, oz), k = L > DENT.max ? DENT.max / L : 1;
    out[0] = ox * k; out[1] = oy * k; out[2] = oz * k; return wear;
  }

  /** at: where it was hit (world); power 0..1; kind 'metal' | 'plastic' */
  hit(at, power = 1, kind = 'metal') {
    this.model.updateWorldMatrix(true, false);
    const p = this.model.worldToLocal(at.clone()); p.z += MID; const side = Math.abs(p.x) / BOX.x > Math.abs(p.z) / BOX.z;
    // put the contact on the car's skin: the nearer face of its box
    const x = side ? Math.sign(p.x || 1) * BOX.x : THREE.MathUtils.clamp(p.x, -BOX.x, BOX.x), z = side ? THREE.MathUtils.clamp(p.z, BOX.z0, BOX.z1) : Math.sign(p.z || -1) * BOX.z1;
    const corner = !side && Math.abs(x) > 0.45;
    const d = { x, z, y: span(0.62, 0.78), nx: side ? -Math.sign(x) : corner ? -Math.sign(x) * 0.5 : 0, nz: side ? -0.15 : -Math.sign(z),
      depth: (kind === 'metal' ? DENT.metal : DENT.plastic) * (0.6 + 0.4 * power) * (side ? 0.62 : 1), rx: side ? 0.75 : 1.05, ry: 0.72, rz: side ? 1.55 : 1.35,   // (a side dent is shallower: the wheels are right behind the panel)
      wear: kind === 'metal' ? 0.88 : 0.4, k1: span(2.2, 3.6), k2: span(1.6, 2.8), ph: rnd() };
    if (kind === 'metal') this.hits++;
    if (this.dents.length >= DENT.limit) { const i = this.dents.reduce((b, q, j, a) => (q.depth < a[b].depth ? j : b), 0); if (this.dents[i].depth >= d.depth) return; }   // plenty already
    this.dents.push(d); this.bend(d);
  }

  /** move the vertices the new dent reaches (about 20,000 are tested, once per hit) */
  bend(d) {
    const a = [0, 0, 0], b = [0, 0, 0], c = [0, 0, 0], v = new THREE.Vector3(), n = new THREE.Vector3(), t = new THREE.Vector3(), u = new THREE.Vector3(), E = 0.03;
    for (const q of this.parts) {
      let any = false;
      for (let i = 0; i < q.c; i++) {
        const j = i * 3, x = q.rest[j], y = q.rest[j + 1], z = q.rest[j + 2], ax = (x - d.x) / d.rx, ay = (y - d.y) / d.ry, az = (z - d.z) / d.rz;
        if (ax * ax + ay * ay + az * az >= 1) continue;
        any = true;
        const wear = this.field(x, y, z, a);
        v.set(x + a[0], y + a[1], z + a[2]).applyMatrix4(q.back); q.P.setXYZ(i, clamp1(v.x), clamp1(v.y), clamp1(v.z));
        // the new normal, from how the push changes along two directions in the panel: the same at every copy of a shared corner, so no seams show
        n.fromArray(q.nrm, j); t.set(Math.abs(n.y) < 0.9 ? 0 : 1, Math.abs(n.y) < 0.9 ? 1 : 0, 0).cross(n).normalize(); u.crossVectors(n, t);
        this.field(x + t.x * E, y + t.y * E, z + t.z * E, b); this.field(x + u.x * E, y + u.y * E, z + u.z * E, c);
        t.set(t.x + (b[0] - a[0]) / E, t.y + (b[1] - a[1]) / E, t.z + (b[2] - a[2]) / E); u.set(u.x + (c[0] - a[0]) / E, u.y + (c[1] - a[1]) / E, u.z + (c[2] - a[2]) / E);
        n.crossVectors(t, u).normalize().applyMatrix3(q.backN).normalize(); q.Q.setXYZ(i, n.x, n.y, n.z);
        q.wear.setX(i, wear);
      }
      if (any) for (const at of [q.P, q.Q, q.wear]) (at.isInterleavedBufferAttribute ? at.data : at).needsUpdate = true;
    }
  }
}
const clamp1 = (v) => (v > 1 ? 1 : v < -1 ? -1 : v);   // (the file stores positions as 16-bit fractions)

/** scraped paint: long scratches first, then grey primer and bare metal in the middle of the dent; the clear coat is gone there */
function scrapePaint(m) {
  const prev = m.onBeforeCompile, key = m.customProgramCacheKey;
  const rep = (s, a, b) => { if (!s.includes(a)) throw new Error('wreck.js: shader chunk not found: ' + a); return s.replace(a, a + '\n' + b); };
  m.onBeforeCompile = (sh, r) => {
    prev?.call(m, sh, r);
    sh.vertexShader = rep(rep(sh.vertexShader, '#include <common>', 'attribute float aWear; varying float vWear; varying vec3 vWP;'), '#include <begin_vertex>', 'vWear = aWear; vWP = position * 2.4;');
    let f = rep(sh.fragmentShader, '#include <common>', `varying float vWear; varying vec3 vWP;
      float wH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float wN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(wH(i), wH(i + vec2(1, 0)), f.x), mix(wH(i + vec2(0, 1)), wH(i + vec2(1, 1)), f.x), f.y); }
      float wScrape = 0.0;`);
    f = rep(f, '#include <map_fragment>', `if (vWear > 0.01) {
        vec2 q = vec2(vWP.z + vWP.x * 0.6, vWP.y);
        float streak = wN(q * vec2(2.5, 46.0)) * 0.6 + wN(q * vec2(9.0, 110.0)) * 0.4, chip = wN(q * vec2(16.0, 19.0));
        float scr = smoothstep(0.98 - vWear * 0.62, 1.1 - vWear * 0.62, streak + 0.12), bare = smoothstep(0.62, 0.95, vWear * 0.8 + chip * 0.42);
        wScrape = clamp(max(scr * 0.8, bare), 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.35 * vWear), mix(vec3(0.16, 0.155, 0.15), vec3(0.36, 0.36, 0.37), streak), wScrape);
      }`);
    f = rep(f, '#include <roughnessmap_fragment>', 'roughnessFactor = mix(roughnessFactor, 0.55, wScrape);');
    f = rep(f, '#include <metalnessmap_fragment>', 'metalnessFactor = mix(metalnessFactor, 0.6, wScrape);');
    f = rep(f, '#include <lights_physical_fragment>', 'material.clearcoat *= 1.0 - wScrape;');
    sh.fragmentShader = f;
  };
  m.customProgramCacheKey = () => (key ? key.call(m) : '') + '|scrape'; m.needsUpdate = true;
}

// ------------------------------------------------------------------ tyre marks, tyre smoke, hood steam
export const TYRES = { marks: 260, puffs: 44, puffsPhone: 26, dark: 0.8, width: 0.27, rate: 26, smoke: 0.42, steam: 0.2 };   // one-line knobs
const WHEELS = [[-0.83, 1.475], [0.83, 1.475]];   // the rear wheels, car space (x, z)

export class TyreFX {
  constructor(scene, { mobile = false } = {}) {
    privately(() => {
      const N = TYRES.marks;
      this.tracks = WHEELS.map((w) => {
        const g = new THREE.BufferGeometry(), pos = new Float32Array(N * 6), al = new Float32Array(N * 2), idx = [];
        for (let i = 0; i < N; i++) { const a = i * 2, b = ((i + 1) % N) * 2; idx.push(a, a + 1, b, a + 1, b + 1, b); }
        g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('aA', new THREE.BufferAttribute(al, 1).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
        const mesh = new THREE.Mesh(g, this.markMat || (this.markMat = markMaterial())); mesh.frustumCulled = false; mesh.renderOrder = 1; mesh.visible = false; mesh.name = 'tyre_marks'; scene.add(mesh);
        return { w, mesh, pos, al, i: 0, last: null };
      });
      const M = this.max = mobile ? TYRES.puffsPhone : TYRES.puffs, q = new THREE.PlaneGeometry(1, 1), g = new THREE.InstancedBufferGeometry();
      g.index = q.index; g.setAttribute('position', q.attributes.position); g.setAttribute('uv', q.attributes.uv);
      this.aP = new THREE.InstancedBufferAttribute(new Float32Array(M * 4), 4).setUsage(THREE.DynamicDrawUsage); this.aQ = new THREE.InstancedBufferAttribute(new Float32Array(M * 3), 3).setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('iP', this.aP); g.setAttribute('iQ', this.aQ); g.instanceCount = 0;
      this.cloud = new THREE.Mesh(g, smokeMaterial()); this.cloud.frustumCulled = false; this.cloud.renderOrder = 6; this.cloud.name = 'tyre_smoke'; scene.add(this.cloud);
      this.puffs = []; this.owe = 0; this.oweS = 0;
    });
    this.v = new THREE.Vector3(); this.slip = 0;
  }

  puff(p, vx, vy, vz, size, grow, life, a, tone) { if (this.puffs.length < this.max) this.puffs.push({ x: p.x, y: p.y, z: p.z, vx, vy, vz, size, grow, life, t: 0, a, tone, r: rnd() * 6.28 }); }

  /** rig: the car (its origin on the road, nose at -z); slip 0..1; speed m/s; steam 0..1 */
  update(dt, rig, slip, speed, steam) {
    this.slip += (slip - this.slip) * Math.min(1, dt * (slip > this.slip ? 14 : 7)); const s = this.slip, on = s > 0.12;
    for (const t of this.tracks) {
      if (!on) { if (t.last) { t.al[t.i * 2] = t.al[t.i * 2 + 1] = 0; t.mesh.geometry.attributes.aA.needsUpdate = true; t.last = null; } continue; }
      const p = this.v.set(t.w[0], 0.02, t.w[1]).applyMatrix4(rig.matrixWorld);
      if (t.last && Math.hypot(p.x - t.last.x, p.z - t.last.z) < 0.3) continue;
      const e = rig.matrixWorld.elements, h = TYRES.width / 2, N = TYRES.marks;
      const fresh = !t.last; t.i = (t.i + 1) % N;
      const put = (i, a) => { const k = i * 6; t.pos[k] = p.x - e[0] * h; t.pos[k + 1] = p.y - e[1] * h; t.pos[k + 2] = p.z - e[2] * h; t.pos[k + 3] = p.x + e[0] * h; t.pos[k + 4] = p.y + e[1] * h; t.pos[k + 5] = p.z + e[2] * h; t.al[i * 2] = t.al[i * 2 + 1] = a; };
      put(t.i, fresh ? 0 : Math.min(1, s)); 
      const nx = (t.i + 1) % N; t.al[nx * 2] = t.al[nx * 2 + 1] = 0; for (let k = 0; k < 6; k++) t.pos[nx * 6 + k] = t.pos[t.i * 6 + k];   // the quad ahead of the newest one is folded shut
      const n2 = (t.i + 2) % N; t.al[n2 * 2] = t.al[n2 * 2 + 1] = 0;                                                                      // and the oldest one fades out behind it
      t.last = p.clone(); t.mesh.visible = true; t.mesh.geometry.attributes.position.needsUpdate = true; t.mesh.geometry.attributes.aA.needsUpdate = true;
    }
    if (s > 0.3) {
      this.owe += dt * TYRES.rate * s;
      while (this.owe >= 1) { this.owe -= 1; const t = this.tracks[rnd() < 0.5 ? 0 : 1], p = this.v.set(t.w[0] + span(-0.1, 0.1), 0.22, t.w[1] + 0.35).applyMatrix4(rig.matrixWorld), e = rig.matrixWorld.elements, d = Math.min(5, speed * 0.22);
        this.puff(p, -e[8] * d + span(-0.5, 0.5), span(0.35, 0.9), -e[10] * d + span(-0.5, 0.5), 0.55, span(1.6, 2.6), span(0.9, 1.5), TYRES.smoke * s, 0.8); }
    } else this.owe = 0;
    if (steam > 0) {
      this.oweS += dt * 7 * steam;
      while (this.oweS >= 1) { this.oweS -= 1; const p = this.v.set(span(-0.45, 0.45), 1.0, -1.75).applyMatrix4(rig.matrixWorld), e = rig.matrixWorld.elements, d = speed * 0.55;
        this.puff(p, -e[8] * d + span(-0.2, 0.2), span(0.9, 1.5), -e[10] * d + span(-0.2, 0.2), 0.35, 1.5, span(1.1, 1.7), TYRES.steam * steam, 1); }
    }
    if (!this.puffs.length) { if (this.cloud.geometry.instanceCount) this.cloud.geometry.instanceCount = 0; this.cloud.visible = false; return; }
    let n = 0; const P = this.aP.array, Q = this.aQ.array;
    this.puffs = this.puffs.filter((o) => (o.t += dt) < o.life);
    for (const o of this.puffs) {
      const k = o.t / o.life, drag = 1 - Math.min(0.9, dt * 1.6); o.vx *= drag; o.vz *= drag; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt;
      P[n * 4] = o.x; P[n * 4 + 1] = o.y; P[n * 4 + 2] = o.z; P[n * 4 + 3] = o.size + o.grow * Math.sqrt(k);
      Q[n * 3] = o.a * Math.min(1, k * 6) * (1 - k) * (1 - k); Q[n * 3 + 1] = o.r; Q[n * 3 + 2] = o.tone; n++;
    }
    this.cloud.visible = true; this.cloud.geometry.instanceCount = n; this.aP.needsUpdate = true; this.aQ.needsUpdate = true;
  }
}

function markMaterial() {
  const m = new THREE.MeshBasicMaterial({ color: 0x0b0b0c, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -7, polygonOffsetUnits: -7 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float aA; varying float vA; varying vec2 vM;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvA = aA; vM = position.xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vA; varying vec2 vM;')
      .replace('#include <map_fragment>', `diffuseColor.a *= clamp(vA, 0.0, 1.0) * ${TYRES.dark.toFixed(2)} * (0.82 + 0.18 * sin(vM.x * 9.0) * sin(vM.y * 7.0));`);
  };
  m.customProgramCacheKey = () => 'tyre_marks'; return m;
}

function smokeMaterial() {
  return new THREE.ShaderMaterial({ transparent: true, depthWrite: false,
    vertexShader: `attribute vec4 iP; attribute vec3 iQ; varying vec2 vU; varying vec3 vQ;
      void main() { vU = uv - 0.5; vQ = iQ; vec4 mv = viewMatrix * vec4(iP.xyz, 1.0); mv.xy += position.xy * iP.w; gl_Position = projectionMatrix * mv; }`,
    // a soft ball with uneven edges, lit a little from above
    fragmentShader: `varying vec2 vU; varying vec3 vQ;
      float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 45758.5); }
      float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
      void main() { float c = cos(vQ.y), s = sin(vQ.y); vec2 q = mat2(c, -s, s, c) * vU; float k = n(q * 5.0 + vQ.y * 3.0) * 0.65 + n(q * 11.0) * 0.35;
        float a = smoothstep(0.5, 0.05, length(vU) + (k - 0.5) * 0.28); if (a * vQ.x < 0.004) discard;
        gl_FragColor = vec4(vec3(vQ.z) * (0.62 + 0.3 * vU.y + 0.16 * k), a * vQ.x); }` });
}

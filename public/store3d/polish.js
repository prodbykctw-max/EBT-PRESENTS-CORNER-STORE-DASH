// ?fx=new only (../drive/polish.js): daylight through the store's front glass. Loaded by store3d.js
// only when the switch is on, so the live store never fetches or runs any of it.
//   1. sun patches on the floor: each pane of the storefront (between the mullions, and the open entrance) projected along the sun onto the
//      tile, soft-edged, added on top of the floor's own light. The mullions leave thin dark lines between them, like real ones.
//   2. light shafts: one see-through sheet per pane from the top of the glass down to the far edge of its patch (the fake-godrays method:
//      normal blending, soft sides, slow streaks, fading toward the floor), and a few dust motes drifting slowly in them.
// Steady: the streaks and dust move slowly and smoothly (minutes, not seconds); nothing pulses, blinks or flashes. No Math.random: hashes only.
import * as THREE from '../drive/vendor/three.module.min.js';

/** one-line knobs */
export const POLISH_K = {
  sun: new THREE.Vector3(0.75, 0.75, 0.36).normalize(),   // toward the sun: outside the front and to the right (east), afternoon. Not along the camera's line
                                                          // (it looks down at 45 degrees from the front): a sun there squashes every shaft to a sliver on screen
  patch: 0.4,          // how much light a sun patch adds on the tile (linear, before the tone map)
  patchColor: 0xffe2b8,
  shaft: 0.14,          // the shafts' haze strength
  shaftColor: 0xfff0d6,
  dust: 140,            // dust motes in all the shafts together (0 = none)
};

const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };

/** the panes light passes through: [x0, x1, y0, y1] in metres (storefront info from structure.js) */
function panes(sf, X0, X1) {
  const out = [], H = sf.H, run = (a, b) => {
    const n = Math.max(1, Math.round((b - a) / 1.3));
    for (let i = 0; i < n; i++) { const x0 = a + (b - a) * i / n + 0.035, x1 = a + (b - a) * (i + 1) / n - 0.035; out.push([x0, x1, 0.36, H - 0.12]); }
  };
  run(X0, sf.ex0); run(sf.ex1, X1);
  // the entrance: two door leaves parked open at the sides (framed glass) and the open middle; light comes down to the floor here
  out.push([sf.ex0 + 0.09, sf.ex0 + 1.23, 0.1, H - 0.2], [sf.ex0 + 1.32, sf.ex1 - 1.32, 0.02, H - 0.12], [sf.ex1 - 1.23, sf.ex1 - 0.09, 0.1, H - 0.2]);
  return out;
}

export function addPolish(store) {
  const sf = store.structure.info.storefront; if (!sf) return null;
  const K = POLISH_K, S = K.sun, kx = S.x / S.y, kz = S.z / S.y, ez = sf.z, W = store.layout.board.w / 48;
  const X0 = 16 / 48, X1 = W - 16 / 48, P = panes(sf, X0, X1), grp = new THREE.Group(); grp.name = 'polish';
  const onFloor = (x, y) => [x - kx * y, ez - kz * y];   // a point of the glass (x, height y, on the glass line) carried along the sun to the floor

  // ---- 1. sun patches: quads on the tile with uv across (0..1) and along (0 at the glass foot .. 1 at the far edge)
  {
    const pos = [], uv = [];
    for (const [x0, x1, y0, y1] of P) {
      const a = onFloor(x0, y0), b = onFloor(x1, y0), c = onFloor(x1, y1), d = onFloor(x0, y1), Y = 0.03;   // (over the door mats, 0.025 m)
      pos.push(a[0], Y, a[1], b[0], Y, b[1], c[0], Y, c[1], a[0], Y, a[1], c[0], Y, c[1], d[0], Y, d[1]);
      uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const col = new THREE.Color(K.patchColor).multiplyScalar(K.patch);
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uCol: { value: col } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uCol; varying vec2 vUv;
        void main(){ float side = smoothstep(0.0, 0.07, vUv.x) * smoothstep(0.0, 0.07, 1.0 - vUv.x);
          float len = smoothstep(0.0, 0.05, vUv.y) * (1.0 - smoothstep(0.72, 1.0, vUv.y));   // soft far edge (the sun is not a point)
          gl_FragColor = vec4(uCol * side * len, 1.0); }` });
    const mesh = new THREE.Mesh(g, mat); mesh.name = 'polish_sun'; mesh.renderOrder = 2; mesh.frustumCulled = false; grp.add(mesh);
  }
  // ---- 2. shafts: a sheet per pane from the top of the glass along the sun to the floor; u across, v 0 at the glass .. 1 at the floor
  const uTime = { value: 0 };
  {
    const pos = [], uv = [], seed = [];
    P.forEach(([x0, x1, , y1], i) => {
      const fa = onFloor(x0, y1), fb = onFloor(x1, y1), sd = hash(i, 3.1);
      pos.push(x0, y1, ez, x1, y1, ez, fb[0], 0.03, fb[1], x0, y1, ez, fb[0], 0.03, fb[1], fa[0], 0.03, fa[1]);
      uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1); for (let k = 0; k < 6; k++) seed.push(sd);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aSeed', new THREE.Float32BufferAttribute(seed, 1));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime, uCol: { value: new THREE.Color(K.shaftColor) }, uK: { value: K.shaft } },
      vertexShader: 'attribute float aSeed; varying vec2 vUv; varying float vSeed; void main(){ vUv = uv; vSeed = aSeed; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform float uTime, uK; uniform vec3 uCol; varying vec2 vUv; varying float vSeed;
        void main(){ float x = vUv.x * 2.0 - 1.0, a = 1.0 - x * x; a *= a;                                   // soft sides
          a *= smoothstep(0.0, 0.12, vUv.y) * (1.0 - smoothstep(0.55, 1.0, vUv.y));                          // brightest just inside the glass, gone by the floor
          a *= 0.8 + 0.2 * sin(vUv.x * 7.0 + vSeed * 40.0 + uTime * 0.12) * sin(vUv.x * 13.0 - vSeed * 17.0 - uTime * 0.08);   // slow streaks
          a *= uK; if (a < 0.002) discard;
          gl_FragColor = vec4(uCol * a, a * 0.6); }` });
    const mesh = new THREE.Mesh(g, mat); mesh.name = 'polish_shafts'; mesh.renderOrder = 15; mesh.frustumCulled = false; grp.add(mesh);
  }
  // ---- dust motes: tiny points that drift slowly inside the shafts (each loops through its pane's beam in ~40-80 s)
  if (K.dust > 0) {
    const n = K.dust, pos = new Float32Array(n * 3), info = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const p = P[i % P.length], u = hash(i, 1.7), v = hash(i, 9.3);
      pos.set([p[0] + (p[1] - p[0]) * u, p[3], ez], i * 3);   // a start on the glass; the shader carries it along the sun
      info.set([v, 0.012 + 0.012 * hash(i, 4.4), hash(i, 7.7) * 6.28, 0.6 + 0.4 * hash(i, 2.2)], i * 4);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
    const mat = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime, uSun: { value: S.clone() }, uPx: { value: 2.0 }, uCol: { value: new THREE.Color(K.shaftColor).multiplyScalar(0.55) } },
      vertexShader: `uniform float uTime, uPx; uniform vec3 uSun; attribute vec4 aInfo; varying float vA;
        void main(){ float t = fract(aInfo.x + uTime * aInfo.y);                                   // 0 at the glass .. 1 at the floor, slowly
          vec3 p = position - uSun * (position.y / uSun.y) * t;                                     // along the beam
          p.x += 0.05 * sin(uTime * 0.21 + aInfo.z); p.y += 0.04 * sin(uTime * 0.17 + aInfo.z * 1.7); // a lazy wander
          vA = smoothstep(0.0, 0.15, t) * (1.0 - smoothstep(0.6, 0.95, t)) * aInfo.w;
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv; gl_PointSize = uPx; }`,
      fragmentShader: `uniform vec3 uCol; varying float vA;
        void main(){ vec2 d = gl_PointCoord - 0.5; float r = 1.0 - smoothstep(0.2, 0.5, length(d)); gl_FragColor = vec4(uCol * r * vA, 1.0); }` });
    mat.uniforms.uPx.value = Math.max(1.5, store.renderer.getPixelRatio() * 1.4);
    const pts = new THREE.Points(g, mat); pts.name = 'polish_dust'; pts.renderOrder = 16; pts.frustumCulled = false; grp.add(pts);
  }
  store.root.add(grp);
  // the slow motion follows the store's own clock (reduced motion: render(dt, false) holds it still)
  const render = store.render.bind(store);
  store.render = (dt = 0, motion = true, t = null) => { const r = render(dt, motion, t); if (motion) uTime.value = store.t; return r; };
  return grp;
}

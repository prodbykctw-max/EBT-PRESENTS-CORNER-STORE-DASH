// Octahedral impostors for three.js (r160 to r186, WebGL2). No downloads: the pictures are taken from the game's own model when it loads.
//   const kit = impostorKit(THREE);
//   const imp = kit.bake(renderer, parts, { grid: 8, cell: 128, strips: 8 });
//   const mat = kit.material(new THREE.MeshStandardMaterial({ roughness: .8 }), imp, { near, band });
//   const far = kit.mesh(imp, mat, count);  far.setMatrixAt(...)   (the same matrices as the real model)
//   kit.fade(realMaterial, { near, band }); near copies: only the ones closer than near + band
//   every frame: kit.eye.value.copy(camera.position)
// How it works: the model is photographed from grid x grid directions over the upper half of a sphere. A flat card turned to the camera blends the
// three nearest photographs, nudged by their stored depth so they line up. The card is cut into strips that hug the outline, so the GPU does not run
// the material on the empty corners.
export function impostorKit(THREE) {
  const eye = { value: new THREE.Vector3() }, sunDir = { value: new THREE.Vector3(0, 1, 0) };
  const OCT = `
vec3 impDir(vec2 c, float n) { vec2 p = c / (n - 1.) * 2. - 1.; vec3 d = vec3((p.x + p.y) * .5, 0., (p.x - p.y) * .5); d.y = 1. - abs(d.x) - abs(d.z); return normalize(d); }
void impBasis(vec3 d, out vec3 r, out vec3 u) { r = abs(d.y) > .9999 ? vec3(1., 0., 0.) : normalize(vec3(d.z, 0., -d.x)); u = cross(d, r); }`;
  const dirOf = (i, j, n) => { const px = i / (n - 1) * 2 - 1, py = j / (n - 1) * 2 - 1, x = (px + py) / 2, z = (px - py) / 2; return new THREE.Vector3(x, 1 - Math.abs(x) - Math.abs(z), z).normalize(); };

  /** parts: [{ geometry, map, alphaMap, alphaTest, color, vertexTint (bool: multiply by the geometry's `color`), tint (GLSL that edits vec3 c),
   *  normal (GLSL expression for the shading normal, default 'normal'), mask (GLSL float 0..1 you read back as impMask, default '1.'), uvScale }]
   *  flip: true when the real material is double sided and lets three.js turn the normal round on the back of a leaf.
   *  In the GLSL you have: position, normal, uv, and vC (the geometry's `color`, white if it has none), vP (position). */
  function bake(renderer, parts, o = {}) {
    const N = o.grid ?? 8, cell = o.cell ?? 128, S = o.strips ?? 8, ss = 2, W = N * cell, box = new THREE.Box3();
    for (const p of parts) { p.geometry.computeBoundingBox(); box.union(p.geometry.boundingBox); }
    const C = box.getCenter(new THREE.Vector3()); let R = 0; const v = new THREE.Vector3();
    for (const p of parts) { const a = p.geometry.attributes.position; for (let i = 0; i < a.count; i++) R = Math.max(R, v.fromBufferAttribute(a, i).distanceTo(C)); } R *= 1.02;
    const mk = (w, extra) => new THREE.WebGLRenderTarget(w, w, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, colorSpace: THREE.NoColorSpace, ...extra });
    const big = mk(W * ss, { minFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: true });
    const out = [0, 1].map(() => mk(W, { minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false })); for (const t of out) t.texture.anisotropy = o.anisotropy ?? 2;
    const ext = new Float32Array(N * N * S * 4), extT = new THREE.DataTexture(ext, S, N * N, THREE.RGBAFormat, THREE.FloatType); extT.minFilter = extT.magFilter = THREE.NearestFilter;
    const imp = { N, S, R, C, cell, color: out[0].texture, data: out[1].texture, extents: extT, filled: 0, area: 0, dispose() { out.forEach((t) => t.dispose()); extT.dispose(); } };
    imp.rebake = () => {
      const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-R, R, R, -R, 0, 2 * R), mats = [], passU = { value: 0 };
      for (const p of parts) {
        const g = p.geometry, hasC = !!g.attributes.color, m = new THREE.ShaderMaterial({ side: THREE.DoubleSide, blending: THREE.NoBlending, toneMapped: false,
          uniforms: { uPass: passU, uMap: { value: p.map || null }, uAlpha: { value: p.alphaMap || null }, uTint: { value: new THREE.Color(p.color ?? 0xffffff) }, uD: { value: new THREE.Vector3() }, uC: { value: C }, uR: { value: R } },
          vertexShader: `${hasC ? 'attribute vec4 color;' : ''} varying vec2 vU; varying vec4 vC; varying vec3 vP, vN; uniform vec3 uC, uD; varying float vH; void main() { vU = uv * ${(p.uvScale ?? 1).toFixed(4)}; vC = ${hasC ? 'color' : 'vec4(1.)'}; vP = position; vN = ${p.normal || 'normal'}; vH = dot(position - uC, uD); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
          fragmentShader: `varying vec2 vU; varying vec4 vC; varying vec3 vP, vN; varying float vH; uniform float uPass, uR; uniform sampler2D uMap, uAlpha; uniform vec3 uTint;
            vec3 enc(vec3 c) { c = clamp(c, 0., 1.); return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
            void main() { vec4 t = ${p.map ? 'texture2D(uMap, vU)' : 'vec4(1.)'}; ${p.alphaMap ? 't.a = texture2D(uAlpha, vU).g;' : ''} ${p.alphaTest ? `if (t.a < ${p.alphaTest.toFixed(3)}) discard;` : ''}
              vec3 c = t.rgb * uTint ${p.vertexTint && hasC ? '* vC.rgb' : ''}; ${p.tint || ''}
              if (uPass < .5) gl_FragColor = vec4(enc(c), 1.);
              else { vec3 n = normalize(vN); ${p.flip ? 'if (!gl_FrontFacing) n = -n;' : ''} n /= abs(n.x) + abs(n.y) + abs(n.z); vec2 e = n.y >= 0. ? n.xz : (1. - abs(n.zx)) * vec2(n.x >= 0. ? 1. : -1., n.z >= 0. ? 1. : -1.); gl_FragColor = vec4(e * .5 + .5, vH / uR * .5 + .5, .02 + .98 * clamp(${p.mask || '1.'}, 0., 1.)); } }` });
        mats.push(m); const q = new THREE.Mesh(g, m); q.frustumCulled = false; scene.add(q);
      }
      // colour is stored multiplied by coverage, so smaller copies of the picture never pull in a dark edge
      const qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), qm = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, uniforms: { t: { value: big.texture } }, vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; void main() { gl_FragColor = texture2D(t, u); }' }), qq = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), qm); qq.frustumCulled = false; qs.add(qq);
      const keep = { rt: renderer.getRenderTarget(), ac: renderer.autoClear, col: renderer.getClearColor(new THREE.Color()), al: renderer.getClearAlpha(), sh: renderer.shadowMap.autoUpdate, nu: renderer.shadowMap.needsUpdate, xr: renderer.xr.enabled, ar: renderer.info.autoReset, clip: renderer.clippingPlanes };
      renderer.autoClear = false; renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false; renderer.xr.enabled = false; renderer.clippingPlanes = []; renderer.setClearColor(0x000000, 0); big.scissorTest = true;
      for (const pass of [0, 1]) {
        passU.value = pass; big.viewport.set(0, 0, W * ss, W * ss); big.scissor.set(0, 0, W * ss, W * ss); renderer.setRenderTarget(big); renderer.clear(true, true, false);
        if (pass) { const t = qm.fragmentShader; qm.fragmentShader = 'void main() { gl_FragColor = vec4(.5, .5, .5, 0.); }'; qm.needsUpdate = true; renderer.render(qs, qc); qm.fragmentShader = t; qm.needsUpdate = true; }   // empty = flat, facing up, no height
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
          const d = dirOf(i, j, N), r = Math.abs(d.y) > .9999 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(d.z, 0, -d.x).normalize(), u = d.clone().cross(r);
          cam.matrixAutoUpdate = false; cam.matrix.makeBasis(r, u, d).setPosition(C.x + d.x * R, C.y + d.y * R, C.z + d.z * R); cam.updateMatrixWorld(true);
          for (const m of mats) m.uniforms.uD.value = d; const c = cell * ss; big.viewport.set(i * c, j * c, c, c); big.scissor.set(i * c, j * c, c, c); renderer.setRenderTarget(big); renderer.render(scene, cam);
        }
        renderer.setRenderTarget(out[pass]); renderer.render(qs, qc);
      }
      // the outline of every photograph, strip by strip
      const px = new Uint8Array(W * W * 4); renderer.readRenderTargetPixels(out[0], 0, 0, W, W, px); let fill = 0, area = 0; const over = Math.ceil(cell * .035);
      for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) for (let s = 0; s < S; s++) {
        let a = cell, b = -1; const y0 = Math.max(0, Math.floor(s * cell / S) - over), y1 = Math.min(cell, Math.ceil((s + 1) * cell / S) + over);
        for (let y = y0; y < y1; y++) { const row = ((j * cell + y) * W + i * cell) * 4; for (let x = 0; x < cell; x++) if (px[row + x * 4 + 3] > 40) { if (x < a) a = x; if (x > b) b = x; } }
        for (let y = Math.floor(s * cell / S); y < Math.floor((s + 1) * cell / S); y++) { const row = ((j * cell + y) * W + i * cell) * 4; for (let x = 0; x < cell; x++) if (px[row + x * 4 + 3] > 100) fill++; }
        const k = ((j * N + i) * S + s) * 4; if (b < 0) { ext[k] = 9; ext[k + 1] = -9; } else { ext[k] = Math.max(-1, (a - 1.5) / cell * 2 - 1 - .02); ext[k + 1] = Math.min(1, (b + 2.5) / cell * 2 - 1 + .02); area += (ext[k + 1] - ext[k]) / 2 / S; }
      }
      extT.needsUpdate = true; imp.filled = fill / (W * W); imp.area = area / (N * N); imp.blank = fill === 0;
      renderer.setRenderTarget(keep.rt); renderer.autoClear = keep.ac; renderer.shadowMap.autoUpdate = keep.sh; renderer.shadowMap.needsUpdate = keep.nu; renderer.xr.enabled = keep.xr; renderer.clippingPlanes = keep.clip; renderer.setClearColor(keep.col, keep.al);
      for (const m of mats) m.dispose(); qm.dispose(); qq.geometry.dispose(); big.dispose();
    };
    imp.rebake(); return imp;
  }

  const DITHER = 'float impDith(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }';
  const need = (s, tok) => { if (!s.includes(tok)) throw new Error('impostor: this three.js has no ' + tok); return s; };
  const chainOn = (m, tag, fn) => { const prev = m.onBeforeCompile, had = Object.prototype.hasOwnProperty.call(m, 'customProgramCacheKey') ? m.customProgramCacheKey : null, key = had ? null : String(prev); m.onBeforeCompile = function (s, r) { prev.call(m, s, r); fn(s, r); }; m.customProgramCacheKey = () => (had ? had.call(m) : key) + '|' + tag; m.needsUpdate = true; return m; };

  /** o: near, band (metres: the hand-over runs from near to near + band; 0 = always the picture), instanceTint: 'mask' | 'all' (what instanceColor colours),
   *  photo: 1 blends the three nearest photographs, 0 picks one of the three per pixel (cheaper, grainier), cut: alpha cut-off */
  function material(m, imp, o = {}) {
    const near = { value: o.near ?? 0 }, band = { value: Math.max(.01, o.band ?? 8) }, cutK = { value: 1 }, U = { impA: { value: imp.color }, impB: { value: imp.data }, impE: { value: imp.extents }, uImpEye: eye, uImpSun: sunDir, uImpNear: near, uImpBand: band, uImpCut: cutK }, depth = m.isMeshDepthMaterial;
    m.side = THREE.DoubleSide; m.userData.imp = { near, band, cut: cutK };
    return chainOn(m, `imp${imp.N}.${imp.S}.${imp.R.toFixed(3)}.${imp.C.toArray().map((x) => x.toFixed(2))}.${o.instanceTint || ''}.${o.photo ?? 1}.${o.cut ?? .5}`, (s) => {
      Object.assign(s.uniforms, U); const f = (x) => { const t = String(+x.toFixed(5)); return /[.e]/.test(t) ? t : t + '.'; }, n = f(imp.N);
      s.vertexShader = need(s.vertexShader, '#include <begin_vertex>').replace('#include <common>', `#include <common>
uniform sampler2D impE; uniform vec3 uImpEye, uImpSun; uniform float uImpNear, uImpBand, uImpCut; attribute float aStrip;
varying vec4 vIuA, vIuB; flat varying vec4 vIcA, vIcB, vIsA; flat varying vec3 vIsB; flat varying vec3 vI0, vI1, vI2; varying float vIw2; flat varying float vIfade;${OCT}`)
        .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0., 1., 0.);')
        .replace('#include <begin_vertex>', `
vec3 transformed; {
#ifdef USE_INSTANCING
  mat4 iM = modelMatrix * instanceMatrix;
#else
  mat4 iM = modelMatrix;
#endif
  const vec3 iC = vec3(${f(imp.C.x)}, ${f(imp.C.y)}, ${f(imp.C.z)}); const float iR = ${f(imp.R)};
  vec3 cw = (iM * vec4(iC, 1.)).xyz, vw = isOrthographic ? vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : cameraPosition - cw;
  mat3 m3 = mat3(iM); vec3 l2 = vec3(dot(m3[0], m3[0]), dot(m3[1], m3[1]), dot(m3[2], m3[2])); vec3 d = normalize(vec3(dot(m3[0], vw), dot(m3[1], vw), dot(m3[2], vw)) / l2);
  vec3 h = normalize(vec3(d.x, max(d.y, .001), d.z)); vec3 q = h / (abs(h.x) + abs(h.y) + abs(h.z)); vec2 g = clamp(vec2(q.x + q.z, q.x - q.z) * .5 + .5, 0., 1.) * (${n} - 1.);
  vec2 c0 = min(floor(g), vec2(${n} - 2.)), fr = g - c0; vec2 c1 = c0 + 1., c2 = c0 + (fr.x > fr.y ? vec2(1., 0.) : vec2(0., 1.)); vec3 w = vec3(1. - max(fr.x, fr.y), min(fr.x, fr.y), abs(fr.x - fr.y));
  vec3 r, u; impBasis(d, r, u); vec2 p = position.xy;
  int si = int(aStrip + .5); vec4 e0 = texelFetch(impE, ivec2(si, int(c0.y * ${n} + c0.x + .5)), 0), e1 = texelFetch(impE, ivec2(si, int(c1.y * ${n} + c1.x + .5)), 0), e2 = texelFetch(impE, ivec2(si, int(c2.y * ${n} + c2.x + .5)), 0);
  float lo = min(e0.x, min(e1.x, e2.x)), hi = max(e0.y, max(e1.y, e2.y)); if (d.y > .72 || uImpCut < .5) { lo = -1.; hi = 1.; } p.x = lo > hi ? 0. : (p.x < 0. ? lo : hi);
  vec3 o3 = (r * p.x + u * p.y) * iR; transformed = iC + o3;
  vec3 dd[3]; dd[0] = impDir(c0, ${n}); dd[1] = impDir(c1, ${n}); dd[2] = impDir(c2, ${n}); vec2 uvs[3], sh[3];
  for (int k = 0; k < 3; k++) { vec3 a, b; impBasis(dd[k], a, b); float vd = max(dot(d, dd[k]), .2); vec3 hit = o3 - d * (dot(o3, dd[k]) / vd); uvs[k] = vec2(dot(hit, a), dot(hit, b)) / iR * .5 + .5; sh[k] = vec2(dot(d, a), dot(d, b)) / vd * .5; }
  vIuA = vec4(uvs[0], uvs[1]); vIuB = vec4(uvs[2], w.x, w.y); vIw2 = w.z; vIcA = vec4(c0, c1); vIcB = vec4(c2, 0., 0.); vIsA = vec4(sh[0], sh[1]); vIsB = vec3(sh[2], 0.);
  mat3 vm = mat3(viewMatrix); vI0 = vm * m3[0] / l2.x; vI1 = vm * m3[1] / l2.y; vI2 = vm * m3[2] / l2.z;
  float ed = distance(uImpEye, cw); vIfade = uImpNear <= 0. ? 1. : ${depth ? 'step(uImpNear + uImpBand * .5, ed)' : 'clamp((ed - uImpNear) / uImpBand, 0., 1.)'}; if (vIfade <= 0.) transformed = iC;
}`);
      if (s.vertexShader.includes('#include <shadowmap_vertex>')) s.vertexShader = s.vertexShader.replace('#include <worldpos_vertex>', `vec4 worldPosition;
{ vec4 wp4 = vec4(${f(imp.C.x)}, ${f(imp.C.y)}, ${f(imp.C.z)}, 1.);   // one shadow answer for the whole tree, asked just outside it on the sunny side: a card must not shade itself
#ifdef USE_INSTANCING
  float kS = length(instanceMatrix[1].xyz); wp4 = instanceMatrix * wp4;
#else
  float kS = 1.;
#endif
  worldPosition = modelMatrix * wp4; worldPosition.xyz += uImpSun * ${f(imp.R * 1.1)} * kS; }`).replace('#include <shadowmap_vertex>', '\ntransformedNormal = mat3(viewMatrix) * uImpSun;\n#include <shadowmap_vertex>');
      const one = (o.photo ?? 1) ? '' : 'float pk = impDith(gl_FragCoord.xy + 17.); w = pk < w.x ? vec3(1., 0., 0.) : pk < w.x + w.y ? vec3(0., 1., 0.) : vec3(0., 0., 1.);';
      s.fragmentShader = need(s.fragmentShader, '#include <map_fragment>').replace('#include <common>', `#include <common>
uniform sampler2D impA, impB; varying vec4 vIuA, vIuB; flat varying vec4 vIcA, vIcB, vIsA; flat varying vec3 vIsB; flat varying vec3 vI0, vI1, vI2; varying float vIw2; flat varying float vIfade; float impMask; vec3 impN; ${DITHER}
vec4 impTap(vec2 uv, vec2 c, vec2 sh) { if (any(greaterThan(abs(uv - .5), vec2(.5)))) return vec4(0.); return textureGrad(impA, (c + clamp(uv + sh, .004, .996)) / ${n}, dFdx(uv) / ${n}, dFdy(uv) / ${n}); }`)
        .replace('#include <map_fragment>', `
{ if (vIfade < 1. && vIfade <= impDith(gl_FragCoord.xy)) discard; vec3 w = vec3(vIuB.zw, vIw2); ${one} w = max(w - .1, 0.); w /= w.x + w.y + w.z;   // (a photograph that would add under a tenth is not read at all)
  bool k0 = w.x >= w.y && w.x >= w.z, k1 = !k0 && w.y >= w.z; vec2 bu = k0 ? vIuA.xy : k1 ? vIuA.zw : vIuB.xy, bc = k0 ? vIcA.xy : k1 ? vIcA.zw : vIcB.xy;
  vec4 B = textureGrad(impB, (bc + clamp(bu, .004, .996)) / ${n}, dFdx(vIuA.xy) / ${n}, dFdy(vIuA.xy) / ${n}); float hg = B.b * 2. - 1.; vec4 A = vec4(0.);   // depth and facing come from the nearest photograph, colour from all of them
  vec4 t0 = w.x > 0. ? impTap(vIuA.xy, vIcA.xy, vIsA.xy * hg) : vec4(0.), t1 = w.y > 0. ? impTap(vIuA.zw, vIcA.zw, vIsA.zw * hg) : vec4(0.), t2 = w.z > 0. ? impTap(vIuB.xy, vIcB.xy, vIsB.xy * hg) : vec4(0.); A = w.x * t0 + w.y * t1 + w.z * t2;
  vec2 tx = vIuA.xy * ${f(imp.cell)}; float lod = max(0., .5 * log2(max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))))); if (A.a * (1. + lod * .12) < ${f(o.cut ?? .5)}) discard;   // thin leaves keep their weight when the tree is small
  vec3 c = clamp(A.rgb / A.a, 0., 1.); c = mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c));
  vec2 e = B.xy * 2. - 1.; vec3 nn = vec3(e.x, 1. - abs(e.x) - abs(e.y), e.y); float t = max(-nn.y, 0.); nn.x += nn.x >= 0. ? -t : t; nn.z += nn.z >= 0. ? -t : t;
  impN = normalize(vI0 * nn.x + vI1 * nn.y + vI2 * nn.z); impMask = clamp((B.a / max(A.a, .001) - .02) / .98, 0., 1.); diffuseColor.rgb *= c; ${o.color || ''} }`);
      if (!depth) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', o.instanceTint === 'mask' ? '#ifdef USE_COLOR\n diffuseColor.rgb *= mix(vec3(1.), vColor.rgb, step(.01, impMask));\n#elif defined(USE_INSTANCING_COLOR)\n diffuseColor.rgb *= mix(vec3(1.), vColor.rgb, step(.01, impMask));\n#endif' : '#include <color_fragment>')
        .replace('#include <normal_fragment_begin>', 'float faceDirection = 1.; vec3 normal = impN; vec3 nonPerturbedNormal = normal;');
    });
  }

  /** the real model's material: fades out through the same band, so the two swap without a pop */
  function fade(m, o) {
    const near = { value: o.near }, band = { value: Math.max(.01, o.band) }; m.userData.impFade = { near, band };
    return chainOn(m, 'impfade', (s) => { Object.assign(s.uniforms, { uImpEye: eye, uImpNear: near, uImpBand: band });
      const C = o.center ?? 'vec3(0., 3., 0.)';
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform vec3 uImpEye; uniform float uImpNear, uImpBand; flat varying float vIfade;').replace('#include <project_vertex>', `#include <project_vertex>
{ vec4 ic = vec4(${C}, 1.);
#ifdef USE_INSTANCING
  ic = instanceMatrix * ic;
#endif
  vIfade = uImpNear <= 0. ? 1. : clamp((distance(uImpEye, (modelMatrix * ic).xyz) - uImpNear) / uImpBand, 0., 1.); }`);
      s.fragmentShader = need(s.fragmentShader, '#include <map_fragment>').replace('#include <common>', `#include <common>\nflat varying float vIfade; ${DITHER}`).replace('#include <map_fragment>', 'if (vIfade > 0. && vIfade > impDith(gl_FragCoord.xy)) discard;\n#include <map_fragment>'); });
  }

  /** the card: `strips` stacked quads. One mesh draws every far copy in one call */
  function mesh(imp, mat, count) {
    const S = imp.S, P = [], T = [], I = []; for (let s = 0; s < S; s++) { const a = s / S * 2 - 1, b = (s + 1) / S * 2 - 1, o = P.length / 3; P.push(-1, a, 0, 1, a, 0, 1, b, 0, -1, b, 0); T.push(s, s, s, s); I.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(P.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setAttribute('aStrip', new THREE.Float32BufferAttribute(T, 1)); g.setIndex(I);
    g.boundingSphere = new THREE.Sphere(imp.C.clone(), imp.R); g.boundingBox = new THREE.Box3().setFromCenterAndSize(imp.C, new THREE.Vector3(2, 2, 2).multiplyScalar(imp.R)); return new THREE.InstancedMesh(g, mat, count);
  }

  /** near copies of the real model, picked again each time the camera has moved `step` metres. pieces: [{ geometry, material, castShadow, receiveShadow, colour: bool }], items: [{ m: Matrix4, c: Color|null }] */
  class Near {
    constructor(pieces, items, { reach, cap = 200, step = 2, setup } = {}) {
      Object.assign(this, { items, reach, step, last: new THREE.Vector3(1e9, 0, 0) }); const n = Math.max(1, Math.min(cap, items.length)); this.cap = n; this.pos = items.map((i) => new THREE.Vector3().setFromMatrixPosition(i.m));
      this.meshes = pieces.map((p) => { const q = new THREE.InstancedMesh(p.geometry, p.material, n); q.castShadow = p.castShadow ?? true; q.receiveShadow = p.receiveShadow ?? true; if (p.customDepthMaterial) q.customDepthMaterial = p.customDepthMaterial; q.frustumCulled = false; q.instanceMatrix.setUsage(THREE.DynamicDrawUsage); if (p.colour) q.setColorAt(0, new THREE.Color(1, 1, 1)); q.count = 0; setup?.(q, p); return q; });
    }
    update(p, force) {
      if (!force && this.last.distanceToSquared(p) < this.step * this.step) return; this.last.copy(p); const r2 = (this.reach + this.step) ** 2, L = []; for (let i = 0; i < this.items.length; i++) { const d = this.pos[i].distanceToSquared(p); if (d < r2) L.push([d, i]); }
      if (L.length > this.cap) { L.sort((a, b) => a[0] - b[0]); L.length = this.cap; } this.meshes.forEach((q, j) => { L.forEach(([, i], k) => { q.setMatrixAt(k, this.items[i].ms ? this.items[i].ms[j] : this.items[i].m); if (q.instanceColor && this.items[i].c) q.setColorAt(k, this.items[i].c); }); q.count = L.length; q.visible = L.length > 0; q.instanceMatrix.needsUpdate = true; if (q.instanceColor) q.instanceColor.needsUpdate = true; });
    }
  }
  /** the whole swap in one call, for models drawn as InstancedMeshes that share the same copies in the same order (trunk + leaves):
   *  set: [{ mesh, ...the part options of bake() }], material: the lit material for the card, near/band in metres. The old meshes leave the scene.
   *  imp: photographs you already have of the same model (levels that share a tree share its pictures).
   *  Call update(camera.position) every frame before drawing. Returns null (and changes nothing) if no picture came out. */
  function swap(renderer, parent, set, mat, { near, band, cap, reach, instanceTint = 'mask', shadow = true, bake: bo, imp: given, center, setup } = {}) {
    const tinted = set.find((p) => p.mesh.instanceColor), lead = (tinted || set[0]).mesh, n = lead.count, items = []; for (const p of set) if (p.mesh.count !== n) throw new Error('impostor: the parts do not have the same number of copies');
    for (let i = 0; i < n; i++) { const m = new THREE.Matrix4(), ms = set.map((p) => { const x = new THREE.Matrix4(); p.mesh.getMatrixAt(i, x); return x; }); lead.getMatrixAt(i, m); let c = null; if (tinted) tinted.mesh.getColorAt(i, c = new THREE.Color()); items.push({ m, ms, c }); }   // the card follows the leaves (the part with its own colours); near, every part keeps its own place and size
    const imp = given || bake(renderer, set.map(({ mesh: q, ...p }) => ({ geometry: q.geometry, ...p })), bo); if (imp.blank) { imp.dispose(); return null; }
    material(mat, imp, { near, band, instanceTint }); const far = mesh(imp, mat, n); items.forEach((t, i) => { far.setMatrixAt(i, t.m); if (t.c) far.setColorAt(i, t.c); }); far.frustumCulled = false; far.receiveShadow = true; far.castShadow = shadow; if (shadow) far.customDepthMaterial = material(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), imp, { near, band }); setup?.(far);
    for (const p of set) if (!p.mesh.material.userData.impFade) fade(p.mesh.material, { near, band, center });
    const field = new Near(set.map(({ mesh: q }) => ({ geometry: q.geometry, material: q.material, castShadow: q.castShadow, receiveShadow: q.receiveShadow, customDepthMaterial: q.customDepthMaterial, colour: !!q.instanceColor })), items, { reach: reach ?? near + band + 6, cap: cap ?? n, setup });
    parent.add(far, ...field.meshes); for (const p of set) { p.mesh.removeFromParent(); p.mesh.dispose(); }
    const back = () => imp.rebake(); renderer.domElement.addEventListener('webglcontextrestored', back);   // the photographs live only on the graphics chip
    return { imp, far, field, update(p) { eye.value.copy(p); field.update(p); }, dispose() { renderer.domElement.removeEventListener('webglcontextrestored', back); if (!given) imp.dispose(); } };
  }
  return { eye, sunDir, bake, material, fade, mesh, Near, swap };
}

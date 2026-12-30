// The realistic look ("?look=real"), loaded only when it is asked for. The comic look (look.js, the ink pass, the Neutral
// tone map, the flat comic light) is the default and nothing here runs for it.
//
// What this file does, in the order drive.js calls it:
//   loadTextures   the CC0 scans (public/drive/tex/CREDITS.txt), 1K WebP, two images per set: albedo, and normal + roughness
//   install        registers the prop material / prop geometry hooks (mode.js) BEFORE the city and the traffic are built
//   shadows        one tightened sun shadow (and placeSun: it follows the car, snapped to whole shadow texels)
//   tuneWeather    the sun, the hemisphere light, the sky's environment and the haze, retuned for physically based shading
//   upgradeCity    PBR facades with real glass, roads with worn roughness and tyre lines, curbs and sidewalk concrete,
//                  roofs, lit trees with translucency, bloom for the signals
//   upgradeCar     the player car: clearcoat paint, real glass, rubber, metals (its glTF palette textures are kept)
// Every shader patch is chained onto the one already on the material (like roads.js withCutaway) and gets its own
// customProgramCacheKey, so nothing the comic look relies on is replaced.
import * as THREE from './vendor/three.module.min.js';
import { POLISH } from './polish.js';
import { hooks } from './mode.js';
import { GLOW } from './daylight.js';
import { lampPools, lightHero, shopSpill, lampLight } from './streetlight.js';
export { RealLook } from './real-post.js';
export { carLights } from './streetlight.js';
export { CarDamage, TyreFX } from './wreck.js';
export { GRASS_CAR } from './landscape.js';
export { treeCards, TREE_CARDS_ON } from './treecards.js';

const W = new THREE.Vector3(0.2126, 0.7152, 0.0722);

// ------------------------------------------------------------------ textures
const SETS = { brickD: 'brick_d', brickN: 'brick_n', concD: 'conc_d', concN: 'conc_n', curtD: 'curt_d', curtN: 'curt_n', paveD: 'pave_d', paveN: 'pave_n', asphR: 'asph_r', peel: 'peel' };
const SRGB = new Set(['brickD', 'concD', 'curtD', 'paveD']);

export async function loadTextures(base, { mobile = false } = {}) {
  const loader = new THREE.TextureLoader(), T = {};
  await Promise.all(Object.entries(SETS).map(async ([k, f]) => {
    const t = await loader.loadAsync(new URL(`tex/real/${f}.webp`, base).href);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = mobile ? 4 : 8;
    t.colorSpace = SRGB.has(k) ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    T[k] = t;
  }));
  // average linear brightness of each albedo: the shaders scale the building's own tint by (texel / average), so a
  // facade keeps its colour family while the scan supplies the detail
  T.mean = {};
  for (const k of ['brickD', 'concD', 'curtD', 'paveD']) {
    const c = document.createElement('canvas'); c.width = c.height = 16; const g = c.getContext('2d'); g.drawImage(T[k].image, 0, 0, 16, 16);
    const d = g.getImageData(0, 0, 16, 16).data; let s = 0;
    const lin = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    for (let i = 0; i < d.length; i += 4) s += 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]);
    T.mean[k] = Math.max(0.02, s / (d.length / 4));
  }
  return T;
}

// ------------------------------------------------------------------ small helpers
/** chain a shader patch onto whatever the material already has, and key the program so it never collides with the plain one */
function chain(m, patch, tag) {
  const prev = m.onBeforeCompile, prevKey = m.customProgramCacheKey;
  m.onBeforeCompile = (sh, r) => { if (prev) prev.call(m, sh, r); patch(sh, r); };
  m.customProgramCacheKey = () => (prevKey ? prevKey.call(m) : prev ? String(prev) : '') + '|real:' + tag;
  m.needsUpdate = true;
}
/** swap the patch altogether (the facade shader replaces the comic one: both declare the same attributes) */
function swap(m, patch, tag) { m.onBeforeCompile = (sh, r) => patch(sh, r); m.customProgramCacheKey = () => 'real:' + tag; m.needsUpdate = true; }
const rep = (src, token, add, where = 'after') => {
  if (!src.includes(token)) throw new Error('real.js: shader chunk not found: ' + token);
  return src.replace(token, where === 'after' ? token + '\n' + add : where === 'before' ? add + '\n' + token : add);
};

// tangent frame from screen-space derivatives (the same maths three.js uses for a normal map, for any uv we choose)
const GLSL_TBN = `
mat3 rTBN(vec3 p, vec3 n, vec2 uv) {
  vec3 dp1 = dFdx(p), dp2 = dFdy(p); vec2 duv1 = dFdx(uv), duv2 = dFdy(uv);
  vec3 dp2perp = cross(dp2, n), dp1perp = cross(n, dp1);
  vec3 T = dp2perp * duv1.x + dp1perp * duv2.x, B = dp2perp * duv1.y + dp1perp * duv2.y;
  float det = max(dot(T, T), dot(B, B)); float sc = det == 0.0 ? 0.0 : inversesqrt(det);
  return mat3(T * sc, B * sc, n);
}
vec3 rNormal(vec2 nrg, float k) { vec2 xy = (nrg * 2.0 - 1.0) * k; return vec3(xy, sqrt(max(1.0 - dot(xy, xy), 0.0001))); }
float rLum(vec3 c) { return dot(c, vec3(0.2126, 0.7152, 0.0722)); }
`;

// ------------------------------------------------------------------ the traffic cars' material (the shared prop material)
// One material for every prop (runner.js propMaterial): cars are told apart per vertex by their palette colour, baked once
// into the aProp attribute (x = which part, y = baked ambient occlusion). 0 plain, 1 paint (tinted per car), 2 glass,
// 3 rubber, 4 headlamp, 5 tail lamp, 6 chrome / bright metal, 7 body paint with its own colour, 8 satin trim, 9 light-bar lens.
const CAR_PARTS = {
  ffffff: 1, '010102': 2, '010101': 3, ffe29a: 4, '850101': 5,
  '73767d': 6, '737a82': 6, '7a828a': 6, cacaca: 6, '9aa8b5': 6,
  e2e7e9: 7, '020203': 7, d8dee2: 7, dee2e9: 7, '001b3c': 7,
  '43464c': 8, '08080a': 8, '060608': 8, '0d0d0f': 8, '030303': 8, '000000': 8,
  b10101: 9, '0108e2': 9,
};
const VEHICLES = new Set(['prop_sedan', 'prop_suv', 'prop_police', 'prop_robotaxi', 'prop_bus', 'prop_tram_end', 'prop_tram_mid']);

function propGeo(g, name) {
  const P = g.attributes.position, N = g.attributes.normal, C = g.attributes.color, n = P.count, out = new Float32Array(n * 2);
  g.computeBoundingBox(); const top = g.boundingBox.max.y, low = g.boundingBox.min.y, car = VEHICLES.has(name);
  const hex = (i) => [0, 1, 2].map((q) => Math.round(C.getComponent(i, q) * 255).toString(16).padStart(2, '0')).join('');
  for (let i = 0; i < n; i++) {
    const y = P.getY(i) - low, ny = N ? N.getY(i) : 0;
    // baked occlusion: the underside, the wheel arches and the foot of everything are darker (no light gets in there)
    const ref = car ? 0.7 : Math.min(0.5, 0.25 * (top - low));
    let ao = 0.55 + 0.45 * THREE.MathUtils.smoothstep(y, 0, ref);
    if (ny < -0.3) ao *= 0.6;
    out[i * 2] = car ? (CAR_PARTS[hex(i)] ?? 0) : (name === 'prop_lamp' && hex(i) === 'ffe9b1' ? 10 : 0); out[i * 2 + 1] = ao;   // (10: the street lamp's lens, lit at night)
  }
  g.setAttribute('aProp', new THREE.BufferAttribute(out, 2));
}

function propMaterial() {
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05 });
  chain(m, (sh) => {
    sh.uniforms.uLamp = GLOW.uLamp; sh.uniforms.uDark = GLOW.uDark;
    sh.vertexShader = rep(rep(sh.vertexShader, '#include <common>', 'attribute vec2 aProp; varying vec2 vProp;'),
      '#include <color_vertex>', `vProp = aProp;
      #ifdef USE_INSTANCING_COLOR
        // undo the blanket tint and re-apply it only to "paint" (white) vertices (as runner.js does for the comic look)
        vColor.rgb = color.rgb * mix(vec3(1.0), instanceColor.rgb, step(0.985, min(color.r, min(color.g, color.b))));
      #endif`);
    let f = rep(sh.fragmentShader, '#include <common>', 'varying vec2 vProp; uniform float uLamp, uDark;');
    f = rep(f, '#include <metalnessmap_fragment>', `
      int pc = int(vProp.x + 0.5); float pAO = vProp.y > 0.001 ? vProp.y : 1.0;
      float pCoat = 0.0, pCoatR = 0.05; vec3 pEmit = vec3(0.0);
      if (pc == 1 || pc == 7) {                       // car paint: a coloured base under a hard clear coat
        roughnessFactor = 0.3; metalnessFactor = 0.05; pCoat = 1.0; pCoatR = 0.02;
        diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.025));
      } else if (pc == 2) {                           // glass: nearly black, and a clear coat gives it its sky reflection
        diffuseColor.rgb = vec3(0.012, 0.016, 0.02); roughnessFactor = 0.05; metalnessFactor = 0.0; pCoat = 1.0; pCoatR = 0.02;
      } else if (pc == 3) {                           // rubber
        diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.03)); roughnessFactor = 0.85; metalnessFactor = 0.0;
      } else if (pc == 4) {                           // headlamp
        diffuseColor.rgb = vec3(0.9, 0.88, 0.8); roughnessFactor = 0.12; metalnessFactor = 0.0; pCoat = 1.0; pCoatR = 0.02; pEmit = vec3(2.4, 2.25, 1.9) * mix(1.0, 2.6, uLamp) * (1.0 - 0.45 * uDark);   // (headlamps: brighter once the street lamps are on, a little less at night (uDark) so a near one is not a big white blob; steady)
      } else if (pc == 5) {                           // tail lamp
        roughnessFactor = 0.15; metalnessFactor = 0.0; pCoat = 1.0; pCoatR = 0.03; pEmit = vec3(2.6, 0.06, 0.03) * mix(1.0, 1.35, uLamp);
      } else if (pc == 6) {                           // chrome and bright metal
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72), 0.6); roughnessFactor = 0.26; metalnessFactor = 0.95;
      } else if (pc == 8) {                           // satin trim
        diffuseColor.rgb = max(diffuseColor.rgb, vec3(0.02)); roughnessFactor = 0.5; metalnessFactor = 0.1;
      } else if (pc == 9) {                           // light-bar lens
        roughnessFactor = 0.2; metalnessFactor = 0.0; pCoat = 1.0; pCoatR = 0.03; pEmit = diffuseColor.rgb * 1.6;
      } else if (pc == 10) {                          // street lamp lens: a steady warm glow once the lamps come on (uLamp), pale glass by day
        diffuseColor.rgb = vec3(0.8, 0.72, 0.55); roughnessFactor = 0.2; metalnessFactor = 0.0; pEmit = vec3(1.0, 0.7, 0.38) * (0.15 + 7.0 * uLamp * (1.0 - 0.35 * uDark));
      } else { roughnessFactor = 0.62; metalnessFactor = 0.04; }`);
    f = rep(f, '#include <lights_physical_fragment>', 'material.clearcoat = pCoat; material.clearcoatRoughness = min(1.0, pCoatR + geometryRoughness);');
    f = rep(f, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += pEmit;');
    f = rep(f, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= pAO; reflectedLight.indirectSpecular *= mix(1.0, pAO, 0.5);', 'replace');
    sh.fragmentShader = f;
  }, 'prop');
  return m;
}

/** call before anything that builds the city, the traffic or the street props */
export function install() {
  hooks.propMaterial = propMaterial;
  hooks.propGeo = propGeo;
}

// ------------------------------------------------------------------ lighting
/** the sun's shadow: one PCF map, tightened around the car (the comic look's +/-110 m box at 1024 px was ~21 cm a texel) */
export function shadows(sun, mobile) {
  const half = mobile ? 62 : 80, size = mobile ? 2048 : 4096;
  sun.shadow.mapSize.set(size, size);
  Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near: 1, far: 460 });
  sun.shadow.bias = -0.0002; sun.shadow.normalBias = mobile ? 0.07 : 0.05;
  sun.userData.texel = (2 * half) / size;   // metres per shadow texel across the light's view
  sun.userData.lead = 16;                   // the box is centred a little ahead of the car: the camera looks ahead
  // a low sun's shadows are long (a 30 m building throws 240 m at 7 degrees): the light stands further off and sees further, so tall buildings toward the sun are in the map
  sun.userData.dist = 330; sun.shadow.camera.far = 760;
  sun.userData.half = { near: half, fly: mobile ? 118 : 150 };   // the opening flyover looks over far more street than the chase does: a bigger box while it plays
  sun.userData.size = size;
}

/** put the sun (and so its shadow box) round the car, ahead of it, snapped to whole shadow texels so the shadows don't shimmer as it moves */
export function placeSun(sun, carPos, fwd, dir, wide = false) {
  const want = wide ? sun.userData.half.fly : sun.userData.half.near, cam = sun.shadow.camera;
  if (cam.right !== want) { Object.assign(cam, { left: -want, right: want, top: want, bottom: -want }); cam.updateProjectionMatrix(); sun.userData.texel = (2 * want) / sun.userData.size; sun.userData.lead = wide ? 0 : 16; }
  const texel = sun.userData.texel, t = carPos.clone().addScaledVector(fwd, sun.userData.lead);
  const d = dir.clone().normalize(), r = new THREE.Vector3(0, 1, 0).cross(d).normalize(), u = d.clone().cross(r);
  const a = t.dot(r), b = t.dot(u);
  t.addScaledVector(r, Math.round(a / texel) * texel - a).addScaledVector(u, Math.round(b / texel) * texel - b);
  sun.target.position.copy(t); sun.position.copy(t).addScaledVector(d, sun.userData.dist || 220);
}

/** the realistic light: the sun where it really is (daylight.js already worked it out for this instant and the weather: scene.userData.light),
 *  its colour and strength, the hemisphere fill, the sky's own environment doing most of the ambient and all of the reflections, the haze and the grade */
export function tuneWeather(w, { scene, renderer, sun, hemi, look }) {
  const L = scene.userData.light, cloud = w.cloud / 100;
  sun.intensity = L.sunI; sun.color.copy(L.sunColor);                  // the sun by day (a hard sun and a weak fill: deep, cool shadows), the moon at night
  hemi.color.copy(L.hemiSky); hemi.groundColor.copy(L.hemiGround); hemi.intensity = L.hemiI;
  scene.environmentIntensity = L.env;
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = L.exposure;
  const fog = w.code === 45 || w.code === 48;
  // aerial haze is the post pass's job (from depth); the linear fog is left only to hide the cull edge (city.cull reads fog.far, so that stays)
  scene.fog.near = scene.fog.far * 0.7;
  look.setAtmosphere({ haze: L.haze, sunColor: L.sunColor, sunDir: L.sunDir, k: fog ? 0.006 : THREE.MathUtils.lerp(0.0004, 0.0009, Math.min(1, cloud * 0.85 + w.rain * 0.3)), mix: fog ? 0.9 : 0.45 });
  const u = look.m.fin.uniforms; u.uSat.value = L.sat; u.uContrast.value = L.con; u.uTint.value.copy(L.tint);
  scene.getObjectByName('city_pools') && (scene.getObjectByName('city_pools').visible = L.lamp > 0.01 && L.dark < 0.999);   // (the decals are the dusk's pools; at night lampLight lights the street)
  scene.getObjectByName('shop_spill') && (scene.getObjectByName('shop_spill').visible = L.dark < 0.999);
}

// ------------------------------------------------------------------ the world
// ?fx=new only (polish.js): weathering on the walls. Value noise from the wall's own hash, in facade metres (vFac: along the wall, up it).
const WEATHER_FN = `
      float wNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }`;
const WEATHER_GLSL = `
        { // weathering: two scales of staining, rain streaks below each sill, runoff under the parapet, splash grime at the foot
          vec2 wp = vFac * vec2(0.11, 0.085) + seed * 37.0;
          float big = wNoise(wp) * 0.6 + wNoise(wp * 2.3 + 5.1) * 0.4, fine = wNoise(vFac * 1.7 + seed * 11.0);
          float stain = smoothstep(0.25, 0.75, big) * (0.55 + 0.9 * fine);
          float half_ = 0.5 * (hi.x - lo.x), colx = abs(cell.x - 0.5 * (lo.x + hi.x)) / max(half_, 1e-3);
          float drop = (lo.y - cell.y) * floorH;                                     // metres below this floor's sill
          float sn = wNoise(vec2(vFac.x * 11.0, vFac.y * 0.22 + seed * 3.0));     // thin vertical runs, not blocks
          float streak = step(0.5, id.y) * step(0.0, drop) * (1.0 - smoothstep(0.0, 2.6, drop)) * (1.0 - smoothstep(0.45, 1.1, colx)) * sn * sn;
          float roof = smoothstep(height - 1.6, height - 0.1, vFac.y) * (0.55 + 0.45 * wNoise(vec2(vFac.x * 1.3, seed * 5.0)));
          float splash = (1.0 - smoothstep(0.0, 1.1, vFac.y)) * (0.6 + 0.4 * fine);
          float far = smoothstep(0.5, 3.0, max(fwidth(vFac.x), fwidth(vFac.y)));   // far away: the patches only, the fine breakup averages out
          float dirt = clamp(stain * 0.45 + mix(streak * 0.6 + roof * 0.45 + splash * 0.35, (roof + splash) * 0.22, far), 0.0, 0.7) * (1.0 - win);
          vec3 tone = mix(vec3(0.93, 0.95, 1.0), vec3(1.05, 1.0, 0.92), h21(vec2(seed * 7.0, 1.7))) * mix(0.9, 1.04, h21(vec2(seed * 3.0, 8.1)));   // each building a touch warmer or cooler, lighter or darker
          diffuseColor.rgb = mix(diffuseColor.rgb * mix(vec3(1.0), tone, 1.0 - win), diffuseColor.rgb * vec3(0.55, 0.52, 0.47), dirt);
          wRough = mix(wRough, min(1.0, wRough + 0.18), dirt);
        }`;
function wallPatch(T) {
  return (sh) => {
    Object.assign(sh.uniforms, {
      rBrickD: { value: T.brickD }, rBrickN: { value: T.brickN }, rConcD: { value: T.concD }, rConcN: { value: T.concN }, rCurtD: { value: T.curtD }, rCurtN: { value: T.curtN },
      rMean: { value: new THREE.Vector3(T.mean.brickD, T.mean.concD, T.mean.curtD) }, uLit: GLOW.uLit, uDark: GLOW.uDark,
    });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aInfo; varying vec3 vInfo; varying vec2 vFac;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvInfo = aInfo; vFac = uv;');
    let f = sh.fragmentShader;
    f = rep(f, '#include <common>', `
      uniform sampler2D rBrickD, rBrickN, rConcD, rConcN, rCurtD, rCurtN; uniform vec3 rMean; uniform float uLit, uDark; varying vec3 vInfo; varying vec2 vFac;
      ${GLSL_TBN}
      float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      vec3 wEm = vec3(0.0), wEmD = vec3(0.0);   // light given off: wEm only when it is dark (uLit), wEmD always (a sign's own faint colour)
      float wRough = 0.8, wMetal = 0.0, wAO = 1.0; vec3 wNr = vec3(0.5, 0.5, 1.0); vec2 wTilt = vec2(0.0), wUv = vec2(0.0);${POLISH ? WEATHER_FN : ''}`);
    f = rep(f, '#include <color_fragment>', `
      float style = vInfo.x, height = vInfo.y, seed = vInfo.z;
      // (at night, uDark, the building's seed is snapped to a 1/4096 grid: it is one value per building, but its interpolation wobbles in the last bits from
      // pixel to pixel, and the window hashes below (sin of ~1e4) turn that wobble into a different answer per pixel: every lit facade was a field of
      // per-pixel speckle. The light is set once per drive, so this never switches while you play; by day and at dusk the seed is as it was)
      if (uDark > 0.5) seed = floor(seed * 4096.0 + 0.5) / 4096.0;
      vec3 tint = diffuseColor.rgb;
      bool isBrick = style < 0.5, isTower = style > 2.5;
      tint = mix(vec3(rLum(tint)), tint, isTower ? 0.4 : 0.75);     // the comic palette is candy: pull it toward real brick, stucco and glass (glass most), same colour family
      vec2 uvB = vFac / 1.9, uvC = vFac / 2.7, uvG = vFac / vec2(21.7, 35.0);     // tile sizes in metres (the scans' real sizes)
      wUv = isBrick ? uvB : (isTower ? uvG : uvC);
      vec2 gx = dFdx(wUv), gy = dFdy(wUv);
      vec3 alb, nr;
      if (isBrick) { alb = textureGrad(rBrickD, uvB, gx, gy).rgb; nr = textureGrad(rBrickN, uvB, gx, gy).rgb; }
      else if (isTower) { alb = textureGrad(rCurtD, uvG, gx, gy).rgb; nr = textureGrad(rCurtN, uvG, gx, gy).rgb; }
      else { alb = textureGrad(rConcD, uvC, gx, gy).rgb; nr = textureGrad(rConcN, uvC, gx, gy).rgb; }
      float mean = isBrick ? rMean.x : (isTower ? rMean.z : rMean.y), al = rLum(alb);
      vec3 wallCol = tint * (al / mean) * mix(vec3(1.0), alb / max(al, 1e-3), 0.35);
      wRough = nr.b; wNr = nr; wAO = mix(0.55, 1.0, smoothstep(0.0, 3.2, vFac.y));   // baked ground-contact occlusion
      if (isTower) {
        // glass curtain wall: the scan gives the panels and mullions; panels are reflective tinted glass, a spandrel band marks each floor slab
        float pm = smoothstep(0.01, 0.05, al), fy = fract(vFac.y / 3.9), band = 1.0 - smoothstep(0.17, 0.21, fy);
        vec3 panel = tint * (al / mean) * vec3(0.95, 1.0, 1.03);
        diffuseColor.rgb = mix(wallCol * 0.35, panel, pm);
        diffuseColor.rgb = mix(diffuseColor.rgb, tint * 0.5, band);
        wRough = mix(0.5, clamp(nr.b * 0.5 + 0.03, 0.03, 0.4), pm * (1.0 - band)); wMetal = pm * (1.0 - band) * 0.25;
        wAO *= 1.0 - 0.15 * band;
        // night: whole floors of the tower are lit, with the odd dark panel (steady, hashed from the panel's place)
        vec2 tid = floor(vFac / vec2(3.1, 3.9)); float tfl = h21(vec2(tid.y, seed * 13.0 + 1.0)), tpc = h21(tid + seed * 91.0);
        float far = smoothstep(1.0, 4.0, max(fwidth(vFac.x), fwidth(vFac.y)));   // a pixel that covers several rooms shows the average, not noise
        // at night (uDark) fewer floors are lit (offices empty out), each lit panel at its own level instead of one flat cream band, and a pixel that
        // covers more than about half a panel already shows the average: the full-strength bands sparkled into noisy white blocks on a phone
        float farN = mix(far, smoothstep(0.35, 1.5, max(fwidth(vFac.x), fwidth(vFac.y))), uDark);
        float tLit = step(mix(0.36, 0.55, uDark), tfl) * step(0.14, tpc) * mix(1.0, 0.5 + 0.5 * h21(tid * 1.7 + seed * 7.0 + 3.1), uDark);
        wEm += mix(mix(vec3(1.0, 0.8, 0.52), vec3(0.78, 0.88, 1.0), step(0.6, h21(tid + 9.0 + seed))), vec3(0.93, 0.83, 0.67), farN * uDark) * mix(tLit, mix(0.55, 0.3, uDark), farN) * mix(pm, 0.8, farN * uDark) * (1.0 - band) * 0.7;
      } else {
        float bay = isTower ? 1.55 : (style > 1.5 ? 2.4 : 3.0), floorH = style > 2.5 ? 3.9 : 3.6;
        vec2 cell = vec2(fract(vFac.x / bay), fract(vFac.y / floorH)), id = vec2(floor(vFac.x / bay), floor(vFac.y / floorH));
        vec2 lo = style > 1.5 ? vec2(0.12, 0.22) : vec2(0.22, 0.3), hi = style > 1.5 ? vec2(0.88, 0.82) : vec2(0.78, 0.84);
        if (id.y < 0.5) { lo = vec2(0.05, 0.08); hi = vec2(0.95, 0.78); }           // storefront glass on the ground floor
        vec2 aa = fwidth(vFac / vec2(bay, floorH)) * 1.2;
        float win = smoothstep(lo.x, lo.x + aa.x, cell.x) * (1.0 - smoothstep(hi.x - aa.x, hi.x, cell.x)) * smoothstep(lo.y, lo.y + aa.y, cell.y) * (1.0 - smoothstep(hi.y - aa.y, hi.y, cell.y));
        win *= step(0.0, vFac.y) * (1.0 - step(height - 0.9, vFac.y));              // no windows in the parapet
        float rnd = h21(id + seed * 91.0), blind = step(0.9, rnd);
        vec2 sz = vec2(bay, floorH), a = (cell - lo) * sz, b = (hi - cell) * sz;     // metres inside the opening to its left/bottom and right/top edges
        float rim = 1.0 - smoothstep(0.06, 0.13, min(min(a.x, a.y), min(b.x, b.y)));  // the window frame (dark, satin metal)
        vec3 glass = (style > 1.5 ? vec3(0.17, 0.22, 0.27) : vec3(0.03, 0.036, 0.045)) * mix(0.7, 1.3, rnd);
        glass = mix(glass, vec3(0.34, 0.27, 0.18), blind);                          // blinds and lit interiors
        vec3 frame = vec3(0.045, 0.045, 0.05);
        vec3 pane = mix(glass, frame, rim);
        diffuseColor.rgb = mix(wallCol, pane, win);
        wRough = mix(nr.b, mix(mix(0.05, 0.7, blind), 0.45, rim), win);
        wMetal = win * mix(style > 1.5 ? 0.75 : 0.0, 0.6, rim) * (1.0 - blind);
        // the reveal: window edges tilt the surface inward, so the sun and sky catch them and the glass reads as set back
        vec2 t0 = vec2(1.0) - smoothstep(vec2(0.0), vec2(0.12), a), t1 = vec2(1.0) - smoothstep(vec2(0.0), vec2(0.12), b);
        wTilt = (t0 - t1) * win * 0.9;
        wNr.xy = mix(nr.xy, vec2(0.5), win * (1.0 - rim));
        wAO *= (1.0 - 0.3 * rim * win) * mix(1.0, 0.82, win);
        // ---- the street's own light: lit rooms, and a shop sign over each ground-floor storefront
        float grd = 1.0 - step(0.5, id.y);
        float roomR = h21(id * 1.31 + seed * 53.0 + 4.7), roomC = h21(id.yx * 2.17 + seed * 29.0 + 1.3);
        vec3 wc = roomC < 0.55 ? vec3(1.0, 0.7, 0.36) : (roomC < 0.85 ? vec3(0.95, 0.88, 0.7) : vec3(0.55, 0.65, 1.0));   // warm bulbs, white, and the odd TV blue
        float farR = mix(smoothstep(1.0, 4.0, max(fwidth(vFac.x), fwidth(vFac.y))), smoothstep(0.35, 1.5, max(fwidth(vFac.x), fwidth(vFac.y))), uDark);   // (at night the average sooner: see the towers above)
        // (at night, uDark, a pixel that covers a room or more gets the rooms' average colour, level and window area: per-room colours and levels
        // at a pixel or two a room sparkled warm / white / blue across every far facade)
        float fN = farR * uDark, winA = (hi.x - lo.x) * (hi.y - lo.y);
        wEm += mix(wc, vec3(0.93, 0.78, 0.55), fN) * mix(win * (1.0 - rim), winA * 0.8, fN) * mix(step(grd > 0.5 ? 0.12 : 0.5, roomR), grd > 0.5 ? 0.88 : 0.5, farR) * mix(mix(0.6, 1.5, roomR), 1.05, fN) * (grd > 0.5 ? 1.4 : 1.0);
        if (grd > 0.5 && style < 2.5) {
          float bw = bay * 2.0, sid = floor(vFac.x / bw);
          vec2 q = (vec2(fract(vFac.x / bw), cell.y) - vec2(0.5, 0.9)) / vec2(0.42, 0.075);
          float inB = step(abs(q.x), 1.0) * step(abs(q.y), 1.0) * step(0.35, h21(vec2(sid, seed * 17.0 + 2.0))) * step(0.0, vFac.y);
          float pk = h21(vec2(sid + 3.0, seed * 7.0));
          vec3 sc = pk < 0.16 ? vec3(1.0, 0.1, 0.08) : pk < 0.32 ? vec3(1.0, 0.72, 0.08) : pk < 0.48 ? vec3(0.1, 0.9, 0.32) : pk < 0.64 ? vec3(0.08, 0.72, 1.0) : pk < 0.8 ? vec3(1.0, 0.18, 0.72) : vec3(1.0, 0.45, 0.08);
          float glyph = step(0.42, h21(vec2(floor((q.x * 0.5 + 0.5) * 11.0), floor((q.y * 0.5 + 0.5) * 2.0) + sid * 5.0 + seed * 7.0)));
          float edge = smoothstep(0.74, 0.88, max(abs(q.x), abs(q.y))), tube = max(glyph * (1.0 - edge), edge);
          diffuseColor.rgb = mix(diffuseColor.rgb, mix(sc * 0.06, mix(sc * 0.5, vec3(0.7, 0.66, 0.55), glyph), tube), inB);   // by day: a painted sign, readable
          wEm += sc * tube * inB * 3.0;                    // at night: neon-bright lettering and a lit border (steady)
          wEmD += sc * tube * inB * 0.06;
          wRough = mix(wRough, 0.3, inB);
        }
${POLISH ? WEATHER_GLSL : ''}      }
      diffuseColor.rgb *= mix(1.0, 0.8, 1.0 - smoothstep(0.0, 0.25, vFac.y));       // street grime`);
    f = rep(f, '#include <roughnessmap_fragment>', 'roughnessFactor = wRough;');
    f = rep(f, '#include <metalnessmap_fragment>', 'metalnessFactor = wMetal;');
    // (at night, uDark, the rooms and floors give off a little over half the dusk's light: against a dark street the dusk values were flat white blocks; the neon signs keep most of theirs)
    f = rep(f, '#include <emissivemap_fragment>', 'totalEmissiveRadiance += wEm * uLit * (1.0 - 0.45 * uDark) + wEmD;');
    f = rep(f, '#include <normal_fragment_maps>', `{ vec3 mN = rNormal(wNr.xy, 1.0); mN.xy += wTilt; mN = normalize(mN); normal = normalize(rTBN(-vViewPosition, normal, wUv) * mN); }`, 'replace');
    f = rep(f, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= wAO; reflectedLight.indirectSpecular *= mix(1.0, wAO, 0.6);', 'replace');
    sh.fragmentShader = f;
  };
}

/** concrete sidewalk: a tiled albedo + normal + roughness through whatever uv the surface offers */
function paveSnippet() { return `
  uniform sampler2D rPaveD, rPaveN; uniform float rPaveMean; ${GLSL_TBN}
  float pRough = 0.85; vec3 pNr = vec3(0.5, 0.5, 1.0); vec2 pUv = vec2(0.0);`; }
const paveUniforms = (sh, T) => Object.assign(sh.uniforms, { rPaveD: { value: T.paveD }, rPaveN: { value: T.paveN }, rPaveMean: { value: T.mean.paveD } });
const paveShade = (f, uvExpr, tint) => {
  f = rep(f, '#include <map_fragment>', `
    pUv = ${uvExpr};
    { vec4 pd = texture2D(rPaveD, pUv); vec3 pn = texture2D(rPaveN, pUv).rgb;
      diffuseColor.rgb = ${tint} * (rLum(pd.rgb) / rPaveMean) * mix(vec3(1.0), pd.rgb / max(rLum(pd.rgb), 1e-3), 0.3); pNr = pn; pRough = pn.b; }`, 'replace');
  f = rep(f, '#include <roughnessmap_fragment>', 'roughnessFactor = pRough;');
  f = rep(f, '#include <normal_fragment_maps>', 'normal = normalize(rTBN(-vViewPosition, normal, pUv) * rNormal(pNr.xy, 1.0));', 'replace');
  return f;
};

function groundPatch(T) {   // the terrain / sidewalk mesh: uv = metres / 3
  return (sh) => {
    paveUniforms(sh, T);
    let f = rep(sh.fragmentShader, '#include <common>', paveSnippet());
    sh.fragmentShader = paveShade(f, 'vMapUv * (3.0 / 1.8)', 'diffuseColor.rgb * 0.4');
  };
}
function curbPatch(T) {     // curbs have no uv at all: project the concrete in world space (top faces on x,z; sides along the curb and up)
  return (sh) => {
    paveUniforms(sh, T);
    sh.vertexShader = rep(rep(sh.vertexShader, '#include <common>', 'varying vec3 vWP; varying vec3 vWN;'), '#include <project_vertex>',
      'vWP = (modelMatrix * vec4(transformed, 1.0)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);');
    let f = rep(sh.fragmentShader, '#include <common>', 'varying vec3 vWP; varying vec3 vWN;\n' + paveSnippet());
    sh.fragmentShader = paveShade(f, '(abs(vWN.y) > 0.6 ? vWP.xz : vec2(dot(vWP.xz, vec2(-vWN.z, vWN.x)), vWP.y)) / 1.8', 'diffuseColor.rgb * 0.30');
  };
}
function roofPatch(T) {
  return (sh) => {
    paveUniforms(sh, T);
    let f = rep(sh.fragmentShader, '#include <common>', paveSnippet());
    // the comic roof patch (city.js) washes the roof texture halfway to white after map_fragment: not in the realistic look
    f = f.replace('diffuseColor.rgb = mix(diffuseColor.rgb, vec3(1.0), 0.5);', '');
    f = rep(f, '#include <map_fragment>', 'pUv = vMapUv * (8.0 / 1.8); { vec3 pn = texture2D(rPaveN, pUv).rgb; pNr = pn; pRough = 0.9; }');
    f = rep(f, '#include <roughnessmap_fragment>', 'roughnessFactor = 0.9;');
    sh.fragmentShader = rep(f, '#include <normal_fragment_maps>', 'normal = normalize(rTBN(-vViewPosition, normal, pUv) * rNormal(pNr.xy, 0.7));', 'replace');
  };
}

/** worn asphalt: roughness from the scan with patchy wear, darker polished tyre tracks down each lane */
function roadPatch(T) {
  return (sh) => {
    sh.uniforms.rAsphR = { value: T.asphR }; sh.uniforms.uLit = GLOW.uLit;
    let f = rep(sh.fragmentShader, '#include <common>', 'uniform sampler2D rAsphR; uniform float uLit;');
    f = f.replace('roughnessFactor = mix(roughnessFactor, 0.16, uWet);', `
      float rr = texture2D(rAsphR, tuv).r, rr2 = texture2D(rAsphR, tuv * 0.23 + 0.37).r;
      roughnessFactor = clamp(mix(rr, rr2, 0.4) * 1.05, 0.5, 1.0);
      float twoWay = step(1.5, vRoad.y), nLane = twoWay > 0.5 ? max(1.0, floor(vRoad.x * 0.5 + 0.5)) : max(1.0, vRoad.x);
      float lanePos = twoWay > 0.5 ? fract(across * 2.0) : across, laneW = w * (twoWay > 0.5 ? 0.5 : 1.0) / nLane;
      float off = (fract(lanePos * nLane) - 0.5) * laneW;
      float track = max(exp(-pow((off - 0.78) / 0.3, 2.0)), exp(-pow((off + 0.78) / 0.3, 2.0)));
      float parkM = vPark > 0.5 ? clamp(step(across * w, vPark) + step((1.0 - across) * w, vPark), 0.0, 1.0) : 0.0;
      track *= (1.0 - parkM) * smoothstep(0.0, 1.0, vMark);
      diffuseColor.rgb *= 1.0 - 0.2 * track; roughnessFactor *= 1.0 - 0.18 * track;
      float wear = smoothstep(0.35, 0.8, texture2D(rAsphR, tuv * 0.071 + 0.6).g); diffuseColor.rgb *= 1.0 - 0.1 * wear;
      roughnessFactor = mix(roughnessFactor, 0.16, uWet);`);
    // wet roads at night: the lit city's glow in the water, strongest at grazing angles (a cheap stand-in for the lamp and sign reflections; steady)
    f = rep(f, '#include <emissivemap_fragment>', `{ float gl = pow(1.0 - clamp(abs(dot(normalize(vViewPosition), normal)), 0.0, 1.0), 5.0);
      totalEmissiveRadiance += uWet * uLit * gl * (0.2 + 0.5 * texture2D(rAsphR, tuv * 0.5).g) * vec3(0.62, 0.74, 1.0) * 0.12; }`);
    sh.fragmentShader = f;
  };
}

/** the street trees: proper lighting. The leaf cards' own normals (all flat, all pointing one way per card) are replaced by
 *  a rounded canopy normal, so the crown shades like a volume; backlit leaves let the sun through; the low canopy is darker */
function leafPatch() {
  return (sh) => {
    sh.vertexShader = rep(rep(sh.vertexShader, '#include <common>', 'varying float vLeafH;'), '#include <begin_vertex>', 'vLeafH = color.r;');
    sh.vertexShader = rep(sh.vertexShader, '#include <beginnormal_vertex>', `{ float lh = color.r; vec3 rn = vec3(position.x, (lh - 0.45) * (length(position.xz) + 0.8) * 1.4, position.z);
        objectNormal = normalize(mix(objectNormal, normalize(rn), 0.75)); }`);
    let f = rep(sh.fragmentShader, '#include <common>', 'varying float vLeafH;');
    f = rep(f, '#include <normal_fragment_begin>', 'normal = normalize(vNormal); nonPerturbedNormal = normal;       // the rounded canopy normal, on both sides of a card');
    f = rep(f, '#include <emissivemap_fragment>', `
      #if NUM_DIR_LIGHTS > 0
        float lt = pow(clamp(-dot(directionalLights[0].direction, normalize(vViewPosition)), 0.0, 1.0), 1.2);
        totalEmissiveRadiance += diffuseColor.rgb * directionalLights[0].color * lt * 0.45 * mix(0.5, 1.0, vLeafH);   // sun through the leaves
      #endif`);
    f = rep(f, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(0.7, 1.0, vLeafH); reflectedLight.indirectSpecular *= mix(0.6, 1.0, vLeafH);', 'replace');
    sh.fragmentShader = f;
  };
}

/** the same light on the far trees' cards (treecards.js): impMask is 0 on bark, else 0.1 + 0.9 x the height in the canopy (vLeafH above) */
export function cardLeafLight(m) {
  chain(m, (sh) => {
    let f = rep(sh.fragmentShader, '#include <emissivemap_fragment>', `
      float vLeafH = clamp((impMask - 0.1) / 0.9, 0.0, 1.0), isLeaf = step(0.05, impMask);
      #if NUM_DIR_LIGHTS > 0
        float lt = pow(clamp(-dot(directionalLights[0].direction, normalize(vViewPosition)), 0.0, 1.0), 1.2);
        totalEmissiveRadiance += isLeaf * diffuseColor.rgb * directionalLights[0].color * lt * 0.45 * mix(0.5, 1.0, vLeafH);
      #endif`);
    // (directDiffuse: the crown's shade on itself, which the real leaves get from the shadow map)
    f = rep(f, '#include <aomap_fragment>', 'reflectedLight.indirectDiffuse *= mix(0.7, 1.0, vLeafH); reflectedLight.indirectSpecular *= mix(0.6, 1.0, vLeafH); reflectedLight.directDiffuse *= mix(1.0, mix(0.28, 0.9, vLeafH), isLeaf); reflectedLight.directSpecular *= 0.25;', 'replace');
    sh.fragmentShader = f;
  }, 'cardleaf');
}

/** landscape.js builds the terrain wound face-down (its comment says up), so from above it is back-face culled and the sky dome shows
 *  wherever nothing is draped on it (the sidewalk strips, plazas, bare lots). In the comic look that reads as a tan strip; in the realistic look
 *  it is the pale horizon colour with bloom on it. Flip the winding and the normals once (the tiles share the original's vertex buffers), so the
 *  terrain is a real surface: it takes the pavement material below, the sun and the shadows. */
function faceTerrainUp(city) {
  const idxDone = new Set(), nrmDone = new Set();
  city.group.traverse((o) => {
    if (!o.isMesh || !/^ground(_tile)?$/.test(o.name)) return;
    const g = o.geometry, I = g.index, N = g.attributes.normal;
    if (I && !idxDone.has(I)) { idxDone.add(I); const a = I.array; for (let k = 0; k + 2 < a.length; k += 3) { const t = a[k + 1]; a[k + 1] = a[k + 2]; a[k + 2] = t; } I.needsUpdate = true; }
    if (N && !nrmDone.has(N)) { nrmDone.add(N); const a = N.array; for (let k = 0; k < a.length; k++) a[k] = -a[k]; N.needsUpdate = true; }
  });
}

/** change the city's materials after it is built and before anything is drawn or compiled */
export function upgradeCity({ city, T, scene, hero = null }) {
  faceTerrainUp(city);
  if (hero) lightHero(hero, chain);   // the hand-built storefronts: their painted signs and shop windows light up at night
  const pools = lampPools(city, scene); if (pools) scene.add(pools);
  let spill = null; if (hero) { spill = shopSpill(hero, city); if (spill) scene.add(spill); }   // soft light pools under the street lamps (streetlight.js)
  scene.userData.lampMap = lampLight(city, spill?.userData.spots || []);   // the night's lamp light, applied by the final pass (real-post.js)
  const seen = new Set(), once = (m, tag, fn) => { if (seen.has(m)) return; seen.add(m); (tag === 'walls' ? swap : chain)(m, fn, tag); };
  city.group.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material;
    if (o.name === 'walls' || o.name === 'walls_tile') once(m, 'walls', wallPatch(T));
    else if (o.name === 'roofs' || o.name === 'roofs_tile') once(m, 'roofs', roofPatch(T));
    else if (o.name === 'ground' || o.name === 'ground_tile') once(m, 'ground', groundPatch(T));
    else if (o.name === 'curbs' || o.name === 'curbs_tile') once(m, 'curbs', curbPatch(T));
    else if (/^tree_leaves_/.test(o.name)) once(m, 'leaves', leafPatch());
    if (m.userData?.wet) once(m, 'road', roadPatch(T));
  });
  // roads that aren't flagged by name above (the route road, the junctions) are found by their wet-road uniform
  for (const s of city.surfaces || []) if (s.material?.userData?.wet) once(s.material, 'road', roadPatch(T));
  // the signals: lit lamps pushed above 1 so they bloom
  scene.traverse((o) => { if (o.name === 'signal_lamps') o.material.color.setScalar(o.material.transparent ? 1.6 : 3.4); });
}

/** call once the traffic signals exist (drive.js, after new Signals: upgradeCity runs before them, so its signal_lamps line above finds nothing) */
export function upgradeSignals(scene) {
  scene.traverse((o) => { if (o.name === 'signal_lamps' && o.material.transparent) chain(o.material, signalGlowPatch, 'sigglow'); });
}

/** the signals' glow (a flat 0.42 m additive disc by day, as before) at night (uDark): a soft radial falloff, 0.6 the size, and never bigger on screen
 *  than it is at 22 m (closer than that the disc shrinks with the distance), so a signal beside the on-foot camera, which stands at the heads' height,
 *  is a small glow round the lamp and not a big flat disc */
function signalGlowPatch(sh) {
  sh.uniforms.uDark = GLOW.uDark;
  sh.vertexShader = rep(rep(sh.vertexShader, '#include <common>', 'uniform float uDark; varying float vGlowR;'), '#include <begin_vertex>', `
    vGlowR = length(position) / 0.42;
    { vec4 gc = modelViewMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0); float gk = clamp(-gc.z / 22.0, 0.15, 1.0);
      transformed *= mix(1.0, 0.6 * gk, uDark); }`);
  sh.fragmentShader = rep(rep(sh.fragmentShader, '#include <common>', 'uniform float uDark; varying float vGlowR;'), '#include <opaque_fragment>',
    '{ float gf = 1.0 - clamp(vGlowR, 0.0, 1.0); diffuseColor.a *= mix(1.0, gf * gf * 1.4, uDark); outgoingLight *= mix(1.0, gf * gf * 1.4, uDark); }', 'before');
}

/** the streetcar rails (tram.js: bright steel, metalness 0.8, roughness 0.32) at night: the moon is the only direct light, and its highlight ran down
 *  every rail as a blue-white line brighter than the street lamps. At night (uDark) the steel is rougher and duller, so the highlight spreads and fades;
 *  by day it is untouched */
export function upgradeRails(mesh) {
  if (!mesh?.material) return;
  chain(mesh.material, (sh) => {
    sh.uniforms.uDark = GLOW.uDark;
    let f = rep(sh.fragmentShader, '#include <common>', 'uniform float uDark;');
    f = rep(f, '#include <roughnessmap_fragment>', 'roughnessFactor = mix(roughnessFactor, 0.7, uDark);');
    sh.fragmentShader = rep(f, '#include <metalnessmap_fragment>', 'metalnessFactor = mix(metalnessFactor, 0.35, uDark); diffuseColor.rgb *= 1.0 - 0.5 * uDark;');
  }, 'rails');
}

// ------------------------------------------------------------------ the player's car
/** car.glb is one mesh per material (named "<n>_•_<Name>"): paint gets a clear coat and a fine orange-peel, glass and rubber become
 *  what they are. Its palette textures (colour, roughness, metalness) are kept, so every colour stays exactly the car's. */
export function upgradeCar(carModel, T) {
  const peel = T.peel;
  const phys = (src, over) => {
    const m = new THREE.MeshPhysicalMaterial({ map: src.map, roughnessMap: src.roughnessMap, metalnessMap: src.metalnessMap, side: src.side, color: src.color, roughness: src.roughness, metalness: src.metalness, ...over });
    m.name = src.name; return m;
  };
  const detail = (m, kind) => chain(m, (sh) => {
    sh.uniforms.rPeel = { value: peel };
    sh.vertexShader = rep(rep(sh.vertexShader, '#include <common>', 'varying vec3 vOP; varying vec3 vON;'), '#include <begin_vertex>', 'vOP = position; vON = normal;');
    let f = rep(sh.fragmentShader, '#include <common>', 'uniform sampler2D rPeel; varying vec3 vOP; varying vec3 vON;');
    // one sample from the plane the surface faces most (object space), as a bump on the normal and a wobble on the roughness
    f = rep(f, '#include <normal_fragment_maps>', `{
      vec3 an = abs(vON); vec2 pu = an.y > max(an.x, an.z) ? vOP.xz : (an.x > an.z ? vOP.zy : vOP.xy);
      vec2 pk = texture2D(rPeel, pu * ${kind === 'paint' ? '2.5' : '5.0'}).rg;
      // paint is smooth glass-like clear coat: a screen-derivative bump on a fine texture aliased into sparkle, so only the rubber gets one, gently
      ${kind === 'paint' ? '' : `float hh = pk.r - 0.5; vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition);
      vec2 dh = clamp(vec2(dFdx(hh), dFdy(hh)), -0.08, 0.08) * 0.25;
      vec3 r1 = cross(dpy, normal), r2 = cross(normal, dpx); float det = dot(dpx, r1);
      normal = normalize(abs(det) * normal - sign(det) * (dh.x * r1 + dh.y * r2));`}
      roughnessFactor = clamp(roughnessFactor + (pk.g - 0.5) * ${kind === 'paint' ? '0.08' : '0.14'}, 0.02, 1.0);
    }`, 'before');
    sh.fragmentShader = f;
  }, 'carpeel_' + kind);
  carModel.traverse((o) => {
    if (!o.isMesh) return;
    const k = /_\|_(\d\d)_/.exec(o.name)?.[1], src = o.material;
    if (k === '01') { o.material = phys(src, { clearcoat: 1, clearcoatRoughness: 0.02, roughness: 0.4, metalness: 0.05, envMapIntensity: 0.85 }); detail(o.material, 'paint'); }
    else if (k === '05') o.material = phys(src, { color: new THREE.Color(0.03, 0.04, 0.05), roughnessMap: null, metalnessMap: null, map: null, roughness: 0.04, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.5 });
    else if (k === '04') { o.material = phys(src, { roughness: 0.85, metalness: 0, roughnessMap: null, metalnessMap: null, color: new THREE.Color(0.9, 0.9, 0.9) }); detail(o.material, 'rubber'); }
    else if (k === '06' || k === '07') o.material = phys(src, { envMapIntensity: 1.2 });
    else if (k === '02' || k === '03' || k === '08') o.material = phys(src, { clearcoat: k === '08' ? 1 : 0, clearcoatRoughness: 0.08 });
    else if (k === '09') o.userData.headlamp = true;   // (streetlight.js carLights puts the headlights where these are)
    // 09 (headlamp), 10 (tail lamp) and 11 (marker) keep their own materials: drive.js finds the brake lamps by their emissive
  });
}

/** the bully is made from the player's material by cloning it (drive.js makePerson), so anything the player's look needs goes here, first */
/** you and the bully at night (uDark): their own albedo lifted a little and a cool rim where the body turns away from the camera, so a runner on a dark
 *  road reads as a figure and not a black cut-out (the on-foot camera looks down on them from behind, mostly at the unlit side). Steady; by day
 *  and through the pink dusk (uDark 0) nothing changes. Call after the bully's recolour material exists (chain keeps it). */
export const PEOPLE_NIGHT = { lift: 0.14, rim: 1.1, cool: 0.03 };
export function lightPeople(roots) {
  const seen = new Set();
  for (const root of roots) root.traverse((o) => {
    const m = o.isMesh && o.material; if (!m || seen.has(m)) return; seen.add(m);
    chain(m, (sh) => {
      sh.uniforms.uDark = GLOW.uDark;
      let f = rep(sh.fragmentShader, '#include <common>', 'uniform float uDark;');
      sh.fragmentShader = rep(f, '#include <emissivemap_fragment>', `
        { float fr = 1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0); fr *= fr;
          totalEmissiveRadiance += uDark * ((diffuseColor.rgb * (${PEOPLE_NIGHT.lift.toFixed(3)} + ${PEOPLE_NIGHT.rim.toFixed(3)} * fr)) * vec3(0.8, 0.86, 1.0) + ${PEOPLE_NIGHT.cool.toFixed(3)} * fr * vec3(0.6, 0.7, 1.0)); }`);
    }, 'people_night');
  });
}

export function upgradeCharacter(root) {
  root.traverse((o) => { if (o.isMesh && o.material?.isMeshStandardMaterial) { o.material.roughness = 0.82; o.material.envMapIntensity = 0.85; } });
}

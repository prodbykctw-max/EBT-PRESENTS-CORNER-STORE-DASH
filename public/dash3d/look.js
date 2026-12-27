// The eight-step look (Dec 27 2026, owner: the "Claude + Blender" alley reel, instagram.com/reel/Dghw8jDp18B, "make this a skill and apply it
// to the corner store 3-D version"). The reel's order: 1 model, 2 base colour, 3 texture, 4 shading (wet, shiny or dull), 5 lighting (a warm
// lamp against a cool one), 6 fog (now you can see the light), 7 rain (drops, splashes, rings), 8 post. Ours, indoors and still bright.
// The look for everybody since Dec 27 2026 (owner's pick). `?look=first` brings back the look before it, drawn exactly as it was.
// No flashing (CLAUDE.md): the only things that move are dust, and one drip every DRIP.every seconds with a soft ring a hand wide.
import * as THREE from '../drive/vendor/three.module.min.js';
import { W, D, H, FIXTURES, SOLIDS, TALL, PANELS, PROPS, STOCK } from './map.js';
const Q = new URLSearchParams(globalThis.location?.search || ''), LOW = !!globalThis.matchMedia?.('(pointer: coarse)').matches || Q.has('touch');
/** one-line knobs. step: draw only up to this step (`&step=1..8`, for the breakdown pictures) */
export const LOOK = { on: Q.get('look') !== 'first', step: +(Q.get('step') || 8), low: LOW, haze: 0.0062, dust: LOW ? 130 : 260, shaft: 0.06, floor: 1, puddle: 1.02 };
export const DRIP = { every: 3.2, x: PROPS.wet.x + 0.62, z: PROPS.wet.z + 0.1 };
const at = (n) => LOOK.on && LOOK.step >= n, f = (v) => v.toFixed(4), v2 = (a, b) => `vec2(${f(a)},${f(b)})`;
export const has = at;

// ---- step 4: how shiny each kind of packet is, 0..9, carried in the hundreds of the glow number. 12 = foil bag (creased) ----
export const GLOSS = { bottle: 9, jar: 9, can: 8, tray: 6, jug: 2, tub: 5, loaf: 5, sphere: 4, carton: 2, flat: 2, box: 2, bag: 12 };

// ---- steps 4 and 5: how far every spot of floor is from the nearest thing standing on it (r: anything, g: tall things) ----
export function nearMap() {
  const c = 0.125, nx = Math.round(W / c), nz = Math.round(D / c), d = new Uint8Array(nx * nz * 4), gap = (b, x, z) => Math.hypot(Math.max(b.x0 - x, 0, x - b.x1), Math.max(b.z0 - z, 0, z - b.z1));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = (i + 0.5) * c, z = (j + 0.5) * c, wall = Math.min(x, W - x, z, D - z), k = (j * nx + i) * 4; let a = wall, t = 9; for (const b of SOLIDS) a = Math.min(a, gap(b, x, z)); for (const b of TALL) t = Math.min(t, gap(b, x, z)); d[k] = Math.min(1, a) * 255; d[k + 1] = Math.min(1, t / 4) * 255; d[k + 3] = 255; }
  const t = new THREE.DataTexture(d, nx, nz); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
/** the colour of the band along the top of whatever stands here: what the floor mirrors up there */
export function bandMap(header) {
  const c = 0.25, nx = Math.round(W / c), nz = Math.round(D / c), d = new Uint8Array(nx * nz * 4), col = new THREE.Color();
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = (i + 0.5) * c, z = (j + 0.5) * c, k = (j * nx + i) * 4, q = FIXTURES.find((b) => x > b.x0 - 0.5 && x < b.x1 + 0.5 && z > b.z0 - 0.5 && z < b.z1 + 0.5); if (q) col.set(header[q.header || 'orange'][0]); else col.setRGB(0.36, 0.34, 0.3); d[k] = col.r * 255; d[k + 1] = col.g * 255; d[k + 2] = col.b * 255; d[k + 3] = q ? 255 : 0; }
  const t = new THREE.DataTexture(d, nx, nz); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}
/** step 5: the cold light the milk, meat and frozen cases throw into their aisles */
const COLD = FIXTURES.filter((q) => q.style === 'cooler' || q.style === 'freezer');
export function coldAt(x, z) { let s = 0; for (const b of COLD) { const dx = Math.max(b.x0 - x, 0, x - b.x1), dz = Math.max(b.z0 - z, 0, z - b.z1), r = Math.hypot(dx, dz); if (r < 3) s += 0.5 * Math.pow(1 - r / 3, 2); } return Math.min(1, s); }

// ---- the shader pieces store.js puts into its one shader. kind: tile, carpet, ceil, conc, sign, label, peg ----
const NOISE = `float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vn(vec2 p){ vec2 i = floor(p), u = fract(p); u = u * u * (3. - 2. * u); return mix(mix(h1(i), h1(i + vec2(1,0)), u.x), mix(h1(i + vec2(0,1)), h1(i + vec2(1,1)), u.x), u.y); }
float fb(vec2 p){ float a = .5, s = 0.; for (int i = 0; i < ${LOW ? 3 : 4}; i++) { s += a * vn(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p; a *= .5; } return s; }`;
const ROOM = `vec2(${f(W)},${f(D)})`;
export const head = (kind) => (!LOOK.on ? '' : `uniform sampler2D uNear, uBand, uLab; ${NOISE}
${kind === 'tile' && at(4) ? `// wet by the sign: 1 in the puddle, soft at its edge
float puddle(vec2 p){ vec2 q = p - ${v2(PROPS.wet.x + 0.7, PROPS.wet.z + 0.05)}; float r = length(q * vec2(.50, 1.02)) + (fb(p * 2.1) - .47) * .75; return 1. - smoothstep(${f(LOOK.puddle * 0.72 - 0.05)}, ${f(LOOK.puddle * 0.72 + 0.03)}, r); }
/** what the floor mirrors: walk the mirrored line across the plan until it meets a shelf, a wall or the ceiling */
vec3 mirror(vec3 o, vec3 r, float rough, out float lampK){
  float hz = max(length(r.xz), 1e-3), up = r.y / hz, s = 0., hit = 0.; vec2 dir = r.xz / hz, p = o.xz, R = ${ROOM}; lampK = 0.;
  for (int i = 0; i < ${LOW ? 7 : 12}; i++) { p = o.xz + dir * s; float g = texture2D(uNear, p / ${ROOM}).g * 4.; if (g < .05) { hit = 1.; break; } s += max(g, .06); if (s * up > ${f(H)}) break; }
  float y = s * up; if (hit < .5 || y > ${f(H)}) { vec2 c = o.xz + dir * (${f(H)} / max(up, .02)); if (c.x > 0. && c.y > 0. && c.x < ${f(W)} && c.y < ${f(D)}) { lampK = 1.; vec2 e = abs(fract(c / .6) - .5); return vec3(.36, .35, .34) * (1. - .45 * (1. - rough) * smoothstep(.46, .485, max(e.x, e.y))); } return vec3(.30, .285, .25); }
  vec4 b = texture2D(uBand, p / ${ROOM}); float top = smoothstep(2.24 - .5 * rough, 2.26 + .4 * rough, y); vec2 gr = vec2(texture2D(uNear, (p + vec2(.13, 0.)) / R).g - texture2D(uNear, (p - vec2(.13, 0.)) / R).g, texture2D(uNear, (p + vec2(0., .13)) / R).g - texture2D(uNear, (p - vec2(0., .13)) / R).g); vec2 q = vec2(floor((abs(gr.x) > abs(gr.y) ? p.y : p.x) / .3), floor(y / .41)); float k = floor(h1(q + 3.1) * 70.); vec2 cell = vec2(mod(k, 9.), floor(k / 9.)), w = vec2(fract((abs(gr.x) > abs(gr.y) ? p.y : p.x) / .3) * .72 + .02, fract(y / .41) * .96 + .02); vec3 goods = textureLod(uLab, vec2((cell.x + w.x) / 9., 1. - (cell.y + 1. - w.y) / 9.), mix(3.2, 6.5, rough)).rgb; float gap = smoothstep(0., .16, fract(y / .41));
  goods = mix(goods, vec3(.20, .165, .14), rough * .6); return mix(mix(vec3(.02), goods * .8, max(gap, rough * .7)) * mix(.6, 1., y / 2.2), b.rgb * mix(.95, .5, rough), top); }` : ''}
vec3 inAir(vec3 a, vec3 v, float d, vec2 fc){ vec3 s = vec3(0.); const int N = ${LOW ? 3 : 5}; float j = .25 + .5 * fract(52.9829189 * fract(dot(fc, vec2(.06711056, .00583715)))); for (int i = 0; i < N; i++) { vec3 p = a + v * ((float(i) + j) / float(N)); vec3 l = texture2D(uLM, p.xz / ${ROOM}).rgb; s += (l.r + l.g * uFlick) * 2. * vec3(1., .93, .82) * mix(.55, 1.25, p.y / ${f(H)}) + l.b * vec3(.55, .8, 1.) * 1.1; } return s / float(N) * (1. - exp(-d * ${f(LOOK.haze)})); }`);

/** steps 2 and 3, after `alb` is known: colour that varies from piece to piece, then dirt, scuffs and stains with a real size */
export const surface = (kind) => {
  let s = ''; if (!LOOK.on) return s;
  if (kind === 'ceil' && at(2)) s += `{ vec2 q = vW.xz / .6, id = floor(q), c = fract(q) - .5; float h = h1(id); alb *= .93 + .13 * h; ${at(3) ? `float leak = 1. - smoothstep(.2, .5, length(vW.xz - ${v2(DRIP.x, DRIP.z)})); float st = h > .955 ? 1. : 0.; vec2 o = (vec2(h1(id + 7.), h1(id + 9.)) - .5) * .5; float r = length(c - o) + (fb(vW.xz * 7.) - .5) * .25; float ring = smoothstep(.34, .3, r) * (.35 + .65 * smoothstep(.2, .31, r)); alb *= mix(vec3(1.), vec3(.80, .66, .46), max(ring * st, leak * .8)); alb *= .94 + .1 * fb(vW.xz * 1.1);` : ''} }`;
  if (kind === 'conc' && at(1)) s += `{ bool wall = vW.x < .03 || vW.x > ${f(W - 0.03)} || vW.z < .03 || vW.z > ${f(D - 0.03)} || (vW.x > ${f(STOCK.x0 - 0.02)} && vW.x < ${f(STOCK.x1 + 0.02)} && vW.z > ${f(STOCK.z0 - 0.02)} && vW.z < ${f(STOCK.z1 + 0.02)}); vec2 p = vec2(abs(n.x) > .5 ? vW.z : vW.x, vW.y); alb = mix(vec3(dot(alb, vec3(.33))) * vec3(1.03, 1., .94), alb, .35);
    if (wall && abs(n.y) < .5) { vec2 q = p / vec2(.4, .2); q.x += .5 * mod(floor(q.y), 2.); vec2 e = abs(fract(q) - .5) * vec2(.4, .2), m = vec2(.2, .1) - e; float w = max(fwidth(p.x) + fwidth(p.y), .001), j = min(m.x, m.y), line = 1. - smoothstep(.004, .008 + w, j); float lipT = 1. - smoothstep(.0, .012 + w, abs(fract(q.y) * .2 - .19)); line *= clamp(.012 / w, 0., 1.); alb *= 1. - .34 * line; alb *= 1. + .10 * lipT * clamp(.012 / w, 0., 1.); ${at(2) ? 'alb *= .95 + .09 * h1(floor(q));' : ''} }
    ${at(3) ? 'float g = fb(p * vec2(2.2, 1.1)), low = 1. - smoothstep(0., .75, vW.y + (g - .5) * .7); alb *= mix(vec3(1.), vec3(.62, .56, .47), low * .7); float run = fb(vec2(p.x * 9., p.y * .7)); alb *= 1. - .13 * smoothstep(.5, .75, run); alb *= .93 + .12 * fb(p * 14.);' : ''} }`;
  if (kind === 'tile' && at(3)) s += `float near = texture2D(uNear, vW.xz / ${ROOM}).r, wear = fb(vW.xz * .9); { float edge = 1. - smoothstep(.02, .34, near + (fb(vW.xz * 5.) - .5) * .2); alb *= mix(vec3(1.), vec3(.50, .43, .33), edge * .62); float walk = smoothstep(.45, .85, near) * smoothstep(.35, .7, wear); alb = mix(alb, vec3(dot(alb, vec3(.33))) * vec3(.90, .87, .80), walk * .30); float grit = fb(vW.xz * 23.); alb *= .90 + .18 * grit; vec2 k = vW.xz * mat2(.8, .6, -.6, .8) * vec2(1.3, 9.); float scuff = smoothstep(.74, .8, vn(k)) * smoothstep(.55, .75, vn(vW.xz * 1.7 + 4.)); alb *= 1. - .45 * scuff; }`;
  if (kind === 'carpet' && at(3)) s += `{ float g = fb(vW.xz * 1.3); alb *= .82 + .34 * g; float near = texture2D(uNear, vW.xz / ${ROOM}).r; alb *= mix(.6, 1., smoothstep(0., .3, near)); }`;
  if (kind === 'sign' && at(3)) s += '{ float k = 1. - smoothstep(.04, .5, vW.y + (fb(vec2(vW.x + vW.z, vW.y) * 6.) - .5) * .35); if (abs(n.y) < .5) alb *= mix(vec3(1.), vec3(.66, .6, .5), k * .6); alb *= .95 + .08 * fb((vW.xz + vW.y) * 11.); }';
  if (kind === 'peg' && at(3)) s += 'alb *= .86 + .2 * fb(vec2(vW.x + vW.z, vW.y) * 2.3);';
  return s;
};
/** step 5: contact shade where things meet, warm lamps against the cold cases; replaces the plain light sum */
export const light = (kind) => `vec3 lamp = vec3(1.0, .955, .87), cold = vec3(.60, .86, 1.12); float nr = texture2D(uNear, vW.xz / ${ROOM}).r;
  float touch = ${kind === 'tile' || kind === 'carpet' ? 'mix(.36, 1., smoothstep(-.05, .42, nr))' : kind === 'ceil' ? 'mix(.72, 1., smoothstep(0., .8, nr))' : kind === 'conc' ? 'mix(.55, 1., smoothstep(0., .22, vW.y)) * mix(.68, 1., smoothstep(0., .4, ' + f(H) + ' - vW.y))' : 'mix(.62, 1., smoothstep(0., .3, vW.y))'};
  vec3 col = alb * touch * (uAmb * vec3(1.05, .99, .90) + L * hgt * face * lamp + texture2D(uLM, (vW.xz + n.xz * .3) / ${ROOM}).b * cold * mix(1.1, .55, smoothstep(.3, 2.4, vW.y)) * (n.y < -.5 ? .4 : 1.));`;
/** step 4: shiny, creased or dull. Lamps run down every aisle over your head, so bottles and cans catch a tall streak beside the line you look along */
export const shine = (kind) => {
  if (!at(4)) return '';
  if (kind === 'label' || kind === 'sign') return `{ float gl = ${kind === 'label' ? 'gk' : '1.0'}; if (gl > .5) { vec3 V = -v / d; vec2 a = normalize(V.xz + 1e-4), b = vec2(-a.y, a.x), m = n.xz; if (gl > 11.) { m += (vec2(vn(vUv * vec2(170., 46.)), vn(vUv * vec2(90., 120.) + 7.)) - .5) * 1.5; gl = 8.; } float ml = length(m); if (ml > .2) { m /= ml; float k = gl / 9., p = mix(7., 74., k * k); float glossy = step(2.5, gl); float one = glossy * pow(max(dot(m, normalize(a + b * .75)), 0.), p), two = glossy * pow(max(dot(m, normalize(a - b * 1.05)), 0.), p) * .45; col += (one + two) * k * k * mix(k, 1., k) * .62 * (L + .15) * hgt * vec3(1., .97, .91) * (.4 + .6 * smoothstep(0., .25, t.g + .1)); float rim = pow(1. - abs(dot(m, a)), 3.); col += rim * k * .10 * L * lamp; } } }`;
  if (kind === 'tile') return `{ float wet = puddle(vW.xz), c0 = max(dot(-v / d, n), 0.); vec3 N = n; ${at(7) ? `vec2 rd = vW.xz - ${v2(DRIP.x, DRIP.z)}; float rl = length(rd), age = mod(uTime, ${f(DRIP.every)}), wave = 0.; for (int i = 0; i < 2; i++) { float a2 = age - float(i) * .22; if (a2 > 0.) { float R = a2 * .34, q = (rl - R) * 22.; wave += sin(q * 1.6) * exp(-q * q * .35) * exp(-a2 * 1.25) * (1. - .4 * float(i)); } } N.xz += rd / max(rl, .02) * wave * .30 * wet;` : ''} N.xz += (vec2(vn(vW.xz * 3.1), vn(vW.xz * 3.1 + 9.)) - .5) * mix(.030, .010, wet); N = normalize(N);
    float wax = mix(1., .35, smoothstep(.4, .75, wear)) * mix(.75, 1., t.g), fr = mix((.05 + .62 * pow(1. - c0, 2.8)) * wax, .16 + .80 * pow(1. - c0, 1.9), wet) * ${f(LOOK.floor)}; col *= mix(1., .40, wet); float lip = smoothstep(.02, .35, wet) * (1. - smoothstep(.35, .95, wet)); col += lip * .10 * L * lamp;
    if (fr > .02) { vec3 r = reflect(v / d, N); r.y = max(r.y, .02); float lk; vec3 m = mirror(vW, r, 1. - wet, lk); vec2 cp = vW.xz + r.xz / r.y * ${f(H)} + (t.rg - .5) * mix(.45, .03, wet); vec2 pn = texture2D(uPan, cp / ${ROOM}).rg; m *= .35 + .65 * min(L + .2, 1.2); vec2 pk = mix(pn, smoothstep(.50, .62, pn), wet); m += lk * (pk.r + pk.g * uFlick) * mix(1.25, 2.6, wet) * vec3(1., .965, .9); col = col * (1. - fr * .75) + m * fr * mix(.95, 1.25, wet); } }`;
  if (kind === 'conc') return '{ float c0 = abs(dot(v / d, n)); if (abs(n.y) < .5) col += pow(1. - c0, 4.) * .10 * L * lamp; }';
  return '';
};
/** step 6: the light shows in the air. Replaces the fade to black */
export const air = () => (at(6) ? 'col = col * exp(-d * .006) + inAir(cameraPosition, v, d, gl_FragCoord.xy);' : '');

// ---- steps 6 and 7: what hangs and moves in the air ----
export function airThings(U) {
  const g = new THREE.Group(); g.name = 'air'; if (!LOOK.on) return g; const uni = { uLM: U.uLM, uTime: U.uTime, uFlick: U.uFlick }, never = (m) => { m.frustumCulled = false; g.add(m); return m; };
  if (at(6)) {   // a soft cone under every lit panel, always turned to you; gone when you walk through it
    const on = PANELS.filter((p) => p.state !== 'dead'), geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); geo.setIndex([0, 1, 2, 0, 2, 3]); geo.instanceCount = on.length; geo.setAttribute('lamp', new THREE.InstancedBufferAttribute(new Float32Array(on.flatMap((p) => [p.x, p.z, p.state === 'flicker' ? 1 : 0])), 3));
    const m = never(new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, vertexShader: `attribute vec3 lamp; varying vec2 q; varying float k; varying float bad; void main(){ vec2 d = lamp.xy - cameraPosition.xz; float l = max(length(d), .01); vec2 s = vec2(-d.y, d.x) / l; float w = mix(1.25, .36, position.y); vec3 p = vec3(lamp.x + s.x * position.x * w, mix(.25, ${f(H - 0.03)}, position.y), lamp.y + s.y * position.x * w); q = position.xy; bad = lamp.z; k = smoothstep(1.6, 3.6, l) * (1. - smoothstep(13., 24., l)); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`, fragmentShader: `uniform float uFlick; varying vec2 q; varying float k, bad; void main(){ float x = 1. - abs(q.x); float a = x * x * (3. - 2. * x) * q.y * q.y * k * mix(1., uFlick, bad) * ${f(LOOK.shaft)}; gl_FragColor = vec4(vec3(1., .94, .83) * a, 1.); }` }))); m.renderOrder = 8;
  }
  if (at(7)) {
    const pts = (n, vs, fs, name) => { const geo = new THREE.BufferGeometry(), a = new Float32Array(n * 3), h = (i, s) => { const v = Math.sin(i * 127.1 + s * 311.7) * 43758.5453; return v - Math.floor(v); }; for (let i = 0; i < n; i++) { a[i * 3] = h(i, 1); a[i * 3 + 1] = h(i, 2); a[i * 3 + 2] = h(i, 3); } geo.setAttribute('position', new THREE.BufferAttribute(a, 3)); const id = new Float32Array(n); for (let i = 0; i < n; i++) id[i] = i; geo.setAttribute('id', new THREE.BufferAttribute(id, 1)); const m = never(new THREE.Points(geo, new THREE.ShaderMaterial({ uniforms: uni, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexShader: vs, fragmentShader: fs }))); m.name = name; m.renderOrder = 9; };
    // dust: a 9 m box of it that goes where you go, only bright where a lamp reaches it
    pts(LOOK.dust, `uniform sampler2D uLM; uniform float uTime, uFlick; varying float a; void main(){ vec3 B = vec3(9., 2.7, 9.), s = position * B + vec3(sin(uTime * .11 + position.z * 40.) * .35, -uTime * (.012 + .02 * position.x), cos(uTime * .09 + position.x * 40.) * .35), c = vec3(cameraPosition.x - 4.5, 0., cameraPosition.z - 4.5); vec3 p = c + mod(s - c, B) ; p.y = .15 + mod(s.y, 2.7); vec4 e = viewMatrix * vec4(p, 1.); float d = -e.z; vec2 l = texture2D(uLM, p.xz / ${ROOM}).rg; a = (l.r + l.g * uFlick) * smoothstep(.35, 1., d) * (1. - smoothstep(2.8, 4.4, length(p.xz - cameraPosition.xz))) * smoothstep(.15, .4, p.y) * (1. - smoothstep(2.4, 2.8, p.y)) * (.25 + .75 * position.y); gl_Position = projectionMatrix * e; gl_PointSize = clamp(9. / max(d, .3), 1.5, 7.); }`, 'varying float a; void main(){ float r = length(gl_PointCoord - .5) * 2.; gl_FragColor = vec4(vec3(1., .95, .85) * a * .34 * (1. - smoothstep(.2, 1., r)), 1.); }', 'dust');
    // the drip: number 0 falls from the stained ceiling tile, the rest are the splash
    pts(9, `uniform float uTime; attribute float id; varying float a; void main(){ float P = ${f(DRIP.every)}, u = mod(uTime, P), fall = .775; vec3 p = vec3(${f(DRIP.x)}, 0., ${f(DRIP.z)}); a = 0.; if (id < .5) { float k = u - (P - fall); if (k > 0.) { p.y = ${f(H)} - 4.9 * k * k; a = 1.; } } else { float w = position.x * 6.283, V = .9 + position.y * .8; p.xz += vec2(cos(w), sin(w)) * u * (.25 + .3 * position.z); p.y = V * u - 4.9 * u * u; if (p.y > 0.) a = .7; } vec4 e = viewMatrix * vec4(p, 1.); gl_Position = projectionMatrix * e; gl_PointSize = a > 0. ? clamp((id < .5 ? 26. : 12.) / max(-e.z, .4), 1.5, 16.) : 0.; }`, 'varying float a; void main(){ float r = length(gl_PointCoord - .5) * 2.; if (a <= 0. || r > 1.) discard; gl_FragColor = vec4(vec3(.80, .86, .92) * a * .7 * (1. - r * r), 1.); }', 'drip');
  }
  return g;
}

/** step 1: the small real shapes the room was missing. Nothing you can bump into: all within 4 cm of a wall or up at the ceiling */
export function fittings(buf, white, C) {
  if (!at(1)) return; const dark = C('#2c2b2a'), pipe = C('#9c9a92'), vent = C('#c9c7c0'), y = 0.11;
  buf.box(0, 0, 0, W, y, 0.02, white, dark, { faces: 'st' }); buf.box(0, 0, D - 0.02, 14.25, y, D, white, dark, { faces: 'nt' }); buf.box(17.75, 0, D - 0.02, W, y, D, white, dark, { faces: 'nt' }); buf.box(0, 0, 0, 0.02, y, D, white, dark, { faces: 'et' }); buf.box(W - 0.02, 0, 0, W, y, D, white, dark, { faces: 'wt' });
  buf.box(STOCK.x0 - 0.02, 0, STOCK.z0, STOCK.x0, y, 7.38, white, dark, { faces: 'wt' }); buf.box(STOCK.x0 - 0.02, 0, 8.52, STOCK.x0, y, STOCK.z1, white, dark, { faces: 'wt' });
  // conduit along the walls under the ceiling, dropping to a box now and then
  for (const x of [0.03, W - 0.06]) { buf.box(x, 2.78, 0.1, x + 0.03, 2.81, D - 0.1, white, pipe, { faces: 'ewtb' }); for (const z of [1.7, 13.0, 25.0]) { buf.box(x, 1.45, z, x + 0.03, 2.78, z + 0.03, white, pipe, { faces: 'nsew' }); buf.box(x - 0.01, 1.28, z - 0.05, x + 0.05, 1.45, z + 0.08, white, C('#b5b2a8'), { faces: 'nsewtb' }); } }
  // air vents and sprinkler heads, on the ceiling's own 0.6 m grid, clear of the lamps
  const lamp = (x, z) => PANELS.some((p) => Math.abs(p.x - x) < 0.75 && Math.abs(p.z - z) < 0.75);
  for (let i = 0; i < 9; i++) for (let j = 0; j < 8; j++) { const x = (Math.floor((1.6 + i * 3.4) / 0.6) + 0.5) * 0.6, z = (Math.floor((1.9 + j * 3.7) / 0.6) + 0.5) * 0.6; if (x > W - 0.4 || z > D - 0.4 || lamp(x, z)) continue; if ((i + j * 2) % 5 === 0) { buf.box(x - 0.28, H - 0.015, z - 0.28, x + 0.28, H, z + 0.28, white, vent, { faces: 'nsewb', glow: 0.05 }); for (let k = 0; k < 7; k++) buf.box(x - 0.24, H - 0.02, z - 0.23 + k * 0.07, x + 0.24, H - 0.015, z - 0.2 + k * 0.07, white, C('#4c4b49'), { faces: 'b' }); } else if ((i * 3 + j) % 4 === 1) { buf.box(x - 0.04, H - 0.012, z - 0.04, x + 0.04, H, z + 0.04, white, vent, { faces: 'nsewb' }); buf.box(x - 0.012, H - 0.07, z - 0.012, x + 0.012, H, z + 0.012, white, C('#a33a2a'), { faces: 'nsewb' }); } }
}

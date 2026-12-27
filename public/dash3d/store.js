// Builds the store from map.js: shelves, stock, ceiling, floor, signs, all merged into a few chunks, lit by one light map worked out from the
// ceiling panels (which are on, which are dead) with the shelves casting real shadow into it. One small shader draws everything static.
import * as THREE from '../drive/vendor/three.module.min.js';
import * as A from './art.js';
import * as K from './look.js';
import { W, D, H, L1, FIXTURES, REGISTERS, PADS, STOCK, CARTS, PILLARS, PROPS, PANELS, TALL, BOXES, SHELF_Y, DEPTH, DOOR, heroGap, clearLine } from './map.js';
const hash = A.hash, srgb = new THREE.Color(), lin = (h) => { srgb.set(h); return [srgb.r, srgb.g, srgb.b]; };
const cache = new Map(), C = (h) => (Array.isArray(h) ? h : cache.get(h) || (cache.set(h, lin(h)), cache.get(h)));

// ---- light map: r = steady panels, g = the one bad tube, over the floor plan (0.25 m cells) ----
export const LM = { cell: 0.25, scale: 2 };
export function lightMap() {
  const c = LM.cell, nx = Math.round(W / c), nz = Math.round(D / c), d = new Uint8Array(nx * nz * 4), solid = (x, z) => TALL.some((b) => x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1);
  const val = new Float32Array(nx * nz * 2), ok = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const x = (i + 0.5) * c, z = (j + 0.5) * c, k = j * nx + i; if (solid(x, z)) continue; ok[k] = 1; let on = 0, fl = 0;
    for (const p of PANELS) { if (p.state === 'dead') continue; const r2 = (p.x - x) ** 2 + (p.z - z) ** 2; if (r2 > 64) continue; let v = 0; for (const o of [-0.25, 0.25]) if (clearLine(x, z, p.x + o, p.z + o * 0.6)) v += 0.5; if (!v) continue; const h = K.has(5) ? 1.72 : 1.95, e = (K.has(5) ? 0.95 : 0.92) * v * (h * h * h * h) / Math.pow(h * h + r2, 2); if (p.state === 'flicker') fl += e; else on += e; }
    val[k * 2] = on; val[k * 2 + 1] = fl;
  }
  for (let pass = 0; pass < 3; pass++) { const add = []; for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (ok[k]) continue; let a = 0, b = 0, n = 0; for (const [q, w] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const I = i + q, J = j + w; if (I < 0 || J < 0 || I >= nx || J >= nz || !ok[J * nx + I]) continue; a += val[(J * nx + I) * 2]; b += val[(J * nx + I) * 2 + 1]; n++; } if (n) add.push([k, a / n, b / n]); } for (const [k, a, b] of add) { val[k * 2] = a; val[k * 2 + 1] = b; ok[k] = 1; } }
  for (let k = 0; k < nx * nz; k++) { d[k * 4] = Math.min(255, val[k * 2] / LM.scale * 255); d[k * 4 + 1] = Math.min(255, val[k * 2 + 1] / LM.scale * 255); if (K.has(5)) d[k * 4 + 2] = K.coldAt((k % nx + 0.5) * c, (Math.floor(k / nx) + 0.5) * c) * 255; d[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, nx, nz); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  const at = (x, z) => { const k = Math.max(0, Math.min(nz - 1, Math.floor(z / c))) * nx + Math.max(0, Math.min(nx - 1, Math.floor(x / c))); return [val[k * 2], val[k * 2 + 1]]; };
  return { tex: t, at };
}
/** the panels as the shiny floor sees them: soft squares of light on the floor plan */
function panelMap() {
  const s = 24, c = document.createElement('canvas'); c.width = W * s; c.height = D * s; const g = c.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height); g.globalCompositeOperation = 'lighter';
  for (const p of PANELS) { if (p.state === 'dead') continue; if (K.has(4)) { g.fillStyle = p.state === 'flicker' ? 'rgba(0,255,0,.125)' : 'rgba(255,0,0,.125)'; for (let i = 0; i < 8; i++) { const a = (0.22 + i * 0.024) * s; g.fillRect(p.x * s - a, p.z * s - a, a * 2, a * 2); } continue; } const R = 0.75 * s, q = g.createRadialGradient(p.x * s, p.z * s, R * 0.25, p.x * s, p.z * s, R), k = p.state === 'flicker' ? '0,255,0' : '255,0,0'; q.addColorStop(0, `rgba(${k},1)`); q.addColorStop(1, `rgba(${k},0)`); g.fillStyle = q; g.fillRect(p.x * s - R, p.z * s - R, R * 2, R * 2); }
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t;
}

// ---- the shader ----
export const U = { uLM: { value: null }, uPan: { value: null }, uFlick: { value: 1 }, uFog: { value: 30 }, uAmb: { value: 0.2 }, uFlash: { value: 0 }, uFPos: { value: new THREE.Vector3() }, uFDir: { value: new THREE.Vector3(0, 0, -1) }, uDirect: { value: 0 }, uTime: { value: 0 }, ...(K.LOOK.on ? { uNear: { value: null }, uBand: { value: null }, uLab: { value: null } } : {}) };
export const TONE = `vec3 tone(vec3 c){ c *= 1.18; c = (c*(2.51*c+0.03))/(c*(2.43*c+0.59)+0.14); return clamp(c,0.,1.); }`;
export function material(map, { shine = 0, double = false, transparent = false, kind = 'label' } = {}) {
  const on = K.LOOK.on, lit = K.has(5), air = K.has(6);
  return new THREE.ShaderMaterial({
    side: double ? THREE.DoubleSide : THREE.FrontSide, transparent, depthWrite: !transparent,
    uniforms: { map: { value: map }, uShine: { value: shine }, uBoost: { value: 0 }, ...U },
    vertexShader: `attribute vec3 color; attribute float glow; varying vec2 vUv; varying vec3 vC, vW, vN; varying float vG;
void main(){ vUv = uv; vC = color; vG = glow; vec4 w = modelMatrix * vec4(position,1.); vW = w.xyz; vN = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform sampler2D map, uLM, uPan; uniform float uFlick, uFog, uAmb, uFlash, uDirect, uShine, uTime, uBoost; uniform vec3 uFPos, uFDir;
varying vec2 vUv; varying vec3 vC, vW, vN; varying float vG;
${TONE}${on ? '\n' + K.head(kind) : ''}
void main(){${on ? '\n  float gk = floor((vG + .5) / 100.), vg = vG - gk * 100.;' : ''}
  vec4 t = texture2D(map, vUv); ${transparent ? '' : 'if (t.a < .5) discard;'} vec3 alb = t.rgb * vC; alb = mix(vec3(dot(alb, vec3(.3, .59, .11))), alb, .8) * .9; vec3 n = normalize(vN), v = vW - cameraPosition; float d = length(v);
  vec2 lm = texture2D(uLM, (vW.xz + n.xz * .3) / vec2(${W.toFixed(1)}, ${D.toFixed(1)})).rg * ${LM.scale.toFixed(1)}; float L = lm.r + lm.g * uFlick;
  ${K.surface(kind)}float hgt = mix(.5, 1.12, smoothstep(0., 2.1, vW.y)), face = n.y > .5 ? 1.1 : (n.y < -.5 ? .22 : .92);
  ${lit ? K.light(kind) : `vec3 col = alb * (uAmb * vec3(1.,.97,.92) + L * hgt * face * vec3(1., .975, .93));${on ? ' vec3 lamp = vec3(1., .975, .93);' : ''}`}
  if (uFlash > .001) { vec3 f = vW - uFPos; float fd = length(f); f /= fd; float c = smoothstep(.86, .975, dot(f, uFDir)); col += alb * uFlash * c * max(.15, -dot(f, n)) * 1.9 / (1. + fd * fd * .09) * vec3(1.,.97,.88); }
  ${on ? 'float g = vg > 9.5 ? (vg - 10.) * uFlick : vg;' : 'float g = vG > 9.5 ? (vG - 10.) * uFlick : vG;'} col += alb * (g + uBoost);${on ? '\n  ' + K.shine(kind) : ''}
  if (uShine > 0.${on && kind === 'tile' && K.has(4) ? ' && false' : ''}) { vec3 r = reflect(v / d, n); vec2 wob = (t.rg - .5) * .5; vec2 p = vW.xz + (r.xz / max(r.y, .05)) * ${H.toFixed(1)} + wob; vec2 q = texture2D(uPan, p / vec2(${W.toFixed(1)}, ${D.toFixed(1)})).rg; float fr = .05 + .55 * pow(1. - max(dot(-v / d, n), 0.), 3.); col += (q.r + q.g * uFlick) * fr * uShine * (.35 + t.g) * vec3(1.,.98,.95); }
  ${air ? K.air() : 'col *= exp(-pow(d / uFog, 1.95));'}
  if (uDirect > .5) { float gr = fract(sin(dot(gl_FragCoord.xy + floor(uTime * 12.) * 7.13, vec2(12.9898, 78.233))) * 43758.5453) - .5; col = tone(col) ; col = max(vec3(0.), col + gr * .012); }
  gl_FragColor = vec4(col, t.a * ${transparent ? '1.' : '1.'});
  #include <colorspace_fragment>
}` });
}

// ---- merged geometry ----
class Buf {
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.g = []; this.i = []; }
  get count() { return this.p.length / 3; }
  quad(a, b, c, d, n, uv, col = [1, 1, 1], glow = 0) { const k = this.count; for (const q of [a, b, c, d]) this.p.push(q[0], q[1], q[2]); for (let i = 0; i < 4; i++) { this.n.push(n[0], n[1], n[2]); const cc = Array.isArray(col[0]) ? col[i] : col; this.c.push(cc[0], cc[1], cc[2]); this.g.push(glow); } const [u0, v0, u1, v1] = uv; this.u.push(u0, v0, u1, v0, u1, v1, u0, v1); this.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
  /** box; uv: atlas rect for every face, or a scale (metres per repeat) for tiling textures; faces: which to draw */
  box(x0, y0, z0, x1, y1, z1, uv, col = [1, 1, 1], { glow = 0, faces = 'nsewtb', tile = 0 } = {}) {
    const R = (a, b, c, d) => (tile ? [a / tile, b / tile, c / tile, d / tile] : uv);
    if (faces.includes('s')) this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], R(x0, y0, x1, y1), col, glow);
    if (faces.includes('n')) this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [0, 0, -1], R(-x1, y0, -x0, y1), col, glow);
    if (faces.includes('e')) this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], R(-z1, y0, -z0, y1), col, glow);
    if (faces.includes('w')) this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], R(z0, y0, z1, y1), col, glow);
    if (faces.includes('t')) this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], R(x0, -z1, x1, -z0), col, glow);
    if (faces.includes('b')) this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [0, -1, 0], R(x0, z0, x1, z1), col, glow);
  }
  /** a template mesh, turned by ry, scaled, moved; its uv (0..1) goes into atlas cell; tint per vertex from the template times col */
  add(t, x, y, z, ry, s, cell, col, glow) {
    const k = this.count, c = Math.cos(ry), q = Math.sin(ry), n = t.p.length / 3, gloss = K.has(4) ? (glossOf.get(t) || 0) * 100 : 0;
    for (let i = 0; i < n; i++) { const a = t.p[i * 3] * s[0], b = t.p[i * 3 + 1] * s[1], e = t.p[i * 3 + 2] * s[2]; this.p.push(x + a * c + e * q, y + b, z - a * q + e * c); const nx = t.n[i * 3], nz = t.n[i * 3 + 2]; this.n.push(nx * c + nz * q, t.n[i * 3 + 1], -nx * q + nz * c); this.u.push(cell[0] + t.u[i * 2] * cell[2], cell[1] + t.u[i * 2 + 1] * cell[2]); const m = t.c[i]; this.c.push(col[0] * m, col[1] * m, col[2] * m); this.g.push(glow + gloss); }
    for (const i of t.i) this.i.push(k + i);
  }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); const n = new Int8Array(this.n.length); for (let i = 0; i < n.length; i++) n[i] = Math.round(this.n[i] * 127); g.setAttribute('normal', new THREE.BufferAttribute(n, 3, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setAttribute('glow', new THREE.Float32BufferAttribute(this.g, 1)); g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.i, 1) : new THREE.Uint16BufferAttribute(this.i, 1)); g.computeBoundingSphere(); g.computeBoundingBox(); return g; }
}
const glossOf = new Map();   // look.js step 4: how shiny each template is
export { Buf };

// ---- product shapes, each in a 1 x 1 x 1 box standing on y = 0, front at +z. uv: front 0.01..0.75, spine 0.79..0.99 ----
const FR = [0.01, 0.75], SP = [0.79, 0.99];
function tpl() { return { p: [], n: [], u: [], c: [], i: [] }; }
function tq(t, a, b, c, d, n, uv, m = 1) { const k = t.p.length / 3; t.p.push(...a, ...b, ...c, ...d); for (let i = 0; i < 4; i++) { t.n.push(...n); t.c.push(Array.isArray(m) ? m[i] : m); } const [u0, v0, u1, v1] = uv; t.u.push(u0, v0, u1, v0, u1, v1, u0, v1); t.i.push(k, k + 1, k + 2, k, k + 2, k + 3); }
function tbox(t, x0, y0, z0, x1, y1, z1, front = [FR[0], 0.01, FR[1], 0.99], side = [SP[0], 0.01, SP[1], 0.99], top = [SP[0], 0.3, SP[1], 0.5]) { const low = [0.62, 0.62, 1, 1]; tq(t, [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], [0, 0, 1], front, low); tq(t, [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [1, 0, 0], side, [0.6, 0.35, 0.55, 0.9]); tq(t, [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [-1, 0, 0], side, [0.35, 0.6, 0.9, 0.55]); tq(t, [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], [0, 1, 0], top, [1, 1, 0.5, 0.5]); return t; }
/** a turned shape: rings [radius, height, v, mult]; the label wraps the front half and mirrors round the back */
function lathe(rings, seg = 9, cap = 0.5) { const t = tpl(); rings.forEach(([r, y, v, m = 1]) => { for (let i = 0; i <= seg; i++) { const a = -Math.PI + i / seg * Math.PI * 2, x = Math.sin(a), z = Math.cos(a), f = Math.abs(a) < Math.PI / 2 ? 0.5 + x * 0.5 : (x > 0 ? 1 : 0); t.p.push(x * r, y, z * r); t.n.push(x, 0, z); t.u.push(FR[0] + (FR[1] - FR[0]) * f, v); t.c.push(m * (0.55 + 0.45 * Math.max(0, z * 0.6 + 0.4))); } }); const w = seg + 1; for (let j = 0; j < rings.length - 1; j++) for (let i = 0; i < seg; i++) { const a = j * w + i; t.i.push(a, a + 1, a + w + 1, a, a + w + 1, a + w); } const k = t.p.length / 3, [r, y] = rings.at(-1); t.p.push(0, y, 0); t.n.push(0, 1, 0); t.u.push(0.88, 0.1); t.c.push(cap); for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; t.p.push(Math.sin(a) * r, y, Math.cos(a) * r); t.n.push(0, 1, 0); t.u.push(0.88, 0.1); t.c.push(cap); } for (let i = 0; i < seg; i++) t.i.push(k, k + 1 + i, k + 2 + i); return t; }
function bag() { const t = tpl(), nx = 4, ny = 6; for (const s of [1, -1]) { const k = t.p.length / 3; for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const u = i / nx, v = j / ny, b = Math.pow(Math.max(0, 1 - (2 * u - 1) ** 2), 0.5) * Math.pow(Math.max(0, Math.sin(Math.PI * Math.min(1, Math.max(0, (v - 0.07) / 0.86)))), 0.45); t.p.push((u - 0.5) * s * (1 - 0.05 * Math.sin(Math.PI * v)), v, s * (0.03 + 0.47 * b)); const nxv = (u - 0.5) * s * 1.1; t.n.push(nxv, 0.1, s * 0.85); t.u.push(FR[0] + (FR[1] - FR[0]) * u, 0.01 + 0.98 * v); t.c.push((0.68 + 0.32 * b) * (0.72 + 0.28 * v) * (1 + 0.18 * Math.sin(u * 9 + v * 13))); } for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = k + j * (nx + 1) + i; t.i.push(a, a + 1, a + nx + 2, a, a + nx + 2, a + nx + 1); } } return t; }
function sphere(a = 8, b = 5) { const t = tpl(); for (let j = 0; j <= b; j++) for (let i = 0; i <= a; i++) { const v = j / b, th = v * Math.PI, ph = i / a * Math.PI * 2, y = -Math.cos(th), r = Math.sin(th); t.p.push(Math.sin(ph) * r * 0.5, y * 0.5 + 0.5, Math.cos(ph) * r * 0.5); t.n.push(Math.sin(ph) * r, y, Math.cos(ph) * r); t.u.push(i / a, v); t.c.push(0.4 + 0.6 * v); } for (let j = 0; j < b; j++) for (let i = 0; i < a; i++) { const k = j * (a + 1) + i; t.i.push(k, k + 1, k + a + 2, k, k + a + 2, k + a + 1); } return t; }
const T = {
  box: tbox(tpl(), -0.5, 0, -0.5, 0.5, 1, 0.5),
  carton: (() => { const t = tbox(tpl(), -0.5, 0, -0.5, 0.5, 0.8, 0.5, [FR[0], 0.01, FR[1], 0.84]); const f = [FR[0], 0.84, FR[1], 0.99]; tq(t, [-0.5, 0.8, 0.5], [0.5, 0.8, 0.5], [0.5, 0.95, 0], [-0.5, 0.95, 0], [0, 0.5, 0.85], f); tq(t, [0.5, 0.8, -0.5], [-0.5, 0.8, -0.5], [-0.5, 0.95, 0], [0.5, 0.95, 0], [0, 0.5, -0.85], f, 0.5); tq(t, [-0.5, 0.94, 0.02], [0.5, 0.94, 0.02], [0.5, 1, 0.02], [-0.5, 1, 0.02], [0, 0, 1], f); tq(t, [0.5, 0.94, 0], [-0.5, 0.94, 0], [-0.5, 1, 0], [0.5, 1, 0], [0, 0, -1], f); return t; })(),
  can: lathe([[0.46, 0, 0.0, 0.6], [0.5, 0.03, 0.02, 0.75], [0.5, 0.95, 0.98], [0.44, 1, 0.99, 0.9]], 9, 0.75),
  jar: lathe([[0.48, 0, 0.0, 0.6], [0.5, 0.04, 0.02, 0.75], [0.5, 0.72, 0.95], [0.38, 0.84, 0.99, 0.8], [0.42, 0.85, 0.99, 0.5], [0.42, 1, 0.99, 0.6]], 9, 0.5),
  bottle: lathe([[0.46, 0, 0.0, 0.6], [0.5, 0.04, 0.02, 0.8], [0.5, 0.6, 0.97], [0.36, 0.76, 0.99, 0.75], [0.17, 0.9, 0.99, 0.75], [0.19, 0.905, 0.99, 0.4], [0.19, 1, 0.99, 0.5]], 9, 0.45),
  tub: lathe([[0.41, 0, 0.0, 0.65], [0.47, 0.88, 0.98], [0.5, 0.89, 0.99, 0.8], [0.5, 1, 0.99, 0.9]], 10, 0.8),
  jug: (() => { const t = tbox(tpl(), -0.5, 0, -0.5, 0.5, 0.74, 0.5); tq(t, [-0.5, 0.74, 0.5], [0.5, 0.74, 0.5], [0.22, 0.9, 0.2], [-0.32, 0.9, 0.2], [0, 0.6, 0.8], [SP[0], 0.5, SP[1], 0.6], 0.9); tq(t, [0.5, 0.74, 0.5], [0.5, 0.74, -0.5], [0.22, 0.9, -0.2], [0.22, 0.9, 0.2], [0.8, 0.6, 0], [SP[0], 0.5, SP[1], 0.6], 0.6); tq(t, [-0.5, 0.74, -0.5], [-0.5, 0.74, 0.5], [-0.32, 0.9, 0.2], [-0.32, 0.9, -0.2], [-0.8, 0.6, 0], [SP[0], 0.5, SP[1], 0.6], 0.6); tbox(t, -0.2, 0.88, -0.16, 0.12, 1, 0.16, [0.86, 0.87, 0.9, 0.95], [0.86, 0.87, 0.9, 0.95], [0.86, 0.87, 0.9, 0.95]); return t; })(),
  flat: tbox(tpl(), -0.5, 0, -0.5, 0.5, 1, 0.5, [FR[0], 0.6, FR[1], 0.99], undefined, [FR[0], 0.01, FR[1], 0.99]),
  loaf: (() => { const t = lathe([[0.26, 0, 0.02, 0.6], [0.44, 0.05, 0.05, 0.8], [0.5, 0.16, 0.1], [0.5, 0.84, 0.9], [0.42, 0.95, 0.95, 0.8], [0.12, 1, 0.98, 0.7]], 10, 0.8); const p = [], n = []; for (let i = 0; i < t.p.length; i += 3) { const [a, b, c] = [t.p[i], t.p[i + 1], t.p[i + 2]]; p.push(b - 0.5, a + 0.5, c); n.push(0, t.n[i], t.n[i + 2]); } t.p = p; t.n = n; for (let k = 0; k < t.u.length / 2; k++) { const y = p[k * 3 + 1], x = p[k * 3]; t.u[k * 2] = FR[0] + (FR[1] - FR[0]) * (x + 0.5); t.u[k * 2 + 1] = 0.3 + 0.69 * y; } for (let i = 0; i < t.i.length; i += 3) [t.i[i], t.i[i + 1]] = [t.i[i + 1], t.i[i]]; tq(t, [-0.4, 0, 0.4], [0.4, 0, 0.4], [0.4, 0.5, 0.5], [-0.4, 0.5, 0.5], [0, 0, 1], [0.08, 0.3, 0.68, 0.64]); return t; })(),
  tray: tbox(tpl(), -0.5, 0, -0.5, 0.5, 1, 0.5, [FR[0], 0.5, FR[1], 0.62], undefined, [FR[0], 0.01, FR[1], 0.99]),
  bag: bag(), sphere: sphere(),
};
export const SHAPES = T; for (const k in T) glossOf.set(T[k], K.GLOSS[k] || 0);
const HEADER = { blue: ['#173f8c', '#0e2656'], maroon: ['#7a1531', '#4a0b1d'], orange: ['#d25512', '#8a3506'], yellow: ['#e3b20a', '#94700a'], green: ['#2f7a2c', '#174516'] };
const FRUIT = { fruit: [['#c21f22', 0.085], ['#6fae2a', 0.085], ['#ee8313', 0.09], ['#f0cf2a', 0.078], ['#7a1230', 0.08], ['#e9b13a', 0.1]], veg: [['#d42c1c', 0.085], ['#5b9a35', 0.16], ['#b08048', 0.095], ['#d8b06a', 0.095], ['#2c7a2a', 0.1], ['#e8b81c', 0.09]] };

export class Store {
  constructor(scene, progress = () => {}) { this.scene = scene; this.group = new THREE.Group(); scene.add(this.group); this.progress = progress; }
  /** builds in steps so the page can breathe; await between them */
  async build(yieldNow) {
    const lm = lightMap(); this.light = lm.at; U.uLM.value = lm.tex; U.uPan.value = panelMap(); this.progress(0.15); await yieldNow();
    this.labels = A.labelAtlas(); this.progress(0.4); await yieldNow(); this.signs = A.signAtlas(); if (K.LOOK.on) { U.uNear.value = K.nearMap(); U.uBand.value = K.bandMap(HEADER); U.uLab.value = this.labels; } this.progress(0.5); await yieldNow();
    this.mat = { label: material(this.labels), sign: material(this.signs, { kind: 'sign' }), peg: material(A.pegboard(), { kind: 'peg' }), conc: material(A.concrete(), { kind: 'conc' }), ceil: material(A.ceiling(!K.has(2)), { kind: 'ceil' }), tile: material(A.floorTile(), { shine: 0.55, kind: 'tile' }), carpet: material(A.carpet(), { shine: 0.05, kind: 'carpet' }) }; this.progress(0.6); await yieldNow();
    this.room(); await yieldNow(); let k = 0; for (const f of FIXTURES) { this.fixture(f); this.progress(0.6 + 0.35 * ++k / FIXTURES.length); await yieldNow(); }
    this.registers(); this.props(); this.progress(1);
  }
  mesh(buf, mat) { if (!buf.count) return null; const m = new THREE.Mesh(buf.geometry(), mat); m.matrixAutoUpdate = false; this.group.add(m); return m; }
  room() {
    const tile = new Buf(), carp = new Buf(), ceil = new Buf(), conc = new Buf(), sg = new Buf(), S = 3.84;
    const fl = (b, x0, z0, x1, z1, t) => { for (let x = x0; x < x1; x += 4) for (let z = z0; z < z1; z += 4) { const X = Math.min(x1, x + 4), Z = Math.min(z1, z + 4); b.quad([x, 0, Z], [X, 0, Z], [X, 0, z], [x, 0, z], [0, 1, 0], [x / t, -Z / t, X / t, -z / t]); } };
    fl(tile, 0, 0, 17.2, 24.3, S); fl(tile, 17.2, 0, W, 13, S); fl(carp, 17.2, 13, W, 24.3, 2.4); fl(carp, 0, 24.3, W, D, 2.4);
    for (let x = 0; x < W; x += 4) for (let z = 0; z < D; z += 4) { const X = Math.min(W, x + 4), Z = Math.min(D, z + 4); ceil.quad([x, H, z], [X, H, z], [X, H, Z], [x, H, Z], [0, -1, 0], [x / 1.2, z / 1.2, X / 1.2, Z / 1.2], [2.5, 2.42, 2.38]); }
    // the panels: a lit one is a glowing lens; a dead one is a dark lens in a pale frame that still catches a little light, as in the reel
    const lens = A.SIGNS.light, white = A.SIGNS.white, R = ([u, v, w, h]) => [u, v, u + w, v + h];
    for (const p of PANELS) { const a = 0.6, b = 0.6, y = H - 0.012, dead = p.state === 'dead'; sg.box(p.x - a / 2, y - 0.004, p.z - b / 2, p.x + a / 2, H, p.z + b / 2, R(lens), dead ? C('#1b1a20') : [1, 0.985, 0.97], { glow: dead ? 0.02 : p.state === 'flicker' ? 12.6 : 2.6, faces: 'b' }); for (const [x0, z0, x1, z1] of [[-a / 2 - 0.03, -b / 2 - 0.03, a / 2 + 0.03, -b / 2], [-a / 2 - 0.03, b / 2, a / 2 + 0.03, b / 2 + 0.03], [-a / 2 - 0.03, -b / 2, -a / 2, b / 2], [a / 2, -b / 2, a / 2 + 0.03, b / 2]]) sg.box(p.x + x0, y - 0.02, p.z + z0, p.x + x1, H, p.z + z1, R(white), C('#b9b7bd'), { glow: 0.16, faces: 'bnsew' }); }
    // walls (seen from inside), skirting, pillars, the stock room
    const w = C('#b9b6ac'), WL = (a, b, n, len) => { const N = Math.ceil(len / 3); for (let i = 0; i < N; i++) { const p = (k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k], [x0, z0] = p(i / N), [x1, z1] = p((i + 1) / N); conc.quad([x0, 0, z0], [x1, 0, z1], [x1, H, z1], [x0, H, z0], n, [i * 1.2, 0, (i + 1) * 1.2, 1.2], w); } };
    WL([0, 0], [W, 0], [0, 0, 1], W); WL([W, D], [0, D], [0, 0, -1], W); WL([0, D], [0, 0], [1, 0, 0], D); WL([W, 0], [W, D], [-1, 0, 0], D);
    for (const p of PILLARS) conc.box(p.x0, 0, p.z0, p.x1, H, p.z1, null, C('#a9a79d'), { tile: 2.5, faces: 'nsew' });
    conc.box(STOCK.x0, 0, STOCK.z0, STOCK.x1, H, STOCK.z1, null, C('#a5a296'), { tile: 2.5, faces: 'nsew' });
    const put = (id, x, y, z, w2, h2, dir, col = [1, 1, 1], glow = 0.03) => { const r = R(A.SIGNS[id]), o = 0.012; if (dir === 's') sg.quad([x - w2 / 2, y, z + o], [x + w2 / 2, y, z + o], [x + w2 / 2, y + h2, z + o], [x - w2 / 2, y + h2, z + o], [0, 0, 1], r, col, glow); if (dir === 'n') sg.quad([x + w2 / 2, y, z - o], [x - w2 / 2, y, z - o], [x - w2 / 2, y + h2, z - o], [x + w2 / 2, y + h2, z - o], [0, 0, -1], r, col, glow); if (dir === 'w') sg.quad([x - o, y, z - w2 / 2], [x - o, y, z + w2 / 2], [x - o, y + h2, z + w2 / 2], [x - o, y + h2, z - w2 / 2], [-1, 0, 0], r, col, glow); if (dir === 'e') sg.quad([x + o, y, z + w2 / 2], [x + o, y, z - w2 / 2], [x + o, y + h2, z - w2 / 2], [x + o, y + h2, z + w2 / 2], [1, 0, 0], r, col, glow); };
    this.put = put;
    sg.box(STOCK.x0 - 0.03, 0, 7.4, STOCK.x0, 2.1, 8.5, R(white), C('#4a4d55'), { faces: 'wnst' }); put('drugs', STOCK.x0 - 0.03, 1.45, 7.95, 0.7, 0.3, 'w');
    put('door', DOOR.x, 0, D - 0.02, 3.4, 2.4, 'n', [1, 1, 1], 0.55); put('open', DOOR.x, 2.45, D - 0.02, 2.0, 0.42, 'n', [1, 1, 1], 0.9); put('noloiter', 12.8, 1.5, D - 0.01, 0.9, 0.45, 'n'); put('camera', 19.6, 1.5, D - 0.01, 0.9, 0.45, 'n'); put('ebt', 13.6, 2.1, D - 0.01, 1.0, 0.5, 'n');
    for (let i = 0; i < 9; i++) { put('poster' + (i * 5 % 12), 0.01, 0.95, 2.6 + i * 2.7, 0.8, 1.6, 'e'); put('poster' + ((i * 7 + 3) % 12), W - 0.01, 0.95, 2.6 + i * 2.7, 0.8, 1.6, 'w'); }
    put('norefund', STOCK.x0, 1.7, 5.2, 0.8, 0.4, 'w'); put('weid', STOCK.x0, 1.6, 10.8, 0.8, 0.4, 'w'); put('poster3', 25.6, 0.9, STOCK.z1, 0.8, 1.6, 's'); put('poster6', 27.8, 0.9, STOCK.z1, 0.8, 1.6, 's'); put('poster8', 26.6, 0.9, STOCK.z0, 0.8, 1.6, 'n');
    // hanging boards at the mouth of every aisle, over the main walkway, both ways
    const hang = (id, x, z, dir, w2 = 1.35, h2 = 0.34, y = 2.42) => { const r = R(A.SIGNS[id]); if (dir === 'z') { sg.quad([x - w2 / 2, y, z + 0.015], [x + w2 / 2, y, z + 0.015], [x + w2 / 2, y + h2, z + 0.015], [x - w2 / 2, y + h2, z + 0.015], [0, 0, 1], r, [1, 1, 1], 0.12); sg.quad([x + w2 / 2, y, z - 0.015], [x - w2 / 2, y, z - 0.015], [x - w2 / 2, y + h2, z - 0.015], [x + w2 / 2, y + h2, z - 0.015], [0, 0, -1], r, [1, 1, 1], 0.12); } else { sg.quad([x + 0.015, y, z + w2 / 2], [x + 0.015, y, z - w2 / 2], [x + 0.015, y + h2, z - w2 / 2], [x + 0.015, y + h2, z + w2 / 2], [1, 0, 0], r, [1, 1, 1], 0.12); sg.quad([x - 0.015, y, z - w2 / 2], [x - 0.015, y, z + w2 / 2], [x - 0.015, y + h2, z + w2 / 2], [x - 0.015, y + h2, z - w2 / 2], [-1, 0, 0], r, [1, 1, 1], 0.12); } for (const s of [-0.42, 0.42]) { const X = dir === 'z' ? x + s * w2 : x, Z = dir === 'z' ? z : z + s * w2; sg.box(X - 0.006, y + h2, Z - 0.006, X + 0.006, H, Z + 0.006, R(white), C('#55545a'), { faces: 'nsew' }); } };
    for (const [n, z] of [['DAIRY', 2.3], ['BREAD', 6.2], ['JUICE', 10.0], ['SNACKS', 13.8], ['PRODUCE', 17.6], ['PRODUCE', 21.4]]) hang('sec:' + n, L1 - 0.4, z, 'x');
    for (const [n, z] of [['RICE & BEANS', 2.3], ['MEAT', 17.6], ['HOUSEHOLD', 21.4]]) hang('sec:' + n, 17.6, z, 'x');
    hang('sec:CHECKOUT', 16.0, 13.2, 'z', 1.5, 0.38); hang('nohope', 9.3, 10.0, 'x', 0.9, 0.42, 2.35); hang('sec:EXIT', 16, 24.6, 'z', 1.0, 0.3, 2.5); hang('sec:BEVERAGES', 8.6, 25.4, 'z'); hang('sec:FROZEN FOODS', 23.1, 25.4, 'z');
    K.fittings(sg, R(white), C); if (K.LOOK.on) this.scene.add(K.airThings(U));
    this.mesh(tile, this.mat.tile); this.mesh(carp, this.mat.carpet); this.mesh(ceil, this.mat.ceil); this.mesh(conc, this.mat.conc); this.roomSigns = this.mesh(sg, this.mat.sign);
  }
  /** one shelving run. Local frame: s along the shelf, d out from the back panel into the aisle; to(s, y, d) places it */
  run(f, x0, x1, backAt, dir, id) {
    // dir: 's' faces +z, 'n' faces -z, 'e' faces +x, 'w' faces -x. back: where the pegboard is
    const len = x1 - x0, ry = { s: 0, n: Math.PI, e: Math.PI / 2, w: -Math.PI / 2 }[dir], out = dir === 's' || dir === 'e' ? 1 : -1, alongX = dir === 's' || dir === 'n';
    const fz = f.style === 'freezer', cool = f.style === 'cooler' || fz, prod = f.style === 'produce', bay = 1.24, n = Math.max(1, Math.round(len / bay)), step = len / n, R = ([u, v, w, h]) => [u, v, u + w, v + h], white = R(A.SIGNS.white);
    const st = new Buf(), peg = new Buf(), sg = st, steel = C(cool ? '#c6ccd2' : '#17171a'), deck = C(cool ? '#dfe5ea' : '#c3bfb2'), lit = cool ? 0.24 : 0;
    const BX = (b, s0, y0, d0, s1, y1, d1, uv, col, o = {}) => { const a = Math.min(backAt + out * d0, backAt + out * d1), c = Math.max(backAt + out * d0, backAt + out * d1); const F = o.f || 'fltb'; let faces = ''; for (const q of F) faces += q === 'f' ? dir : q === 'l' ? (alongX ? 'ew' : 'ns') : q; if (alongX) b.box(x0 + s0, y0, a, x0 + s1, y1, c, uv, col, { ...o, faces }); else b.box(a, y0, x0 + s0, c, y1, x0 + s1, uv, col, { ...o, faces }); };
    const top = 2.18, chunks = [];
    const at = (s, d) => (alongX ? [x0 + s, backAt + out * d] : [backAt + out * d, x0 + s]);
    const PZ = 0.03; BX(peg, 0, 0, 0, len, top, PZ, null, C(cool ? '#e9eef2' : '#c9c3b2'), { tile: 0.42, f: 'f', glow: lit * 0.6 });
    // header: a leaning band in the section's colour, posters and paper signs on it
    const [h0, h1] = HEADER[f.header || 'orange'], hy = 2.28, hh = H - 0.12, hd = DEPTH + 0.06;
    BX(sg, 0, 2.18, 0, len, 2.28, hd + 0.02, white, steel, { f: 'flb' }); BX(sg, 0, 2.262, hd + 0.015, len, 2.285, hd + 0.03, white, C('#d8d6cf'), { f: 'ftb' });
    for (let i = 0; i < n; i++) BX(sg, i * step, hy, 0.02, (i + 1) * step, hh, hd - 0.03, white, i % 2 ? C(h0) : C(h0).map((v, k) => v * 0.93), { f: 'f' }); BX(sg, 0, hy, 0.02, len, hh, hd - 0.03, white, C(h1), { f: 'lt' });
    const plate = (sid, s, y, w2, h2, d, glow = 0.02, col = [1, 1, 1]) => BX(sg, s - w2 / 2, y, d - 0.006, s + w2 / 2, y + h2, d, R(A.SIGNS[sid]), col, { f: 'f', glow });
    for (let i = 0; i < n; i++) { const h = hash(id, i, 5), s = (i + 0.5) * step; if (i % 5 === 2 && len > 5) plate('sec:' + f.name, s, hy + 0.05, 1.18, 0.46, hd - 0.02, 0.06); else if (h < 0.62) { plate('poster' + Math.floor(hash(id, i, 6) * 12), s - 0.27, hy + 0.02, 0.27, 0.54, hd - 0.02); if (h < 0.4) plate('poster' + Math.floor(hash(id, i, 7) * 12), s + 0.2, hy + 0.02, 0.27, 0.54, hd - 0.02); } else plate(['two', 'norefund', 'hot', 'ebt', 'camera', 'weid'][Math.floor(hash(id, i, 8) * 6)], s, hy + 0.12, 0.66, 0.33, hd - 0.02); }
    // uprights, decks, shelf edges with price tags, the front rail
    const tiers = prod ? [0.42, 0.82, 1.24] : SHELF_Y, deep = (k) => (prod ? [0.62, 0.52, 0.42][k] : k === 0 ? DEPTH + 0.08 : DEPTH);
    BX(st, 0, 0, 0, len, (prod ? 0.34 : 0.1), prod ? 0.6 : DEPTH + 0.06, white, prod ? C('#2a3324') : steel, { f: 'flt' });
    for (let i = 0; i <= n; i++) BX(st, Math.max(0, i * step - 0.025), 0, PZ, Math.min(len, i * step + 0.025), top, PZ + 0.05, white, steel, { f: 'fl' });
    for (const e of [0, len]) BX(st, e ? len - 0.03 : 0, 0, 0, e ? len : 0.03, top, DEPTH + 0.04, white, C(cool ? '#b8bfc6' : '#8f8d83'), { f: 'fl' });
    tiers.forEach((y, k) => { const dp = deep(k); BX(st, 0, y - 0.02, PZ, len, y, dp, white, deck, { f: 't', glow: lit * 0.5 }); BX(st, 0, y - 0.055, PZ, len, y - 0.02, dp, white, C('#0d0d0f'), { f: 'b' }); BX(st, 0, y - 0.06, dp - 0.005, len, y + 0.004, dp + 0.012, white, steel, { f: 'ftb' }); if (!prod) BX(st, 0, y + 0.045, dp + 0.002, len, y + 0.054, dp + 0.01, white, C('#9b9ca0'), { f: 'ft' });
      for (let i = 0; i < n * 3; i++) { if (hash(id, i, 40 + k) < 0.35) continue; const s = (i + 0.2 + hash(id, i, 50 + k) * 0.6) * step / 3, yel = hash(id, i, 60 + k) < 0.12; BX(sg, s - 0.03, y - 0.05, dp + 0.012, s + 0.03, y - 0.008, dp + 0.0165, R(A.SIGNS.price), yel ? C('#ffe21e') : [1, 1, 1], { f: 'f' }); } });
    if (prod) { BX(st, 0, 1.78, PZ, len, 1.8, 0.34, white, deck, { f: 't' }); BX(st, 0, 1.745, PZ, len, 1.78, 0.34, white, C('#0d0d0f'), { f: 'b' }); BX(st, 0, 1.74, 0.335, len, 1.804, 0.352, white, steel, { f: 'ftb' }); }
    // stock
    const list = A.ALL.map((p, i) => [p, i]).filter(([p]) => p.sec === f.stock), rep = [];
    const back = [], chunk = (s, deepRow = 0) => { const q = Math.min(Math.floor(s / 3.2), Math.max(0, Math.ceil(len / 3.2) - 1)), l = deepRow ? back : chunks; return l[q] || (l[q] = new Buf()); };
    if (prod) { this.fruit(f, tiers, deep, len, at, ry, id, chunk); list.push(...A.ALL.map((p, i) => [p, i]).filter(([p]) => ['UNCLE RAY', 'RED RIVER', 'MAMA LOU', 'RAGU ST', 'SOUTHERN', 'PAPA G', 'GRAPE DRANK', 'APPLE JAX', 'SWEET T', 'CRANBERRY'].includes(p.name))); }
    { const all = prod ? [...tiers, 1.8] : tiers; all.forEach((y, k) => { if (prod && k < 3) return;
      const room = (!prod && k < 4 ? tiers[k + 1] : 2.18) - y - 0.075; let s = 0.05, g = 0;
      while (s < len - 0.08) {
        const h = hash(id, k * 1000 + g, 1), zone = Math.floor((s / len) * 3 + k * 0.7), [p, pi] = list[(zone * 3 + Math.floor(h * 7) + k) % list.length], fade = 0.62 + hash(id, k * 1000 + g, 21) * 0.5, warm = (hash(id, k * 1000 + g, 22) - 0.5) * 0.24, spine = p.shape === 'box' && p.size[2] < 0.07 && hash(id, k * 1000 + g, 2) < 0.38, sc = Math.min(1, room / p.size[1]), w = (spine ? p.size[2] : p.size[0]) * sc, dpt = (spine ? p.size[0] : p.size[2]) * sc, many = spine ? 4 + Math.floor(hash(id, k * 1000 + g, 3) * 8) : 1 + Math.floor(Math.pow(hash(id, k * 1000 + g, 3), 1.5) * 4), cell = A.cellOf(pi); g++;
        for (let m = 0; m < many && s + w < len - 0.05; m++) {
          const near = heroGap(f, k, dir, s + w / 2); if (!near && hash(id, k * 7000 + g * 13 + m, 4) > 0.05) {
            const dp = prod ? 0.34 : deep(k), row = Math.min(3, Math.floor((dp - 0.06) / (dpt + 0.012))); for (let q = 0; q < row; q++) { if (q > 1 && !spine) break; const d = dp - 0.035 - dpt / 2 - q * (dpt + 0.012) - (hash(id, g * 31 + m, 5 + q) * 0.018), [X, Z] = at(s + w / 2, d), tw = (hash(id, g * 17 + m, 6 + q) - 0.5) * 0.14 * (spine ? 0.3 : 1), sh = q ? 0.42 : 0.94 + hash(id, g, m) * 0.12, up = k === 4 ? 1 : 0.92, hh2 = p.size[1] * sc, tall = hh2 < 0.17 && p.shape !== 'loaf' ? Math.max(1, Math.min(4, Math.floor(room * 0.96 / hh2)) - (hash(id, k * 1000 + g, 12 + m) < 0.45 ? 1 : 0)) : 1; for (let z = 0; z < tall; z++) chunk(s, q).add(T[p.shape], X, y + z * hh2, Z, ry + (spine ? -Math.PI / 2 : 0) + tw + (z ? (hash(id, g * 7 + z, m) - 0.5) * 0.1 : 0), [p.size[0] * sc, hh2, p.size[2] * sc], cell, [sh * up * fade * (1 + warm), sh * up * fade, sh * up * fade * (1 - warm)], lit * (q ? 0.3 : 0.75)); }
          } s += w + (spine ? 0.003 : 0.012);
        } s += hash(id, k * 1000 + g, 9) < 0.14 ? 0.12 + hash(id, g, 10) * 0.3 : 0.015;
      }
    }); }
    // freezer doors: frames and handles, a faint sheen of glass
    if (fz) { const dd = DEPTH + 0.1; for (let i = 0; i < n; i++) { const a = i * step, b = a + step; for (const [s0, y0, s1, y1] of [[a, 0.1, a + 0.05, 2.15], [b - 0.05, 0.1, b, 2.15], [a, 0.1, b, 0.17], [a, 2.08, b, 2.15]]) BX(st, s0, y0, dd - 0.03, s1, y1, dd, white, C('#202329'), { f: 'fltb' }); BX(st, b - 0.1, 0.85, dd, b - 0.075, 1.45, dd + 0.03, white, C('#c9ccd2'), { f: 'flt' }); } }
    // what each piece needs to know to be skipped when nobody can see it (visible() in cull): which way it faces and a few points in front of it
    const face = (a, b) => ({ dir, pts: [0.02, 0.25, 0.5, 0.75, 0.98].flatMap((k) => [at(a + (b - a) * k, DEPTH + 0.14), at(a + (b - a) * k, DEPTH + 0.5), at(a + (b - a) * k, DEPTH + 1.1)]) });
    this.mesh(st, this.mat.sign); this.mesh(peg, this.mat.peg);
    for (const [l, far] of [[chunks, 0], [back, 1]]) l.forEach((c, q) => { if (!c) return; const m = this.mesh(c, this.mat.label); if (m) m.userData.face = { ...face(q * 3.2, Math.min(len, (q + 1) * 3.2 + 0.6)), back: backAt, far }; });
  }
  fruit(f, tiers, deep, len, at, ry, id, chunk) {
    const cell = A.cellOf(A.SKIN), white = A.cellOf(A.WHITE); tiers.forEach((y, k) => { const dp = deep(k), bw = 0.62, n = Math.floor(len / bw); for (let b = 0; b < n; b++) {
      const [col, dia] = FRUIT[f.stock][(b * 5 + k * 2 + Math.floor(hash(id, b, k) * 2)) % 6], s0 = b * len / n, w = len / n, c = C(col), [bx, bz] = at(s0 + w / 2, dp - 0.02), buf = chunk(s0);
      buf.add(T.box, bx, y, bz, ry, [w - 0.02, 0.11, 0.02], white, C('#8a6236'), 0);   // the crate's front board
      const [sx, sz] = at(s0 + 0.012, dp - 0.17); buf.add(T.box, sx, y, sz, ry, [0.018, 0.13, 0.3], white, C('#6d4a26'), 0);
      const nx = Math.max(3, Math.floor((w - 0.04) / dia)); for (let r = 0; r < 3; r++) for (let i = 0; i < nx; i++) { if (hash(id * 9 + b, i + r * 20, k) < 0.06) continue; const [X, Z] = at(s0 + 0.03 + (i + 0.5 + (r % 2) * 0.3) * (w - 0.08) / nx, dp - 0.07 - r * dia * 0.86), j = 0.78 + hash(id + b, i, r + k * 5) * 0.34, z = dia * (0.92 + hash(i, b, r) * 0.18); if (heroGap(f, k, 's', s0 + (i + 0.5) * w / nx)) continue; buf.add(T.sphere, X, y + 0.035 + r * dia * 0.42, Z, hash(i, r, b) * 6, [z, z * 0.93, z], cell, c.map((v) => v * j), 0); }
    } });
  }
  fixture(f) {
    const id = FIXTURES.indexOf(f) * 10 + 1, R = ([u, v, w, h]) => [u, v, u + w, v + h];
    if (f.faces.includes('s')) this.run(f, f.x0, f.x1, f.z1 - DEPTH - 0.12, 's', id); if (f.faces.includes('n')) this.run(f, f.x0, f.x1, f.z0 + DEPTH + 0.12, 'n', id + 1);
    // the ends face the walkways: stocked too, so there is never a bare block
    if (f.z1 - f.z0 > 1.6) { this.run(f, f.z0 + 0.35, f.z1 - 0.35, f.x1 - DEPTH - 0.1, 'e', id + 2); this.run(f, f.z0 + 0.35, f.z1 - 0.35, f.x0 + DEPTH + 0.1, 'w', id + 3); }
    const e = f.z1 - f.z0 > 1.6 ? DEPTH + 0.1 : 0.03, c = new Buf(); c.box(f.x0 + e, 0, f.z0 + (f.faces.includes('n') ? DEPTH + 0.1 : 0), f.x1 - e, 2.9, f.z1 - DEPTH - 0.13, null, C('#8d8b81'), { tile: 2.5, faces: 'ewt' }); this.mesh(c, this.mat.conc);
    if (f.z1 - f.z0 > 1.6) { const q = new Buf(); for (const x of [f.x0, f.x1]) for (const z of [f.z0, f.z1]) { const X = x === f.x0 ? x + 0.05 : x - 0.4, Z = z === f.z0 ? z + 0.05 : z - 0.34; q.box(X, 0, Z, X + 0.35, 2.9, Z + 0.29, null, C('#a4a297'), { tile: 2.5, faces: 'nsew' }); } this.mesh(q, this.mat.conc); }
  }
  registers() {
    const b = new Buf(), R = ([u, v, w, h]) => [u, v, u + w, v + h], w = R(A.SIGNS.white), stock = new Buf();
    REGISTERS.forEach((r, i) => { const { x0, z0, x1, z1 } = r; b.box(x0, 0, z0, x1, 0.92, z1, w, C('#3a3c42'), { faces: 'nsew' }); b.box(x0 - 0.02, 0.92, z0 - 0.02, x1 + 0.02, 0.97, z1 + 0.02, w, C('#8f8b80'), {}); b.box(x0 + 0.1, 0.971, z0 + 0.3, x1 - 1.6, 0.985, z1 - 0.3, w, C('#141416'), { faces: 't' });
      b.box(x1 - 1.25, 0.97, z0 + 0.45, x1 - 0.8, 1.12, z0 + 1.05, w, C('#1d1e22'), {}); b.box(x1 - 1.1, 1.12, z0 + 0.6, x1 - 1.04, 1.48, z0 + 0.98, w, C('#17181b'), {}); b.box(x1 - 1.105, 1.16, z0 + 0.63, x1 - 1.1, 1.45, z0 + 0.95, w, C('#4fae8f'), { faces: 'w', glow: 0.7 });
      b.box(x0 + 0.25, 0.97, z1 - 0.1, x0 + 0.29, 1.9, z1 - 0.06, w, C('#8b8d92'), { faces: 'nsew' }); const s = R(A.SIGNS['sec:CHECKOUT']); b.box(x0 - 0.12, 1.86, z1 - 0.12, x0 + 0.66, 2.08, z1 - 0.04, s, [1, 1, 1], { faces: 'nsew', glow: 0.5 }); const e = R(A.SIGNS.ebt); b.box(x0 - 0.012, 0.3, z0 + 0.4, x0 - 0.002, 0.75, z1 - 0.3, e, [1, 1, 1], { faces: 'w', glow: 0.1 });
      for (let k = 0; k < 16; k++) { const p = A.ALL.findIndex((q) => q.name === ['HOT FRIEZ', 'SKINZ', 'HONEY BUN', 'CHIP AHOY-O'][k % 4]), P = A.ALL[p]; stock.add(T[P.shape], x0 + 0.5 + (k % 8) * 0.26, 0.3 + (k > 7 ? 0.3 : 0), z1 + 0.1, 0, P.size.map((v) => v * 0.85), A.cellOf(p), [1, 1, 1], 0); } b.box(x0 + 0.35, 0.27, z1, x0 + 2.5, 0.3, z1 + 0.18, w, C('#1a1a1c'), {}); b.box(x0 + 0.35, 0.57, z1, x0 + 2.5, 0.6, z1 + 0.18, w, C('#1a1a1c'), {}); });
    this.mesh(b, this.mat.sign); this.mesh(stock, this.mat.label);
    const pg = document.createElement('canvas'); pg.width = 256; pg.height = 256; const g = pg.getContext('2d'); g.strokeStyle = '#fff'; g.lineWidth = 10; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.stroke(); g.font = '64px Anton, Impact'; g.textAlign = 'center'; g.fillStyle = '#fff'; g.fillText('PAY', 128, 150);
    this.pads = PADS.map((p) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1.7, 1.7), new THREE.MeshBasicMaterial({ map: A.texture(pg), color: 0x3dff8f, transparent: true, depthWrite: false })); m.rotation.set(-Math.PI / 2, 0, Math.PI / 2); m.rotation.order = 'YXZ'; m.rotation.set(-Math.PI / 2, -Math.PI / 2, 0); m.position.set(p.x, 0.012, p.z); m.visible = false; this.group.add(m); return m; });
  }
  props() {
    const b = new Buf(), R = ([u, v, w, h]) => [u, v, u + w, v + h], w = R(A.SIGNS.white), s = R(A.SIGNS.wet), { wet, bucket, tv } = PROPS;
    // the wet floor sign: two leaning boards; the yellow bucket and mop
    const x = wet.x, z = wet.z, hw = 0.16; for (const q of [1, -1]) { b.quad([x + q * 0.17, 0, z + q * hw], [x + q * 0.17, 0, z - q * hw], [x + q * 0.02, 0.66, z - q * hw * 0.85], [x + q * 0.02, 0.66, z + q * hw * 0.85], [q, 0.2, 0], s, [1, 1, 1], 0.03); b.quad([x + q * 0.165, 0, z - q * hw], [x + q * 0.165, 0, z + q * hw], [x + q * 0.015, 0.66, z + q * hw * 0.85], [x + q * 0.015, 0.66, z - q * hw * 0.85], [-q, 0, 0], w, C('#8a6d08')); }
    const lab = new Buf(), wc = A.cellOf(A.WHITE); lab.add(T.tub, bucket.x, 0, bucket.z, 0, [0.4, 0.34, 0.4], wc, C('#e9bd12'), 0); lab.add(T.can, bucket.x + 0.05, 0.2, bucket.z + 0.02, 0, [0.03, 1.25, 0.03], wc, C('#b58a55'), 0); lab.add(T.sphere, bucket.x + 0.03, 0.2, bucket.z, 0, [0.28, 0.2, 0.28], wc, C('#8c8a80'), 0);
    // carts by the doors: nested wire baskets, drawn as bars
    const wire = C('#8d9197'); for (const c of CARTS) for (let k = 0; k < 4; k++) { const X0 = c.x0 + 0.15 + k * 0.9, X1 = X0 + 0.62, Z0 = c.z0 + 0.35, Z1 = D - 0.5; for (let i = 0; i <= 6; i++) { const xx = X0 + (X1 - X0) * i / 6; b.box(xx - 0.006, 0.52, Z0 - 0.006, xx + 0.006, 0.98, Z0 + 0.006, w, wire, { faces: 'nsew' }); } for (const y of [0.52, 0.66, 0.8, 0.98]) { b.box(X0, y, Z0 - 0.008, X1, y + 0.014, Z0 + 0.008, w, wire); b.box(X0 - 0.008, y, Z0, X0 + 0.008, y + 0.014, Z1, w, wire); b.box(X1 - 0.008, y, Z0, X1 + 0.008, y + 0.014, Z1, w, wire); } for (let i = 0; i <= 10; i++) { const zz = Z0 + (Z1 - Z0) * i / 10; for (const xx of [X0, X1]) b.box(xx - 0.005, 0.52, zz - 0.005, xx + 0.005, 0.98, zz + 0.005, w, wire, { faces: 'nsew' }); } b.box(X0 - 0.02, 1.0, Z0 - 0.05, X1 + 0.02, 1.04, Z0 - 0.01, w, C('#c2151b')); for (const xx of [X0 + 0.03, X1 - 0.03]) { b.box(xx - 0.012, 0.1, Z0 + 0.05, xx + 0.012, 0.52, Z0 + 0.074, w, wire); b.box(xx - 0.02, 0, Z0 + 0.03, xx + 0.02, 0.1, Z0 + 0.13, w, C('#17171a')); } }
    // an old TV on a stand: a still picture (no moving static: nothing flashes)
    b.box(tv.x0 + 0.1, 0, tv.z0 + 0.1, tv.x1 - 0.1, 0.72, tv.z1 - 0.1, w, C('#202226')); b.box(tv.x0, 0.72, tv.z0, tv.x1, 1.4, tv.z1, w, C('#26262b')); b.quad([tv.x0 - 0.004, 0.8, tv.z0 + 0.07], [tv.x0 - 0.004, 0.8, tv.z1 - 0.17], [tv.x0 - 0.004, 1.32, tv.z1 - 0.17], [tv.x0 - 0.004, 1.32, tv.z0 + 0.07], [-1, 0, 0], R(A.SIGNS.tv), [1, 1, 1], 0.5);
    // boxes left in the walkways' corners
    const bx = R(A.SIGNS.box); for (const [X, Z, S, y] of BOXES) b.box(X - S / 2, y, Z - S / 2, X + S / 2, y + S, Z + S / 2, bx, [1, 1, 1], { faces: 'nsewt' });
    this.mesh(b, this.mat.sign); this.mesh(lab, this.mat.label);
  }
}

// The camcorder: glow around the lights, colour fringes toward the edges, blur when you turn, grain, soft lines, dark corners. Flat screens
// only (a headset draws straight to its own eyes: store.js U.uDirect). Nothing here changes brightness over time: no flashing.
import * as THREE from '../drive/vendor/three.module.min.js';
import { TONE } from './store.js';
import { has } from './look.js';
const VS = 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }';
export class Tape {
  constructor(renderer, { samples = 4, low = false } = {}) {
    const film = has(8);   // look.js step 8: a wider soft glow, warm lights over cool shadows, deeper contrast, less colour fringe
    this.r = renderer; this.low = low; const rt = (s) => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: !!s, samples: s || 0 }); this.a = rt(samples); this.b = rt(0); this.c = rt(0); this.a.depthBuffer = true;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); const mk = (u, fs) => new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: fs, depthTest: false, depthWrite: false });
    this.pre = mk({ t: { value: null }, px: { value: new THREE.Vector2() } }, `uniform sampler2D t; uniform vec2 px; varying vec2 v; void main(){ vec3 c = vec3(0.); for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1. : 1., i == 0 || i == 2 ? -1. : 1.); c += min(texture2D(t, v + o * px).rgb, vec3(4.)); } c *= .25; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(${film ? '.62' : '.75'}, 1.9, l) + c * .06, 1.); }`);
    this.blur = mk({ t: { value: null }, d: { value: new THREE.Vector2() } }, 'uniform sampler2D t; uniform vec2 d; varying vec2 v; void main(){ vec3 c = texture2D(t, v).rgb * .2; c += (texture2D(t, v + d * 1.4).rgb + texture2D(t, v - d * 1.4).rgb) * .19; c += (texture2D(t, v + d * 3.3).rgb + texture2D(t, v - d * 3.3).rgb) * .13; c += (texture2D(t, v + d * 5.4).rgb + texture2D(t, v - d * 5.4).rgb) * .08; gl_FragColor = vec4(c, 1.); }');
    this.fin = mk({ t: { value: null }, b: { value: null }, time: { value: 0 }, res: { value: new THREE.Vector2() }, mv: { value: new THREE.Vector2() }, soft: { value: 0 }, dim: { value: 1 }, red: { value: 0 } }, `uniform sampler2D t, b; uniform float time, soft, dim, red; uniform vec2 res, mv; varying vec2 v; ${TONE}
float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
void main(){
  vec2 q = v - .5; float r2 = dot(q, q); vec2 uv = v; vec2 ca = q * r2 * ${film ? '.006' : '.016'}; vec3 c = vec3(0.); const int N = ${low ? 5 : 9};
  for (int i = 0; i < N; i++) { float k = (float(i) + h(v * res + float(i)) * .8) / float(N) - .5; vec2 o = uv + mv * k + (soft > 0. ? soft * vec2(cos(float(i) * 2.4), sin(float(i) * 2.4)) * sqrt(float(i) / float(N)) * vec2(res.y / res.x, 1.) : vec2(0.)); c.r += texture2D(t, o + ca).r; c.g += texture2D(t, o).g; c.b += texture2D(t, o - ca).b; } c /= float(N);
  vec3 bl = texture2D(b, v).rgb; c = c + bl * vec3(.62, .56, .66);
  c = tone(c * dim); float l = dot(c, vec3(.3, .59, .11)); ${film ? 'c = mix(c, c * c * (3. - 2. * c), .32); c *= mix(vec3(.955, .99, 1.05), vec3(1.035, 1.005, .955), smoothstep(.08, .7, l)); c = mix(vec3(l), c, .97);' : 'c = mix(vec3(l), c, 1.02);'} c += vec3(.0035, .0022, .0045) * (1. - l);
  c *= 1. - ${film ? '.3' : '.4'} * smoothstep(.12, .62, r2 * 1.35); c.r += red * smoothstep(.14, .5, r2) * .35; c *= .985 + .015 * sin(v.y * res.y * 1.5708);
  c += (h(floor(v * res / 1.3) + floor(time * 24.) * 3.17) - .5) * (.006 + .05 * l); gl_FragColor = vec4(max(c, 0.), 1.);
  #include <colorspace_fragment>
}`);
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.fin); this.q.frustumCulled = false; this.sc = new THREE.Scene(); this.sc.add(this.q); this.fwd = new THREE.Vector3(0, 0, -1); this.mv = new THREE.Vector2();
  }
  size(w, h) { this.w = w; this.h = h; this.a.setSize(w, h); const s = 4; this.b.setSize(Math.ceil(w / s), Math.ceil(h / s)); this.c.setSize(Math.ceil(w / s), Math.ceil(h / s)); }
  pass(m, target) { this.q.material = m; this.r.setRenderTarget(target); this.r.render(this.sc, this.cam); }
  render(scene, camera, { time = 0, dt = 1 / 60, soft = 0, dim = 1, red = 0 } = {}) {
    // how far the picture moved since the last frame, in screen widths: the blur streaks along it
    const p = camera.getWorldDirection(new THREE.Vector3()), l = this.last || p, yaw = Math.atan2(p.x, p.z) - Math.atan2(l.x, l.z), tv = 2 * Math.tan(camera.fov * Math.PI / 360), k = 0.1 * Math.min(1.5, (1 / 60) / Math.max(dt, 0.004)); this.last = p; this.mv.set(Math.atan2(Math.sin(yaw), Math.cos(yaw)) / (tv * camera.aspect), (p.y - l.y) / tv).multiplyScalar(k).clampLength(0, 0.007);
    this.r.setRenderTarget(this.a); this.r.render(scene, camera);
    this.pre.uniforms.t.value = this.a.texture; this.pre.uniforms.px.value.set(1 / this.w, 1 / this.h); this.pass(this.pre, this.b);
    for (let i = 0; i < (this.low ? 1 : 2); i++) { const k = i ? 2.4 : 1; this.blur.uniforms.t.value = this.b.texture; this.blur.uniforms.d.value.set(k / this.b.width, 0); this.pass(this.blur, this.c); this.blur.uniforms.t.value = this.c.texture; this.blur.uniforms.d.value.set(0, k / this.b.height); this.pass(this.blur, this.b); }
    const u = this.fin.uniforms; u.t.value = this.a.texture; u.b.value = this.b.texture; u.time.value = time % 64; u.res.value.set(this.w, this.h); u.mv.value.copy(this.mv); u.soft.value = soft; u.dim.value = dim; u.red.value = red; this.pass(this.fin, null);
  }
}

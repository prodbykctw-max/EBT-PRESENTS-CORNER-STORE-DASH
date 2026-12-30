// What a hit does to him. He used to tip over like a board. Now the blow goes in where it lands: his head and arms are left behind, his knees go,
// gravity brings him down, he bounces once and his limbs settle after the rest of him; then he sits up before he stands.
// The numbers are worked out here with no three.js (tested in tests/dash3d.test.mjs); wear() at the bottom puts them on his bones.
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
export const FLAT = 1.5, UP = 1.05;   // radians he ends up at on his back; seconds to get up
// every joint is a weight on a spring: how fast it answers, how soon it stops, how much the body's own swing throws it
const J = { chest: [3.2, 0.42, 0.030], neck: [3.6, 0.34, 0.050], armL: [1.9, 0.36, 0.085], armR: [1.7, 0.33, 0.095], elbL: [2.4, 0.4, 0.05], elbR: [2.2, 0.38, 0.055], hipL: [2.3, 0.5, 0.030], hipR: [2.0, 0.46, 0.036], kneeL: [2.4, 0.5, 0.02], kneeR: [2.2, 0.46, 0.024], outL: [1.8, 0.5, 0], outR: [1.7, 0.48, 0] };
// back is minus. Arms and thighs: minus lifts them to the front. Knees: plus bends them
const POSE = {
  up: {},
  fall: { chest: -0.10, neck: 0.35, armL: -1.25, armR: -1.0, elbL: -0.5, elbR: -0.7, hipL: -0.55, hipR: -0.75, kneeL: 0.7, kneeR: 0.95, outL: 0.5, outR: 0.7 },
  flat: { chest: 0, neck: 0.10, armL: -0.12, armR: -0.10, elbL: -0.25, elbR: -0.3, hipL: -0.06, hipR: -0.66, kneeL: 0.14, kneeR: 1.45, outL: 0.85, outR: 1.0 },
  sit: { chest: 0.55, neck: 0.25, armL: 0.35, armR: 0.3, elbL: -0.3, elbR: -0.4, hipL: -1.05, hipR: -1.2, kneeL: 1.95, kneeR: 2.05, outL: 0.25, outR: 0.3 },
};
export class Flop {
  constructor() { this.a = {}; for (const k in J) this.a[k] = { x: 0, v: 0 }; this.reset(); }
  reset() { Object.assign(this, { tilt: 0, w: 0, state: 'up', t: 0, thud: 0, was: null, still: true }); for (const k in this.a) this.a[k].x = this.a[k].v = 0; }
  /** 0 on his feet, 1 on his back */
  get down() { return clamp(this.tilt / FLAT, 0, 1); }
  kick(o) { for (const k in o) this.a[k].v += o[k]; this.still = false; }
  /** hurt: 'down', 'push' or anything else; left: seconds until he may come after you again */
  step(dt, hurt, left) {
    const fresh = hurt && hurt !== this.was; this.was = hurt; this.thud = 0;
    if (fresh && hurt === 'down') { this.state = 'fall'; this.t = 0; this.w = 2.9; this.kick({ chest: -5.5, neck: -7, armL: -9, armR: -7, hipL: -2, hipR: -3, kneeL: 3, kneeR: 4 }); }
    if (fresh && hurt === 'push') this.kick({ chest: -5, neck: 5, armL: -9, armR: -8, elbL: -3, elbR: -4, outL: 3, outR: 3, kneeL: 2, kneeR: 3, hipL: -1.5, hipR: -2 });
    if (this.still && this.state === 'up') return this; let n = Math.max(1, Math.ceil(dt * 240)), h = dt / n; while (n--) this.sub(h, hurt === 'down' ? left : 0); return this;
  }
  sub(h, left) {
    this.t += h; const w0 = this.w; let P = POSE.up, u = 1;
    if (this.state === 'fall') { this.w += (1.25 * 9.8 * Math.sin(Math.max(0.12, this.tilt)) - this.w * 0.25) * h; this.tilt += this.w * h; P = POSE.fall; if (this.tilt >= FLAT) { this.tilt = FLAT; this.thud = Math.max(this.thud, this.w); const hit = this.w; this.w = -hit * 0.17; if (hit < 0.9) { this.w = 0; this.state = 'flat'; this.t = 0; } this.kick({ neck: hit * 1.1, chest: hit * 0.5, armL: hit * 0.8, armR: hit * 1.0, hipL: -hit * 0.7, hipR: -hit * 0.9, kneeL: hit * 0.5, kneeR: hit * 0.7 }); } if (this.thud) P = POSE.flat; }
    else if (this.state === 'flat') { P = POSE.flat; if (left < UP) { this.state = 'rise'; this.t = 0; } }
    else if (this.state === 'rise') { u = this.t / UP; P = u < 0.62 ? POSE.sit : POSE.up; const t = FLAT * (1 - sm(0.28, 0.96, u)); this.w = (t - this.tilt) / h; this.tilt = t; if (u >= 1) { this.state = 'up'; this.tilt = this.w = 0; } }
    const jolt = this.state === 'rise' ? 0 : clamp((this.w - w0) / h, -60, 60); let e = 0;
    for (const k in J) { const [hz, z, m] = J[k], s = this.a[k], w = 6.2832 * hz; s.v += (((P[k] || 0) - s.x) * w * w - 2 * z * w * s.v - jolt * m * (k[0] === 'k' || k[0] === 'n' ? -w : w) * 0.4) * h; s.x += s.v * h; e = Math.max(e, Math.abs(s.x), Math.abs(s.v) * 0.05); }
    const c = (k, a, b) => { const s = this.a[k]; if (s.x < a) { s.x = a; if (s.v < 0) s.v *= -0.2; } else if (s.x > b) { s.x = b; if (s.v > 0) s.v *= -0.2; } };   // joints only go as far as joints go
    c('chest', -0.45, 0.8); c('neck', -0.7, 0.8); for (const q of 'LR') { c('arm' + q, -2.6, 0.7); c('elb' + q, -2.2, 0); c('hip' + q, -1.7, 0.25); c('knee' + q, 0, 2.1); c('out' + q, -0.1, 1.4); }
    if (this.state === 'up' && e < 0.004) { this.still = true; for (const k in this.a) this.a[k].x = this.a[k].v = 0; }
  }
}
/** three.js side. b: his bones by the names below; turns each one about his own left-right (or front-back) line, on top of the clip that is playing */
export const BONES = { chest: 'Spine01', neck: 'NeckTwist01', armL: 'L_Upperarm', armR: 'R_Upperarm', elbL: 'L_Forearm', elbR: 'R_Forearm', hipL: 'L_Thigh', hipR: 'R_Thigh', kneeL: 'L_Calf', kneeR: 'R_Calf' };
export function makeWear(THREE, o) {
  const b = {}, X = new THREE.Vector3(), Z = new THREE.Vector3(), r = new THREE.Quaternion(), q = new THREE.Quaternion(), p = new THREE.Quaternion(); for (const k in BONES) b[k] = o.getObjectByName(BONES[k]);
  const turn = (bone, ax, a) => { if (!bone || Math.abs(a) < 1e-4) return; r.setFromAxisAngle(ax, a); bone.getWorldQuaternion(q).premultiply(r); bone.quaternion.copy(bone.parent.getWorldQuaternion(p).invert().multiply(q)); bone.updateWorldMatrix(false, true); };
  // nothing goes through the floor: from the shoulder or hip out, any joint that would is laid on it instead
  const get = (n) => o.getObjectByName(n), A = new THREE.Vector3(), B = new THREE.Vector3(), D = new THREE.Vector3(), rests = [[b.neck, get('Head'), 0.11]]; for (const s of ['L', 'R']) rests.push([b['arm' + s], b['elb' + s], 0.075], [b['elb' + s], get(s + '_Hand'), 0.055], [b['hip' + s], b['knee' + s], 0.10], [b['knee' + s], get(s + '_Foot'), 0.075]);
  const lay = () => { for (const [up, tip, R] of rests) { if (!up || !tip) continue; tip.getWorldPosition(B); if (B.y >= R) continue; up.getWorldPosition(A); D.copy(B).sub(A); const L = D.length(), y = Math.max(-0.98 * L, Math.min(0.98 * L, R - A.y)), m = Math.hypot(D.x, D.z) || 1e-5, k = Math.sqrt(L * L - y * y) / m; B.set(D.x * k, y, D.z * k).normalize(); r.setFromUnitVectors(D.normalize(), B); up.getWorldQuaternion(q).premultiply(r); up.quaternion.copy(up.parent.getWorldQuaternion(p).invert().multiply(q)); up.updateWorldMatrix(false, true); } };
  // and he never hangs in the air: whatever part of him is lowest is what he is resting on
  const under = [['Pelvis', 0.15], ['Spine02', 0.15], ['Head', 0.11], ['L_Calf', 0.09], ['R_Calf', 0.09], ['L_Foot', 0.075], ['R_Foot', 0.075]].map(([n, R]) => [get(n), R]).filter((x) => x[0]);
  const rest = (k) => { let m = 9; for (const [n, R] of under) m = Math.min(m, n.getWorldPosition(B).y - R); o.position.y -= m * k; o.updateMatrixWorld(true); };
  // the mixer only writes a bone when its clip moved it, so what was added has to come off again before the clip plays on, or it piles up frame after frame
  const all = Object.values(b).filter(Boolean), kept = all.map(() => new THREE.Quaternion()); let worn = false;
  const off = () => { if (worn) all.forEach((n, i) => n.quaternion.copy(kept[i])); worn = false; };
  const on = (f) => { if (f.still) return; all.forEach((n, i) => kept[i].copy(n.quaternion)); worn = true; o.updateMatrixWorld(true); X.set(1, 0, 0).applyQuaternion(o.quaternion); Z.set(0, 0, 1).applyQuaternion(o.quaternion); const a = f.a; for (const k of ['chest', 'neck', 'hipL', 'hipR', 'kneeL', 'kneeR']) turn(b[k], X, a[k].x); for (const [s, g] of [['L', 1], ['R', -1]]) { turn(b['arm' + s], Z, g * a['out' + s].x); turn(b['arm' + s], X, a['arm' + s].x); turn(b['elb' + s], X, a['elb' + s].x); } if (f.tilt > 0) { rest(sm(0, 0.25, f.tilt)); lay(); } };
  return { on, off };
}

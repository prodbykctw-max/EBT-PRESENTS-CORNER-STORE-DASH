// Corners that finish themselves (owner, Dec 24 2026: "it should AutoCorrect and reset itself so I can always facing forward").
// Two things, both only ever answers to something the player just did; with no turn and no sideways push the view never moves by itself
// (the old line-up crept while you ran and read as stick drift):
//   1. let go of a turn while running: the view squares up with the way you are going. Past CORNER.go of a turn with the way open, it
//      finishes the corner for you; a small turn, or one into a shelf, comes back to straight.
//   2. push the RUN stick hard to a side: you take the next opening on that side and the view comes round with you, so one thumb can walk
//      the whole store. A soft push still sidesteps. Pushed against a shelf, you turn to face it.
// Pure maths, no three.js: tests/dash3d.test.mjs walks it round the real shelves.
import { SOLIDS, YOU, clearLine } from './map.js';
const Q = Math.PI / 2, D2R = Math.PI / 180;
export const CORNER = {
  spring: 7.5,          // how briskly the view comes round (a quarter turn is 9 tenths done in about half a second, eased both ends)
  go: 20 * D2R,         // turned this far from straight = you meant the corner
  finish: 42 * D2R, wall: 75 * D2R,   // how much the corner you started is preferred, and how much a way with a shelf in it is avoided
  side: 50 * D2R, push: 0.7,          // the RUN stick this far to a side, this hard, asks for that side
  back: 35 * D2R,       // the thumb this close to straight up again = done with that corner
  look: 2.0,            // metres that must be clear for a way to count as open
  face: 0.28,           // seconds held against a shelf before you turn to it
};
const wayX = (h) => -Math.sin(h), wayZ = (h) => -Math.cos(h);
/** is there a way to go along heading h from here, or from half a step either side of here? */
export function openWay(x, z, h, reach = CORNER.look) {
  const ux = wayX(h), uz = wayZ(h), pad = YOU.r - 0.02;
  for (const o of [0, 0.2, -0.2, 0.42, -0.42]) { const a = x - uz * o, b = z + ux * o; if (clearLine(a, b, a + ux * reach, b + uz * reach, SOLIDS, pad) && a > pad && b > pad) return true; }
  return false;
}
export class Corner {
  constructor() { this.reset(); }
  reset() { this.to = null; this.v = 0; this.base = null; this.armed = false; this.lock = null; this.wait = 0; }
  /** i: { x, z, yaw, rate (radians a second, + = left), turning, thumb (a stick is running you), a (stick angle, + = right), m (push 0..1),
   *  speed, keep (you are looking at food or a person) }. Gives { yaw, way }: way = the heading the push is measured from */
  step(dt, i) {
    let yaw = i.yaw;
    if (i.turning) { if (this.base === null) this.base = Math.round(yaw / Q) * Q; this.to = this.lock = null; this.armed = true; this.wait = 0; return { yaw, way: yaw }; }
    const away = Math.abs(i.a);
    // the RUN stick to a side
    if (this.lock !== null && (i.m < 0.25 || away < CORNER.back || Math.sign(i.a) !== this.lock)) this.lock = null;
    if (i.thumb && this.lock === null && i.m > CORNER.push && away > CORNER.side && away < Math.PI - CORNER.side) {
      const s = Math.sign(i.a), at = this.to ?? Math.round(yaw / Q) * Q, to = at - s * Q, open = openWay(i.x, i.z, to);
      this.wait = open ? 1 : away > 70 * D2R && i.speed < 1 ? this.wait + dt : 0;
      if (this.wait >= CORNER.face) { this.to = to; this.lock = s; this.v = i.rate; this.armed = false; this.base = null; this.wait = 0; }
    } else this.wait = 0;
    // a turn you let go of, once you are running forward
    if (this.armed && i.keep) { this.armed = false; this.base = null; }
    if (this.armed && i.m > 0.4 && away < CORNER.back && i.speed > 1.2) {
      const lo = Math.floor(yaw / Q) * Q, cost = (t) => { const s = Math.sign(yaw - this.base), first = Math.abs(t - this.base - s * Q) < 0.01 && Math.abs(yaw - this.base) > CORNER.go; return Math.abs(t - yaw) - (first ? CORNER.finish : 0) + (openWay(i.x, i.z, t) ? 0 : CORNER.wall); };
      this.to = cost(lo) <= cost(lo + Q) ? lo : lo + Q; this.v = i.rate; this.armed = false; this.base = null;
    }
    if (this.to === null) return { yaw, way: yaw };
    const w = CORNER.spring, e = yaw - this.to, k = Math.exp(-w * dt), j = (this.v + w * e) * dt;   // critically damped: no overshoot, no hunting
    yaw = this.to + (e + j) * k; this.v = (this.v - w * j) * k; let way = this.to;
    if (this.lock !== null) way = this.to + i.a;   // the push itself is what brought you here: it now means straight on
    if (Math.abs(yaw - this.to) < 0.002 && Math.abs(this.v) < 0.03) { yaw = this.to; this.v = 0; if (this.lock === null) this.to = null; }
    return { yaw, way };
  }
}

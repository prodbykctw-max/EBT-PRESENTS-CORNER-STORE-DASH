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
  ahead: 2.4,           // an opening this many metres on counts too: you keep running and take it when you get there
  face: 0.28,           // seconds held against a shelf before you turn to it
};
// The RUN stick reads what you mean, not where the thumb sits (owner, Dec 24 2026: "the left-hand steering is way too loose"). A thumb pushed
// "up" leans 20 or 30 degrees, and every degree used to be crooked running. Now it is ahead, a side, or back:
export const RUN = {
  dead: 8, run: 20,     // px from where the thumb landed: sneak from the first, full run from the second
  straight: 32 * D2R,   // lean this far off straight up and you still run dead straight
  lean: 14 * D2R,       // from there to the side, at most this much to the side: enough to go round somebody
  side: 56 * D2R, home: 38 * D2R, back: 128 * D2R,   // past this = the side; back inside this = ahead again; past this = backing up
  flick: 30,            // px (about 5 mm) of quick sideways slide, wherever the thumb is, also means that side (far out, the angle alone took a huge reach)
  tau: 0.2,             // seconds for "wherever the thumb is" to catch up with it
};
export class RunStick {
  constructor() { this.reset(); }
  reset() { this.way = 0; this.fast = false; this.x = this.y = 0; this.ax = this.ay = 0; this.slid = false; this.again = 0; this.a = this.m = 0; }
  /** the thumb is dx, dy pixels from where it landed (down is +), dt seconds after the last call. Leaves a (angle, + = right) and m (push) */
  read(dx, dy, dt, flicks = true) {
    const R = RUN, k = 1 - Math.exp(-dt / R.tau), d = Math.hypot(dx, dy); this.ax += (this.x - this.ax) * k; this.ay += (this.y - this.ay) * k; this.x = dx; this.y = dy;
    if (d < R.dead) { this.way = 0; this.fast = this.slid = false; this.a = this.m = 0; return this; }
    this.fast = d > (this.fast ? R.run - 5 : R.run); const a = Math.atan2(dx, -dy), o = Math.abs(a), s = Math.sign(a) || 1, mx = dx - this.ax, my = dy - this.ay;
    if (flicks && this.fast && this.way !== 2 && Math.abs(mx) > R.flick && Math.abs(mx) > Math.abs(my) * 1.4) {   // slid to a side; sliding back the other way is straight again
      const f = Math.sign(mx); if (this.way === -f) this.way = 0; else { if (this.way === f) this.again++; this.way = f; } this.slid = this.way !== 0; this.ax = dx; this.ay = dy;
    } else if (o > R.back) { this.way = 2; this.slid = false; } else if (o > R.side) { if (this.way !== s) { this.way = s; } this.slid = false; } else if (this.way === 2 || (this.way && !this.slid && (o < R.home || s !== this.way))) this.way = 0;
    else if (this.slid && -my > R.flick && -my > Math.abs(mx) * 1.4) { this.way = 0; this.slid = false; }
    this.m = this.fast ? 1 : 0.5; this.a = this.way === 2 ? Math.PI : this.way ? this.way * Q : o <= R.straight ? 0 : s * R.lean * Math.min(1, (o - R.straight) / (R.side - R.straight)); return this;
  }
}
const wayX = (h) => -Math.sin(h), wayZ = (h) => -Math.cos(h);
/** is there a way to go along heading h from here, or from a step either side of here (a bit early or a bit late still takes the corner: easeBy in map.js slides you round)? */
export function openWay(x, z, h, reach = CORNER.look) {
  const ux = wayX(h), uz = wayZ(h), pad = YOU.r - 0.02;
  for (const o of [0, 0.2, -0.2, 0.42, -0.42, 0.64, -0.64]) { const a = x - uz * o, b = z + ux * o; if (clearLine(a, b, a + ux * reach, b + uz * reach, SOLIDS, pad) && a > pad && b > pad) return true; }
  return false;
}
export class Corner {
  constructor() { this.reset(); }
  reset() { this.to = null; this.v = 0; this.base = null; this.armed = false; this.lock = null; this.wait = 0; this.again = 0; }
  /** i: { x, z, yaw, rate (radians a second, + = left), turning, thumb (a stick is running you), a (stick angle, + = right), m (push 0..1),
   *  speed, keep (you are looking at food or a person) }. Gives { yaw, way }: way = the heading the push is measured from */
  step(dt, i) {
    let yaw = i.yaw;
    if (i.turning) { if (this.base === null) this.base = Math.round(yaw / Q) * Q; this.to = this.lock = null; this.armed = true; this.wait = 0; return { yaw, way: yaw }; }
    const away = Math.abs(i.a);
    if (i.again !== undefined && i.again !== this.again) { this.again = i.again; this.lock = null; }   // the same side asked for twice
    // the RUN stick to a side
    if (this.lock !== null && (i.m < 0.25 || away < CORNER.back || Math.sign(i.a) !== this.lock)) this.lock = null;
    if (i.thumb && this.lock === null && i.m > CORNER.push && away > CORNER.side && away < Math.PI - CORNER.side) {
      const s = Math.sign(i.a), at = this.to ?? Math.round(yaw / Q) * Q, to = at - s * Q, open = openWay(i.x, i.z, to);
      if (!open && i.speed > 1 && this.soon(i.x, i.z, at, to)) { this.wait = 0; if (this.to === null) this.straight(yaw, at, i.rate); const o = this.ease(dt, yaw); return { yaw: o, way: at + i.a }; }   // early for the corner: keep running to it
      this.wait = open ? 1 : away > 70 * D2R && i.speed < 1 ? this.wait + dt : 0;
      if (this.wait >= CORNER.face) { this.to = to; this.lock = s; this.v = i.rate; this.armed = false; this.base = null; this.wait = 0; }
    } else this.wait = 0;
    // running forward and not square with the store (a turn you let go of, food you turned to, somebody you talked to): square up
    if (i.thumb && !this.armed && this.to === null && i.m > 0.4 && Math.abs(yaw - Math.round(yaw / Q) * Q) > 0.004) { this.armed = true; this.base = null; }
    if (this.armed && !i.keep && i.m > 0.4 && away < CORNER.back && i.speed > 1.2) {
      const lo = Math.floor(yaw / Q) * Q, cost = (t) => { const s = this.base === null ? 0 : Math.sign(yaw - this.base), first = s && Math.abs(t - this.base - s * Q) < 0.01 && Math.abs(yaw - this.base) > CORNER.go; return Math.abs(t - yaw) - (first ? CORNER.finish : 0) + (openWay(i.x, i.z, t) ? 0 : CORNER.wall); };
      this.to = cost(lo) <= cost(lo + Q) ? lo : lo + Q; this.v = i.rate; this.armed = false; this.base = null;
    }
    if (this.to === null) return { yaw, way: yaw };
    yaw = this.ease(dt, yaw); let way = this.to ?? yaw;
    if (this.lock !== null) way += i.a;   // the push itself is what brought you here: it now means straight on
    return { yaw, way };
  }
  straight(yaw, to, rate) { if (Math.abs(yaw - to) > 0.002) { this.to = to; this.v = rate; } }
  /** an opening toward `to` a little further on along `at`, with nothing in the way */
  soon(x, z, at, to) { const ux = wayX(at), uz = wayZ(at); for (let d = 0.3; d <= CORNER.ahead; d += 0.3) { if (!clearLine(x, z, x + ux * d, z + uz * d, SOLIDS, YOU.r - 0.02)) return false; if (openWay(x + ux * d, z + uz * d, to)) return true; } return false; }
  /** the view comes round to this.to */
  ease(dt, yaw) {
    if (this.to === null) return yaw; const w = CORNER.spring, e = yaw - this.to, k = Math.exp(-w * dt), j = (this.v + w * e) * dt;   // critically damped: no overshoot, no hunting
    yaw = this.to + (e + j) * k; this.v = (this.v - w * j) * k;
    if (Math.abs(yaw - this.to) < 0.002 && Math.abs(this.v) < 0.03) { yaw = this.to; this.v = 0; if (this.lock === null) this.to = null; }
    return yaw;
  }
}

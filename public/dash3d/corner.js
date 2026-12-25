// The RUN stick: a plain 8-way stick (owner, Dec 25 2026: "we just need different controls that work in axis: up down left right, north west,
// south west, north east, south east"). What you push is where you go, at once; nothing is guessed, waited for or taken for you:
//   up                    run ahead                       up-left, up-right      run at a slant, still facing ahead
//   left, right           you go that way and the view    down                   you turn round and run back
//                         comes round to face it          down-left, down-right  the same at a slant
// After a left, a right or a down, the way you now face is ahead: leave the thumb where it is, or bring it back up, and you run straight on.
// Lift or bring it back up and push left again for another left. A small push only steps that way, slowly, and never turns you.
// Two helps, both only ever part of what you pushed: a turn asked for a step early or late slides you to the opening (`seek`), and running
// squares the view with the store after you turned it by hand. With no push and no turn the view never moves by itself (that read as stick drift).
// Pure maths, no three.js: tests/dash3d.test.mjs walks it round the real shelves.
import { SOLIDS, YOU, clearLine } from './map.js';
const Q = Math.PI / 2, E = Math.PI / 4, D2R = Math.PI / 180, norm = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const RUN = {
  dead: 8, run: 20,     // px from where the thumb landed: a slow step from the first, running (and turning) from the second
  reach: 64,            // the stick is never longer than this: a thumb further out still changes direction with a short slide
  up: 32 * D2R, side: 66 * D2R, down: 114 * D2R, back: 148 * D2R,   // where up ends and the slant starts, then the side, the slant back, straight back
  hyst: 6 * D2R,        // a direction holds on this far past its edge, so a shaky thumb never flickers between two
  lean: 12 * D2R, tau: 0.8,   // everybody's "up" leans a little: up reaches further on the side yours does, by half of its lean, at most this much; learned over this many seconds
};
/** thumb position -> one of 8 directions. a: angle from up, + = right, always a multiple of 45 degrees. m: 0, 0.5 (a step) or 1 (running) */
export class RunStick {
  constructor() { this.reset(); }
  reset() { this.k = null; this.fast = false; this.cx = this.cy = 0; this.lean = 0; this.new = true; this.a = this.m = 0; return this; }
  read(dx, dy, dt = 1 / 60) {
    const R = RUN, d = Math.hypot(dx, dy); if (d < R.dead) return this.reset();
    this.fast = d > (this.fast ? R.run - 5 : R.run);
    let x = dx - this.cx, y = dy - this.cy; const r = Math.hypot(x, y); if (r > R.reach) { this.cx += x * (1 - R.reach / r); this.cy += y * (1 - R.reach / r); x = dx - this.cx; y = dy - this.cy; }
    // coming back toward the middle is easing off, never the other way: the far side only counts once the thumb is really past the middle
    if (this.k === null || x * dx + y * dy > 0) {
      const a = Math.atan2(x, -y), s = a < 0 ? -1 : 1, o = Math.abs(a), edge = [R.up + Math.max(0, Math.min(R.lean, this.lean * s / 2)), R.side, R.down, R.back], n = Math.abs(this.k ?? 9), same = this.k === 0 || this.k === 4 || this.k * s > 0;
      const holds = n < 9 && same && o < (n === 4 ? 9 : edge[n] + R.hyst) && o > (n === 0 ? -1 : edge[n - 1] - R.hyst);   // still in the direction it was in, give or take
      if (!holds) { const m = edge.findIndex((e) => o <= e); this.k = m < 0 ? 4 : m * s || 0; } if (this.k === 0) this.lean += (a - this.lean) * (this.new ? 1 : 1 - Math.exp(-dt / R.tau)); this.new = false;
    }
    this.a = this.k * E || 0; this.m = this.fast ? 1 : 0.5; return this;
  }
}
export const CORNER = {
  spring: 8.5, top: 330 * D2R,        // how briskly the view comes round (a quarter turn is 9 tenths done in under half a second), and its top speed
  seek: 1.2, seekFor: 0.7,            // a turn into a shelf slides up to this many metres to the opening beside it, for this long after the push
  go: 20 * D2R, finish: 42 * D2R, wall: 75 * D2R,   // squaring up after the TURN stick: past `go` you meant the corner; how much that is preferred, and a shelf avoided
  look: 2.0,            // metres that must be clear for a way to count as open there
};
const wayX = (h) => -Math.sin(h), wayZ = (h) => -Math.cos(h);
const clear = (x, z, h, reach) => x > YOU.r - 0.02 && z > YOU.r - 0.02 && clearLine(x, z, x + wayX(h) * reach, z + wayZ(h) * reach, SOLIDS, YOU.r - 0.02);
/** is there a way to go along heading h from here, or from a step either side of here? */
export function openWay(x, z, h, reach = CORNER.look) { for (const o of [0, 0.2, -0.2, 0.42, -0.42, 0.64, -0.64]) if (clear(x - wayZ(h) * o, z + wayX(h) * o, h, reach)) return true; return false; }
export class Corner {
  constructor() { this.reset(); }
  reset() { this.to = null; this.v = 0; this.base = null; this.armed = false; this.off = 0; this.seek = 0; this.was = 0; }
  /** i: { x, z, yaw, rate (radians a second, + = left), turning, thumb (a stick is running you), a (its angle, + = right), m (push 0..1), speed,
   *  keep (you are looking at food or a person) }. Gives { yaw, way }: you go along `way - a` */
  step(dt, i) {
    let yaw = i.yaw; const a = i.thumb ? i.a : 0, k = i.thumb && i.m > 0.01 ? Math.round(a / E) : 0;
    if (k === 0) this.off = 0;   // the thumb is up, or off: ahead is where you face
    if (i.turning) { if (this.base === null) this.base = Math.round(yaw / Q) * Q; this.to = null; this.armed = true; this.seek = 0; return { yaw, way: yaw + this.straight(a) }; }
    if (i.m > 0.7 && Math.abs(k) >= 2) {   // a side or back, at a run: that is the way you face now
      const want = Math.abs(k) !== 3 ? a : this.off && Math.abs(norm(a - this.off)) < 1 ? this.off : Math.PI * Math.sign(k);   // the slants back keep the way you face, or turn you round
      if (Math.abs(norm(want - this.off)) > 0.01) {
        const flip = Math.abs(Math.abs(this.off) - Q) < 0.01 && Math.abs(norm(want + this.off)) < 0.01, by = flip ? want : norm(want - this.off), begun = this.armed && this.base !== null && (yaw - this.base) * by < 0;   // both thumbs into the same corner is one corner
        const at = begun ? this.base : this.to ?? Math.round(yaw / Q) * Q; if (this.to === null) this.v = i.rate; this.to = at - by; this.off = want; this.armed = false; this.base = null;
        this.seek = i.speed > 1.5 && Math.abs(Math.abs(by) - Q) < 0.01 ? CORNER.seekFor : 0; this.was = at;   // the way you were running
      }
    }
    // running and not square with the store (a turn you let go of, food you turned to, somebody you talked to): square up
    if (i.thumb && !this.armed && this.to === null && i.m > 0.4 && Math.abs(yaw - Math.round(yaw / Q) * Q) > 0.004) { this.armed = true; this.base = null; }
    if (this.armed && !i.keep && i.m > 0.4 && (i.thumb ? Math.abs(k) <= 1 || this.off : Math.abs(i.a) < 0.6) && i.speed > 1.2) {
      const lo = Math.floor(yaw / Q) * Q, cost = (t) => { const s = this.base === null ? 0 : Math.sign(yaw - this.base), first = s && Math.abs(t - this.base - s * Q) < 0.01 && Math.abs(yaw - this.base) > CORNER.go; return Math.abs(t - yaw) - (first ? CORNER.finish : 0) + (openWay(i.x, i.z, t) ? 0 : CORNER.wall); };
      this.to = cost(lo) <= cost(lo + Q) ? lo : lo + Q; this.v = i.rate; this.armed = false; this.base = null;
    }
    const face = this.to ?? yaw; yaw = this.ease(dt, yaw); let way = face + this.straight(a);
    if (this.seek > 0) { this.seek -= dt; if (Math.abs(k) === 2) { const h = this.beside(i.x, i.z, face); if (h !== null) way = h + a; } }
    return { yaw, way };
  }
  /** the push that means straight on: up, or the side that turned you (and the slant on its way back up) */
  straight(a) { const k = Math.round(a / E); return this.off && Math.abs(k) === 1 ? a : this.off; }
  /** the way ahead has a shelf in it: the heading along the shelf to the nearest opening, first the way you were running; null = just go */
  beside(x, z, h) {
    if (clear(x, z, h, 0.9)) return null; for (const s of [1, -1]) { const g = this.was + (s > 0 ? 0 : Math.PI); for (let d = 0.1; d <= CORNER.seek; d += 0.1) { const a = x + wayX(g) * d, b = z + wayZ(g) * d; if (!clearLine(x, z, a, b, SOLIDS, YOU.r - 0.02)) break; if (clear(a, b, h, 0.9)) return g; } } return null;
  }
  /** the view comes round to this.to: critically damped, so no overshoot and no hunting */
  ease(dt, yaw) {
    if (this.to === null) return yaw; const w = CORNER.spring, e = yaw - this.to, k = Math.exp(-w * dt), j = (this.v + w * e) * dt, was = yaw, top = CORNER.top * dt;
    yaw = this.to + (e + j) * k; this.v = (this.v - w * j) * k; if (Math.abs(yaw - was) > top) { yaw = was + Math.sign(yaw - was) * top; this.v = Math.sign(this.v) * CORNER.top; }
    if (Math.abs(yaw - this.to) < 0.002 && Math.abs(this.v) < 0.03) { yaw = this.to; this.v = 0; this.to = null; } return yaw;
  }
}

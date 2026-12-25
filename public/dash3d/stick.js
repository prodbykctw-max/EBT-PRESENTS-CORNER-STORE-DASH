// The two hands, and they never mix (owner, Dec 25 2026, with a screen recording: "the left stick should only move you forward or back or left or
// right... the right should be the one that lets me look. I'd rather not use a stick and just use touchscreen"):
//   the left stick MOVES you: ahead, back, left, right and the four slants between, from where you are looking. It never turns the view.
//   the right side of the screen LOOKS: the view follows the finger one for one and stops dead when the finger stops.
// Nothing else turns the view: no squaring up, no finishing corners, no levelling. Every one of those was tried and read as wiggling and wobbling.
// Pure maths, no three.js: tested in tests/dash3d.test.mjs.
const E = Math.PI / 4, D2R = Math.PI / 180;
export const MOVE = {
  dead: 7, run: 16,     // px from where the thumb landed: sneaking from the first, full run from the second
  reach: 64,            // the stick is never longer than this: a thumb further out still changes direction with a short slide
  up: 32 * D2R, side: 66 * D2R, down: 114 * D2R, back: 148 * D2R,   // where ahead ends and the slant starts, then the side, the slant back, straight back
  hyst: 6 * D2R,        // a direction holds on this far past its edge, so a shaky thumb never flickers between two
  lean: 12 * D2R, tau: 0.8,   // everybody's "up" leans a little: ahead reaches further on the side yours does, by half of its lean, at most this much; learned over this many seconds
};
/** thumb position -> one of 8 directions. a: angle from up, + = right, always a multiple of 45 degrees. m: 0, 0.5 (sneaking) or 1 (running) */
export class MoveStick {
  constructor() { this.reset(); }
  reset() { this.k = null; this.fast = false; this.cx = this.cy = 0; this.lean = 0; this.fresh = true; this.a = this.m = 0; return this; }
  read(dx, dy, dt = 1 / 60) {
    const R = MOVE, d = Math.hypot(dx, dy); if (d < R.dead) return this.reset();
    this.fast = d > (this.fast ? R.run - 4 : R.run);
    let x = dx - this.cx, y = dy - this.cy; const r = Math.hypot(x, y); if (r > R.reach) { this.cx += x * (1 - R.reach / r); this.cy += y * (1 - R.reach / r); x = dx - this.cx; y = dy - this.cy; }
    // coming back toward the middle is easing off, never the other way: the far side only counts once the thumb is really past the middle
    if (this.k === null || x * dx + y * dy > 0) {
      const a = Math.atan2(x, -y), s = a < 0 ? -1 : 1, o = Math.abs(a), edge = [R.up + Math.max(0, Math.min(R.lean, this.lean * s / 2)), R.side, R.down, R.back], n = Math.abs(this.k ?? 9), same = this.k === 0 || this.k === 4 || this.k * s > 0;
      const holds = n < 9 && same && o < (n === 4 ? 9 : edge[n] + R.hyst) && o > (n === 0 ? -1 : edge[n - 1] - R.hyst);   // still in the direction it was in, give or take
      if (!holds) { const m = edge.findIndex((e) => o <= e); this.k = m < 0 ? 4 : m * s || 0; } if (this.k === 0) this.lean += (a - this.lean) * (this.fresh ? 1 : 1 - Math.exp(-dt / R.tau)); this.fresh = false;
    }
    this.a = this.k * E || 0; this.m = this.fast ? 1 : 0.5; return this;
  }
}
export const LOOK = {
  px: 0.0115,           // radians a pixel of finger: a quarter turn is 137 px, about 2.5 cm, one easy swipe (LOOK SPEED on the pause screen scales it)
  tilt: 0.6,            // up and down is this much of that
  level: [0.3, 0.55],   // a mostly sideways swipe stays level: below the first share of up-and-down no tilt at all, above the second all of it
  tau: 34,              // px of finger travel over which that share is judged
  first: 6,             // the phone holds back the first few px of a drag and hands them over in one lump: at most this many count
};
/** a finger dragging the view. drag(dx, dy) gives { yaw, pitch } to add, in radians */
export class LookDrag {
  constructor() { this.start(); }
  start() { this.h = this.v = 0; this.far = 0; this.fresh = true; return this; }
  drag(dx, dy, speed = 1) {
    const L = LOOK, d = Math.hypot(dx, dy); if (!d) return { yaw: 0, pitch: 0 }; this.far += d; if (this.fresh) { const k = Math.min(1, L.first / d); dx *= k; dy *= k; this.fresh = false; }
    const f = Math.exp(-d / L.tau); this.h = this.h * f + Math.abs(dx); this.v = this.v * f + Math.abs(dy); const s = this.v / (this.h + this.v || 1), t = Math.max(0, Math.min(1, (s - L.level[0]) / (L.level[1] - L.level[0])));
    return { yaw: -dx * L.px * speed, pitch: -dy * L.px * L.tilt * speed * t * t * (3 - 2 * t) };
  }
}

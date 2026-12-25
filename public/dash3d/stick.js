// The two hands, and they never mix (owner, Dec 25 2026, with a screen recording: "the left stick should only move you forward or back or left or
// right... the right should be the one that lets me look. I'd rather not use a stick and just use touchscreen"):
//   the left stick MOVES you: ahead, back, left, right and the four slants between, from where you are looking. It never turns the view. It works
//   like the keys on a keyboard (owner, Dec 25: "it's a lot easier on keyboard... you don't set no firm barriers for me to feel like I know I'm moving
//   as fast as I can"): landing on the ring is a key press, a direction is on or off, and flat out is a wall you see, hear and feel.
//   the right side of the screen TURNS you. Running, a swipe is one hard quarter turn, square to the aisles, and you keep your speed (owner, the
//   same day, second recording: "if I'm making a turn I'm making a turn: quick turn, square my shoulders, and I'm walking forward immediately").
//   In that recording a turn was worth only the finger's travel, 20 to 56 degrees a swipe: 24 corrections in 15 seconds, never once square.
//   Standing still, a drag looks around one for one, and lets go square.
// Only the right hand starts a turn. The left stick never does: aisle line-up, corners finishing themselves and a stick that turned were all tried
// and read as wiggling and wobbling.
// Pure maths, no three.js: tested in tests/dash3d.test.mjs.
const E = Math.PI / 4, D2R = Math.PI / 180;
export const MOVE = {
  dead: 6, run: 12, keep: 9,   // px from the stick's middle: sneaking from the first, flat out from the second, and flat out holds until you are back inside the third
  press: 24, lead: 18,  // a thumb that lands this far from the ring's middle has pressed that side of it: you go at once, and the stick's middle is taken to be `lead` px behind the thumb
  reach: 48,            // the stick is never longer than this: a thumb further out still changes direction with a short slide
  up: 34 * D2R, side: 66 * D2R, down: 114 * D2R, back: 148 * D2R,   // where ahead ends and the slant starts, then the side, the slant back, straight back
  hyst: 6 * D2R,        // a direction holds on this far past its edge, so a shaky thumb never flickers between two
  lean: 12 * D2R, tau: 0.8,   // everybody's "up" leans a little: ahead reaches further on the side yours does, by half of its lean, at most this much; learned over this many seconds
};
/** where the stick's middle is for a thumb that lands (dx, dy) from the ring's middle: [x, y] from the thumb. [0, 0] = it landed in the middle */
export const landing = (dx, dy) => { if (Math.hypot(dx, dy) < MOVE.press) return [0, 0]; const a = Math.round(Math.atan2(dx, -dy) / E) * E; return [-Math.sin(a) * MOVE.lead, Math.cos(a) * MOVE.lead]; };
/** thumb position -> one of 8 directions. a: angle from up, + = right, always a multiple of 45 degrees. m: 0, 0.5 (sneaking) or 1 (running) */
export class MoveStick {
  constructor() { this.reset(); }
  reset() { this.k = null; this.fast = false; this.cx = this.cy = 0; this.lean = 0; this.fresh = true; this.a = this.m = 0; return this; }
  read(dx, dy, dt = 1 / 60) {
    const R = MOVE, d = Math.hypot(dx, dy); if (d < R.dead) return this.reset();
    this.fast = d > (this.fast ? R.keep : R.run);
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
// The store is a square grid, so you always face, and always run, one of its four ways.
export const TURN = {
  flick: 13, quick: 0.2,   // px sideways, forgotten over this many seconds: a real thumb swipe is 30 to 85 px in 0.2 s (measured in his recording) and
                           // turns after its first 15 to 20 px; a tap, or a thumb resting on the glass, never gets there
  far: 56,                 // slower than that, this many px in all
  done: 22, within: 1.2,   // a slower, shorter swipe counts when the thumb lifts: this many px, begun at most this many seconds ago
  time: 0.25, off: 0.9,    // seconds for the quarter turn (LOOK SPEED scales it), and how briskly it sets off: it swings in and settles. 0.14 with a hard start was a snap;
                           // owner: "smoother, about 50% of the way"
  glance: 0.2,             // running, the view gives this much (radians) with the finger before the turn goes, so you feel it at once
  again: 0.45,             // one swipe is one turn. A thumb that stays on the glass can swipe again the same way; its trip back never counts until this many seconds later
  small: 0.2,              // standing, a look of less than this (11 degrees) springs back; more goes on to the next square way
  level: -0.04,            // where the eyes rest
};
const Q = Math.PI / 2, near4 = (y) => Math.round(y / Q) * Q;
/** the right hand. way: the way you face and run, always square. yaw, pitch: what the eyes see. + yaw is left, as everywhere in the game */
export class TurnHand {
  constructor() { this.look = new LookDrag(); this.set(0); }
  set(yaw, pitch = TURN.level) { this.way = near4(yaw); this.base = yaw; this.yaw = yaw; this.pitch = pitch; this.off = 0; this.to = null; this.on = false; this.far = 0; this.going = false; this.gave = [yaw, pitch]; return this; }
  /** something else moved the eyes (somebody you talk to): start from there. keep: the way you face stays */
  moved(yaw, pitch) { return yaw !== this.gave[0] || pitch !== this.gave[1]; }
  adopt(yaw, pitch, keep) { this.base = this.yaw = yaw; this.pitch = pitch; this.off = 0; this.to = null; if (!keep) this.way = near4(yaw); }
  start(t = 0, far = 0) { this.on = true; this.far = far; this.t = t; this.t0 = t; this.qx = this.qy = this.sx = this.sy = this.h = 0; this.spent = 0; this.at = -9; this.look.start(); }
  /** the finger moved. gives 1 (a quarter turn right), -1 (left) or 0 */
  drag(dx, dy, t, going, speed = 1) {
    const R = TURN, d = Math.hypot(dx, dy), f = Math.exp(-Math.max(0, t - this.t) / R.quick); this.t = t; this.far += d; this.qx = this.qx * f + dx; this.qy = this.qy * f + dy; this.sx += dx; this.sy += dy; this.h = this.h * Math.exp(-d / LOOK.tau) + dx; if (going !== this.going) this.go(going, speed);
    const o = this.look.drag(dx, dy, speed);
    const dir = Math.sign(this.qx) || 1, calm = Math.abs(this.qx) < 4; if (this.spent && calm && t - this.at > R.again) this.spent = 0;
    if (!going) { if (!this.spent) { this.off -= o.yaw; this.pitch = Math.max(-1.2, Math.min(1.1, this.pitch + o.pitch)); } return 0; }
    const quick = Math.abs(this.qx) >= R.flick && Math.abs(this.qx) > Math.abs(this.qy) * 0.8, slow = Math.abs(this.sx) >= R.far && Math.sign(this.sx) === dir;
    if (this.spent) { this.sx = 0; if (calm || dir !== this.spent) this.back = true; if (!(this.back && quick && dir === this.spent)) return 0; }
    if (quick || slow) { this.way -= dir * Q; this.spent = dir; this.at = t; this.back = false; this.sx = 0; this.square(speed, true); return dir; }
    this.off = Math.max(-R.glance, Math.min(R.glance, this.sx * LOOK.px * speed)); return 0;
  }
  /** the finger left the glass. gives 1, -1 or 0 like drag */
  lift(speed = 1) {
    if (!this.on) return 0; this.on = false; const R = TURN, dir = Math.sign(this.sx);
    if (this.going && !this.spent && Math.abs(this.sx) >= R.done && Math.abs(this.sx) > Math.abs(this.sy) && Math.sign(this.h) === dir && this.t - this.t0 < R.within) { this.way -= dir * Q; this.square(speed, true); return dir; }
    this.settle(speed, this.going); return 0;
  }
  /** the left thumb began or stopped pushing. Looking about and then running: you run square, the way you were looking */
  go(going, speed = 1) { if (going === this.going) return; if (going && this.on && !this.spent) { this.settle(speed, false, true); this.sx = this.sy = 0; } this.going = going; }
  settle(speed, glance, level = glance) { if (!this.off && this.to) return; const o = this.off, n = Math.abs(o) / Q; if (!glance && Math.abs(o) >= TURN.small) this.way -= Math.sign(o) * (Math.sign(this.h) === Math.sign(o) ? Math.max(1, Math.round(n)) : Math.round(n)) * Q; this.square(speed, level); }
  square(speed, level) { this.base = this.yaw = this.base - this.off; this.off = 0; const d = this.way - this.base; if (Math.abs(d) < 1e-6 && !level) { this.to = null; return; } this.to = { y: this.base, p: this.pitch, level, u: 0, T: TURN.time / speed * Math.max(0.6, Math.min(1.4, Math.sqrt(Math.abs(d) / Q))) }; }
  /** every frame. wait: somebody is being looked at, leave the eyes alone */
  step(dt, speed = 1, wait = false) {
    if (!this.to && !this.on && !wait && Math.abs(this.base - this.way) > 1e-6) this.square(speed * 0.5, false);
    if (this.to) { const m = this.to; m.u = Math.min(1, m.u + dt / m.T); const u = m.u, e = (u * u * u - 2 * u * u + u) * TURN.off + 3 * u * u - 2 * u * u * u; this.base = m.u === 1 ? this.way : m.y + (this.way - m.y) * e; if (m.level) this.pitch = m.p + (TURN.level - m.p) * e; if (m.u === 1) this.to = null; }
    this.yaw = this.base - this.off; this.gave = [this.yaw, this.pitch];
  }
}

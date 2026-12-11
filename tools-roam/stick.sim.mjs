// The on-foot stick (Dec 11 2026): a real thumb (push, 6 Hz shake, a held angle off its target) through the game's own maths, the old controls (LIVE: drive.js STICK 5/50 px t^1.5,
// the old steerStick and camYawStep, kept here verbatim) against roam.js as it is now. Reports drift off a held direction, turning after you straighten, a flick, shake,
// speed by push, and how far the view turns on a sideways hold.   node tools-roam/stick.sim.mjs
import * as roam from '../public/drive/roam.js';
const { wishVelocity, approach, integrate, angDiff } = roam;
const DT = 1 / 120, RUN = 6.4, TURN = 16, MOVE = { up: [0.16, 17], down: [0.08, 34] }, D = Math.PI / 180;
function rng(seed) { let a = seed; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const gauss = (r) => Math.sqrt(-2 * Math.log(r() || 1e-9)) * Math.cos(2 * Math.PI * r());
// ---- LIVE (verbatim maths from main: drive.js STICK/stickK, roam.js steerStick + camYawStep) ----
const LIVE = (() => {
  const STICK = { dead: 5, full: 50, curve: 1.5 }, STEER = { tau: 0.12, d0: 10 * D, d1: 34 * D, snap: 2.0 }, rate = 2.1;
  return { name: 'LIVE', px: (dx, dy) => { const m = Math.hypot(dx, dy); if (m <= STICK.dead) return [0, 0]; const t = Math.min(1, Math.max(0, (m - STICK.dead) / (STICK.full - STICK.dead))), k = Math.pow(t, STICK.curve); return [dx / m * k, dy / m * k]; },
    init: () => ({ on: false, a: 0 }),
    steer: (st, sx, sy, dt) => { const m = Math.min(1, Math.hypot(sx, sy)); if (m < 1e-3) { st.on = false; return [0, 0]; } const a = Math.atan2(sx, -sy);
      if (!st.on || Math.abs(angDiff(a, st.a)) > STEER.snap) st.a = a; else st.a += angDiff(a, st.a) * (1 - Math.exp(-dt / STEER.tau)); st.on = true;
      const ab = Math.abs(st.a); let g = 1; if (ab < STEER.d1) { const t = Math.max(0, (ab - STEER.d0) / (STEER.d1 - STEER.d0)); g = t * t * (3 - 2 * t); } const A = st.a * g; return [Math.sin(A) * m, -Math.cos(A) * m]; },
    cam: (yaw, sx, sy, sf, dt) => { const m = Math.hypot(sx, sy); if (m < 1e-6) return yaw; const s = sx / m, f = Math.max(0, -sy / m); return yaw - rate * s * f * Math.min(1, m) * Math.min(1, Math.max(0, sf)) * dt; } };
})();
// ---- candidate: read from roam.js / drive.js once they are edited (imported by name), else inline defaults ----
export function candidate(P) {
  const { dead, full, curve } = P.stick;
  return { name: P.name, px: (dx, dy) => { const m = Math.hypot(dx, dy); if (m <= dead) return [0, 0]; const t = Math.min(1, Math.max(0, (m - dead) / (full - dead))), k = Math.pow(t, curve); return [dx / m * k, dy / m * k]; },
    init: () => ({ on: false, a: 0 }), mv: P.mv, steer: (st, sx, sy, dt) => { const o = P.steerStick(st, sx, sy, dt, {}); return [o.x, o.y]; }, cam: (yaw, sx, sy, sf, dt) => P.camYawStep(yaw, sx, sy, sf, dt) };
}
// a thumb in screen px: `off` deg off its target direction `dir` (0 = up, +right), pushing `push` px, shake `jit` px (6 Hz low-passed), and a slow drift of `drift` deg over the hold
function thumb(r, jit) { let jx = 0, jy = 0; const a = 1 - Math.exp(-DT * 2 * Math.PI * 6); return (dirDeg, push) => { jx += (gauss(r) * jit * 2.2 - jx) * a; jy += (gauss(r) * jit * 2.2 - jy) * a; const o = dirDeg * D; return [Math.sin(o) * push + jx, -Math.cos(o) * push + jy]; }; }
function play(C, script, seed = 1, jit = 3) {
  const r = rng(seed), th = thumb(r, jit), me = { x: 0, y: 0, vx: 0, vy: 0, kvx: 0, kvy: 0, heading: Math.PI / 2 }, st = C.init(); let yaw = Math.PI / 2; const rec = [];
  for (let i = 0, T = script.T / DT; i < T; i++) {
    const t = i * DT, [dirDeg, push] = script.at(t); const [px, py] = push > 0 ? th(dirDeg, push) : [0, 0];
    const [sx, sy] = C.px(px, py), [fx, fy] = C.steer(st, sx, sy, DT), wish = wishVelocity(fx, fy, yaw, RUN, {});
    const mv = C.mv ? C.mv(me, wish) : Math.hypot(wish.x, wish.y) > Math.hypot(me.vx, me.vy) ? MOVE.up : MOVE.down; approach(me, wish.x, wish.y, mv[0], mv[1], DT, me.heading);
    const sp = Math.hypot(me.vx, me.vy); if (sp > 0.6) me.heading += Math.max(-TURN * DT, Math.min(TURN * DT, angDiff(Math.atan2(me.vy, me.vx), me.heading)));
    yaw = C.cam(yaw, fx, fy, sp / RUN, DT); integrate(me, DT); rec.push({ t, x: me.x, y: me.y, h: me.heading, sp, yaw });
  }
  return rec;
}
const deg = (r) => r / D;
// A: hold "up" with the thumb `off` deg to the right and shaking, 6 s: how far you end up off the straight line you meant, and how much the run turned in total
function holdUp(C, off) { const out = []; for (const s of [1, 2, 3, 4, 5, 6]) { const rec = play(C, { T: 6, at: () => [off, 40] }, s); const e = rec[rec.length - 1]; let w = 0; for (const q of rec) w = Math.max(w, Math.abs(q.x)); out.push({ side: Math.abs(e.x), dist: e.y, turn: Math.abs(deg(angDiff(e.h, Math.PI / 2))) }); } const av = (k) => out.reduce((a, b) => a + b[k], 0) / out.length; return `off ${String(off).padStart(2)}°: ${av('side').toFixed(1)} m to the side after ${av('dist').toFixed(0)} m, run turned ${av('turn').toFixed(0)}°`; }
// B: hold up-right at 45° for 2 s then straighten to up: how much more the run turns after you straighten, and how long it takes to settle
function release(C) { const rec = play(C, { T: 5, at: (t) => [t < 2 ? 45 : 0, 40] }, 3, 0); const i0 = 2 / DT, hEnd = rec[rec.length - 1].h; let turned = Math.abs(deg(angDiff(hEnd, rec[i0].h))); let settle = 0; for (let i = rec.length - 1; i >= i0; i--) if (Math.abs(angDiff(rec[i].h, hEnd)) > 2 * D) { settle = (i - i0) * DT; break; } let over = 0; const dir = Math.sign(angDiff(hEnd, rec[i0].h)); for (let i = i0; i < rec.length; i++) over = Math.max(over, dir * deg(angDiff(rec[i].h, hEnd))); return `straighten after a 45° hold: turns back ${turned.toFixed(0)}° to straight up, overshoot ${over.toFixed(1)}°, settled ${settle.toFixed(2)} s after`; }
// C: running up, flick the thumb to the right: how long until the run points where the thumb points (within 10°, in the camera's frame at that moment)
function flick(C) { const rec = play(C, { T: 3, at: (t) => [t < 1 ? 0 : 90, 40] }, 4, 0); const i0 = 1 / DT; for (let i = i0; i < rec.length; i++) { const want = rec[i].yaw - Math.PI / 2; if (Math.abs(deg(angDiff(Math.atan2(rec[i].y - rec[i - 1].y, rec[i].x - rec[i - 1].x), want))) < 10) return `flick up -> right: on the new line in ${((i - i0) * DT).toFixed(2)} s`; } return 'flick: never'; }
// D: a shaky thumb held dead straight: sideways weave of the path (max distance off the line)
function weave(C) { let w = 0; for (const s of [1, 2, 3, 4, 5, 6]) { const rec = play(C, { T: 6, at: () => [0, 40] }, s, 4); for (const q of rec) w = Math.max(w, Math.abs(q.x)); } return `shaky thumb (4 px) held straight: weave ${w.toFixed(2)} m`; }
// E: half push (25 px) and a light push (15 px): speed
function speeds(C) { return [10, 15, 25, 35, 45].map((p) => { const rec = play(C, { T: 2, at: () => [0, p] }, 1, 0); return `${p}px ${(rec[rec.length - 1].sp / RUN * 100).toFixed(0)}%`; }).join(' · '); }
export function report(C) { console.log('== ' + C.name); for (const off of [0, 8, 15, 22, 30]) console.log('  ' + holdUp(C, off)); console.log('  ' + release(C)); console.log('  ' + flick(C)); console.log('  ' + weave(C)); console.log('  speed by push: ' + speeds(C)); }
if (process.argv[1].endsWith('sim.mjs')) {
  report(LIVE);
  const cand = await import(new URL('../public/drive/roam.js', import.meta.url));
  if (cand.CAMYAW?.band) report(candidate({ name: 'NEW (repo)', mv: (me, w) => ({ up: [0.16, 17], down: [0.08, 34], turn: [0.06, 52] })[cand.moveKind(me, w.x, w.y)], stick: cand.STICK, steerStick: cand.steerStick, camYawStep: cand.camYawStep }));
}
// F: turning the view: hold a clear sideways push (70 / 80 degrees) for 3 s: how far the camera and the run turn
if (process.argv[1].endsWith('sim.mjs')) {
  const cand = await import(new URL('../public/drive/roam.js', import.meta.url));
  const C2 = candidate({ name: 'NEW', mv: (me, w) => ({ up: [0.16, 17], down: [0.08, 34], turn: [0.06, 52] })[cand.moveKind(me, w.x, w.y)], stick: cand.STICK, steerStick: cand.steerStick, camYawStep: cand.camYawStep });
  for (const C of [LIVE, C2]) for (const a of [45, 70, 80]) { const rec = play(C, { T: 3, at: () => [a, 40] }, 2, 0); const e = rec[rec.length - 1]; console.log(`${C.name} hold ${a}° for 3 s: view turned ${Math.abs(deg(angDiff(e.yaw, Math.PI / 2))).toFixed(0)}°, run turned ${Math.abs(deg(angDiff(e.h, Math.PI / 2))).toFixed(0)}°`); }
}

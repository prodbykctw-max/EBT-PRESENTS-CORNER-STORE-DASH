// The first-person store (public/dash3d): the map, the bully and the bad light, in plain node. Run: node --test tests/dash3d.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../public/dash3d/map.js';
import { readFileSync } from 'node:fs';
// (people.js draws with three.js at the bottom; its talk and movement at the top are plain code, so node loads only that half)
const src = readFileSync(new URL('../public/dash3d/people.js', import.meta.url), 'utf8').split('// ---- drawing ----')[0].replace("'./map.js'", `'${new URL('../public/dash3d/map.js', import.meta.url).href}'`);
const P = await import('data:text/javascript,' + encodeURIComponent(src));
const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

test('every item, register and spawn can be reached on foot', () => {
  for (let s = 1; s < 40; s++) for (const it of M.placeItems(rng(s))) {
    const p = M.findPath(M.SPAWN.x, M.SPAWN.z, it.x, it.z + 0.8); assert.ok(p.length, it.id); const e = p.at(-1);
    assert.ok(Math.hypot(e[0] - it.x, e[1] - it.z) < 1.5, `${it.id} ends ${e} from ${it.x},${it.z}`);
  }
  for (const p of M.PADS) { assert.ok(M.free(p.x, p.z)); assert.ok(M.findPath(M.SPAWN.x, M.SPAWN.z, p.x, p.z).length); }
  assert.ok(M.findPath(M.SPAWN.x, M.SPAWN.z, M.BULLY_SPAWN.x, M.BULLY_SPAWN.z).length);
});
test('the whole floor is one piece: nowhere to get stuck', () => {
  let n = 0; for (let x = 0.75; x < M.W; x += 1) for (let z = 0.75; z < M.D; z += 1) if (M.free(x, z)) { n++; assert.ok(M.findPath(M.SPAWN.x, M.SPAWN.z, x, z).length, `${x},${z}`); } assert.ok(n > 200);
});
test('you can never end up inside a shelf', () => {
  const r = rng(5), p = { x: M.SPAWN.x, z: M.SPAWN.z }; let a = 0;
  for (let i = 0; i < 60000; i++) { if (i % 30 === 0) a = r() * 6.283; p.x += Math.cos(a) * 0.09; p.z += Math.sin(a) * 0.09; M.collide(p, M.YOU.r); for (const b of M.SOLIDS) assert.ok(!(p.x > b.x0 + 0.01 && p.x < b.x1 - 0.01 && p.z > b.z0 + 0.01 && p.z < b.z1 - 0.01)); }
});
test('the bad light never changes faster than once a second and is always soft', () => {
  const dt = 1 / 240; let prev = M.flickerLevel(0), maxStep = 0, dir = 0, falls = [], y0 = prev;
  for (let t = dt; t < 1200; t += dt) { const y = M.flickerLevel(t); assert.ok(y >= 0 && y <= 1.0001); maxStep = Math.max(maxStep, Math.abs(y - prev)); if (y < prev - 1e-6 && dir >= 0) { falls.push(t); dir = -1; } else if (y > prev + 1e-6) dir = 1; prev = y; }
  let min = 9; for (let i = 1; i < falls.length; i++) min = Math.min(min, falls[i] - falls[i - 1]);
  assert.ok(falls.length > 200); assert.ok(min >= 1.0, 'closest dips ' + min); assert.ok(maxStep < 0.03, 'step ' + maxStep); assert.equal(M.PANELS.filter((p) => p.state === 'flicker').length, 1);
});
/** a simple player: runs the list nearest first, turns away when the bully is close and in the way */
function play(seed, { speed = M.YOU.run, react = true } = {}) {
  const r = rng(seed), items = M.placeItems(r), b = new M.Bully(r), you = { x: M.SPAWN.x, z: M.SPAWN.z, speed }; let todo = [...items], t = 0, path = [], re = 0; const dt = 1 / 60;
  for (; t < 300; t += dt) {
    re -= dt; if (re <= 0) { re = 0.25;
      const opts = (todo.length ? todo.map((i) => [i.x, i.z + 0.8, i]) : M.PADS.map((p) => [p.x, p.z])).map((o) => { const p = M.findPath(you.x, you.z, o[0], o[1]); let L = 0, px = you.x, pz = you.z, near = 99; for (const q of p) { L += Math.hypot(q[0] - px, q[1] - pz); for (let k = 0; k <= 4; k++) near = Math.min(near, Math.hypot(px + (q[0] - px) * k / 4 - b.x, pz + (q[1] - pz) * k / 4 - b.z)); [px, pz] = q; } return { p, L: L + (react && near < 3.5 ? 40 : 0) }; }).sort((a, c) => a.L - c.L);
      path = opts[0].p; }
    let left = speed * dt; while (left > 0 && path.length) { const [x, z] = path[0], e = Math.hypot(x - you.x, z - you.z); if (e <= left) { you.x = x; you.z = z; left -= e; path.shift(); } else { you.x += (x - you.x) / e * left; you.z += (z - you.z) / e * left; left = 0; } }
    todo = todo.filter((i) => Math.hypot(i.x - you.x, i.z + 0.3 - you.z) > 1.3);
    if (!todo.length && M.PADS.some((p) => Math.hypot(p.x - you.x, p.z - you.z) < p.r)) return { won: true, t };
    if (b.step(dt, you, 7 - todo.length) === 'caught') return { won: false, t };
  }
  return { won: false, t, timeout: true };
}
test('it is a game: a simple player wins some and loses some; standing still loses', () => {
  let w = 0, ts = []; const N = 80; for (let s = 1; s <= N; s++) { const g = play(s); if (g.won) { w++; ts.push(g.t); } assert.ok(!g.timeout, 'stuck run ' + s); }
  console.log(`  bot wins ${w}/${N}, median ${ts.sort((a, b) => a - b)[ts.length >> 1]?.toFixed(0)} s`); assert.ok(w > N * 0.2 && w < N);
  let c = 0; for (let s = 1; s <= 8; s++) { const b = new M.Bully(rng(s)), you = { ...M.SPAWN, speed: 0 }; for (let t = 0; t < 180; t += 1 / 60) if (b.step(1 / 60, you, 0) === 'caught') { c++; break; } } assert.ok(c >= 6, 'standing still caught ' + c);
});

test('everyone in the store stands on open floor, keeps moving, and leaves you room to pass', () => {
  const f = new P.Folk(), far = { x: 16, z: 28, v: 0 }, seen = {}; for (let t = 0; t < 120; t += 1 / 30) { f.step(1 / 30, far, far, null); for (const p of f.list) { for (const b of M.SOLIDS) assert.ok(!(p.x > b.x0 - 0.1 && p.x < b.x1 + 0.1 && p.z > b.z0 - 0.1 && p.z < b.z1 + 0.1), p.id + ' in a shelf'); (seen[p.id] ||= new Set()).add(Math.round(p.x)); if (p.walk && p.z < 24) assert.ok([-1.1, -1, -0.9, 0.9, 1, 1.1].some((d) => M.SOLIDS.every((b) => !(p.x > b.x0 - 0.3 && p.x < b.x1 + 0.3 && p.z + d > b.z0 - 0.3 && p.z + d < b.z1 + 0.3))), p.id + ' blocks the aisle'); } }
  for (const p of f.list) if (p.walk) assert.ok(seen[p.id].size > 3, p.id + ' never walks');
  const you = { x: f.list[4].x, z: f.list[4].z - 0.3 }; f.push(you, M.YOU.r); assert.ok(Math.hypot(you.x - f.list[4].x, you.z - f.list[4].z) > 0.5);
});
test('every conversation can be finished, and paying is always possible', () => {
  const items = M.placeItems(rng(2)), g = (left, all, shout = true) => ({ left, near: (i) => i.x, shout, all });
  for (const c of P.CAST) for (const [left, all] of [[items, false], [[items[0]], false], [[], true]]) for (const shout of [true, false]) { const walk = (step, depth) => { assert.ok(depth < 6); const t = P.talk(c, g(left, all, shout), step); assert.ok(t.say && t.say.length < 74, t.say); assert.ok(!/undefined/.test(t.say)); for (const o of t.opts || []) walk(o.go, depth + 1); return t; }; const t = walk('hi', 0); if (c.job && all) assert.ok(t.opts.some((o) => o.go === 'pay')); }
});

test('his circle: outside it he leaves you alone, inside it he comes, and far enough away he quits', () => {
  const B = M.BULLY, step = (b, you, n = 1) => { for (let i = 0; i < n; i++) b.step(1 / 60, you, 0); };
  const mk = (x, z) => { const b = new M.Bully(rng(3)); b.mode = 'hunt'; b.t = 99; b.x = x; b.z = z; return b; };
  let b = mk(16, 14); step(b, { x: 16, z: 14 + B.circle + 0.4, speed: 4.2 }); assert.equal(b.mode, 'hunt', 'running in plain sight, just outside');
  b = mk(16, 14); step(b, { x: 16, z: 14 + B.circle - 0.4, speed: 0 }); assert.equal(b.mode, 'chase', 'in plain sight, just inside');
  b = mk(8, 6.2); step(b, { x: 8, z: 10, speed: 2.3 }); assert.equal(b.mode, 'hunt', 'sneaking behind a shelf'); step(b, { x: 8, z: 10, speed: 4.2 }); assert.equal(b.mode, 'chase', 'running behind a shelf');
  b = mk(16, 14); step(b, { x: 16, z: 20, speed: 0 }); assert.equal(b.mode, 'chase'); step(b, { x: 16, z: 14 + B.lose + 0.5, speed: 4.2 }); assert.equal(b.mode, 'hunt'); assert.ok(b.quit);
});
test('the bucket and the wet sign leave every place on the bread shelf open', () => { for (const k of M.SLOTS) { const x = M.L0 + (M.L1 - M.L0) * k; assert.ok(Math.abs(x - M.PROPS.bucket.x) > 1.2, x + ''); } });
test('the food glow swells slowly and softly, never a flash', async () => {
  const src = readFileSync(new URL('../public/dash3d/glow.js', import.meta.url), 'utf8'); const hz = +src.match(/swell: ([\d.]+)/)[1], amp = +src.match(/0\.9 \+ ([\d.]+) \* Math\.sin/)[1]; assert.ok(hz <= 0.5 && amp <= 0.1);
});
test('moving is not a struggle: corners let you round, walls let you slide, and you still never end up in a shelf', () => {
  const go = (x, z, vx, vz, sec) => { const p = { x, z }, dt = 1 / 60; for (let t = 0; t < sec; t += dt) { const ox = p.x, oz = p.z; p.x += vx * dt; p.z += vz * dt; M.collide(p, M.YOU.r); M.easeBy(p, ox, oz, vx, vz, dt); for (const b of M.SOLIDS) assert.ok(!(p.x > b.x0 + 0.01 && p.x < b.x1 - 0.01 && p.z > b.z0 + 0.01 && p.z < b.z1 - 0.01), b.id); } return p; };
  for (const off of [0.1, 0.25, 0.4]) { const f = M.FIXTURES.find((q) => q.id === 'juice'), p = go(15.8, f.z0 + off, -4.25, 0, 2); assert.ok(p.x < 13, `clips the corner by ${off}: got to ${p.x}`); }
  const f = M.FIXTURES.find((q) => q.id === 'juice'), a = Math.PI / 4, q = go(5, f.z1 + M.YOU.r, 4.25 * Math.cos(a), -4.25 * Math.sin(a), 1); assert.ok(q.x - 5 > 3.2, 'slide ' + (q.x - 5)); const head = go(9.5, f.z1 + 1, 0, -4.25, 1.5); assert.ok(Math.abs(head.x - 9.5) < 0.1, 'straight into a shelf stays put');
  const r = rng(9), p = { x: 16, z: 20 }; let an = 0; for (let i = 0; i < 40000; i++) { if (i % 30 === 0) an = r() * 6.283; const ox = p.x, oz = p.z, vx = Math.cos(an) * 4.25, vz = Math.sin(an) * 4.25; p.x += vx / 60; p.z += vz / 60; M.collide(p, M.YOU.r); M.easeBy(p, ox, oz, vx, vz, 1 / 60); assert.ok(Math.hypot(p.x - ox, p.z - oz) < 0.08); for (const b of M.SOLIDS) assert.ok(!(p.x > b.x0 + 0.01 && p.x < b.x1 - 0.01 && p.z > b.z0 + 0.01 && p.z < b.z1 - 0.01)); }
});
// a player with thumbs: script(t, s) gives { a, m } for the RUN stick (a: + = right) and turn (-1..1, + = right) for the TURN stick
const walk = async (x, z, yaw, sec, script, dt = 1 / 60) => {
  const { Corner } = await import('../public/dash3d/corner.js'); const c = new Corner(), s = { x, z, yaw, speed: 0, rate: 0, log: [], c }; let vx = 0, vz = 0;
  for (let t = 0; t < sec; t += dt) {
    const q = { a: 0, m: 0, turn: 0, ...script(t, s) }; s.rate += (q.turn * 1.95 - s.rate) * Math.min(1, dt * (q.turn ? 18 : 28)); s.yaw -= s.rate * dt;
    const o = c.step(dt, { x: s.x, z: s.z, yaw: s.yaw, rate: -s.rate, turning: !!q.turn, thumb: true, a: q.a, m: q.m, speed: s.speed, keep: q.keep }); if (c.to !== null) s.rate = 0; s.yaw = o.yaw;
    const h = o.way - q.a, sp = q.m * M.YOU.run, k = 1 - Math.exp(-dt * 22); vx += (-Math.sin(h) * sp - vx) * k; vz += (-Math.cos(h) * sp - vz) * k; const ox = s.x, oz = s.z; s.x += vx * dt; s.z += vz * dt; M.collide(s, M.YOU.r); M.easeBy(s, ox, oz, -Math.sin(h) * sp, -Math.cos(h) * sp, dt); s.speed = Math.hypot(s.x - ox, s.z - oz) / dt; s.log.push([t, s.x, s.z, s.yaw, s.speed]);
  } return s;
};
const near = (a, b, e, m) => assert.ok(Math.abs(a - b) < e, `${m}: ${a} not ${b}`), HALF = Math.PI / 2;
test('a corner finishes itself: a short turn while running ends square in the aisle, either way', async () => {
  // up the middle, a 0.3 s turn as the aisle opens (juice/snacks, z 9.1 to 10.9), then hands off
  for (const [side, hold] of [[-1, 0.25], [-1, 0.35], [1, 0.3]]) { const s = await walk(16, 14, 0, 2.6, (t, s) => ({ m: 1, turn: s.go = s.go ?? (s.z < 11 ? t : undefined), ...(s.go !== undefined && t < s.go + hold ? { turn: side } : { turn: 0 }) })); near(s.yaw, -side * HALF, 0.004, `turn ${side} for ${hold}`); assert.ok(side > 0 || s.x < 13, 'ran on down the aisle, x ' + s.x); }
});
test('a small turn, or one into a shelf, comes back to straight; standing still or looking at food nothing moves', async () => {
  let s = await walk(4, 10, -HALF, 1.6, (t) => ({ m: 1, turn: t > 0.3 && t < 0.42 ? 1 : 0 })); near(s.yaw, -HALF, 0.004, 'nudge'); s = await walk(4, 10, -HALF, 1.8, (t) => ({ m: 1, turn: t > 0.3 && t < 0.75 ? 1 : 0 })); near(s.yaw, -HALF, 0.004, 'into the shelf');
  s = await walk(8, 10, -HALF, 1.5, (t) => ({ turn: t < 0.3 ? 1 : 0 })); assert.ok(Math.abs(s.yaw + HALF) > 0.3, 'standing, the view is yours'); s = await walk(8, 10, -HALF, 1, (t) => ({ m: 1, keep: true, turn: t < 0.4 ? -1 : 0 })); assert.ok(Math.abs(s.yaw + HALF) > 0.3, 'going to the food you turned to');
  s = await walk(16, 26, 0, 2, () => ({ m: 1 })); near(s.yaw, 0, 1e-12, 'square and no turn: the view never moves'); s = await walk(16, 26, 0.5, 0.8, () => ({ m: 0 })); near(s.yaw, 0.5, 1e-12, 'standing'); s = await walk(16, 26, 0.5, 2, () => ({ m: 1 })); near(s.yaw, 0, 0.004, 'left crooked after food or a talk: running squares up');
});
const SEEN = [[0, 'up'], [45, 'up-right'], [90, 'right'], [135, 'down-right'], [180, 'down'], [-135, 'down-left'], [-90, 'left'], [-45, 'up-left']], RAD = Math.PI / 180;
test('8 ways: every push goes exactly that way at full speed, at once, and the view ends up facing it (a slant keeps facing ahead)', async () => {
  // the open floor in front of the registers, facing each of the four walls
  for (const yaw of [0, HALF, -HALF, Math.PI]) for (const [deg, name] of SEEN) { const a = deg * RAD, s = await walk(16, 26, yaw, 0.45, () => ({ m: 1, a })), h = yaw - a, d = Math.hypot(s.x - 16, s.z - 26), way = Math.atan2(16 - s.x, 26 - s.z);
    if (d < 1.4) { assert.fail(`${name} facing ${yaw}: only went ${d}`); } assert.ok(Math.abs(Math.atan2(Math.sin(way - h), Math.cos(way - h))) < 0.02, `${name}: went ${way / RAD}, pushed ${h / RAD}`); }
  for (const [deg, turn] of [[0, 0], [45, 0], [-45, 0], [90, -90], [-90, 90], [180, 180], [135, 180], [-135, 180]]) { const s = await walk(16, 26, 0, 1.3, (t) => ({ m: 1, a: t < 0.3 ? deg * RAD : deg * RAD })), e = s.yaw - turn * RAD; near(Math.cos(e), 1, 1e-4, `pushed ${deg}, faces ${s.yaw / RAD}`); }
});
test('after a side, ahead is where you face: hold it or bring the thumb back up and you run straight on; push again to turn again', async () => {
  for (const back of [[-HALF], [-HALF / 2, 0]]) { const s = await walk(16, 10, 0, 3, (t) => ({ m: 1, a: t < 1 ? -HALF : back[Math.min(back.length - 1, Math.floor((t - 1) / 0.08))] })); near(s.yaw, HALF, 0.004, 'faces left'); near(s.z, 10, 0.3, 'straight on'); assert.ok(s.x < 6, 'x ' + s.x); }
  const s = await walk(16, 27, 0, 2.4, (t) => ({ m: t > 0.8 && t < 0.9 ? 0 : 1, a: -HALF })); near(Math.cos(s.yaw - Math.PI), 1, 1e-4, 'left, lift, left = turned round');
  const u = await walk(16, 27, 0, 2.4, (t) => ({ m: 1, a: t < 0.8 ? -HALF : t < 0.95 ? 0 : HALF })); near(u.yaw, 0, 0.004, 'left, then right = as you were');
});
test('a small push only steps that way: it never turns you', async () => { for (const [deg] of SEEN) { const s = await walk(16, 26, 0, 0.8, () => ({ m: 0.5, a: deg * RAD })); near(s.yaw, 0, 1e-12, 'pushed ' + deg); } });
test('one thumb walks the store: left as the aisle opens and you are running down it; into a shelf, you face it', async () => {
  let s = await walk(16, 13.4, 0, 2.2, (t, s) => ({ m: 1, a: s.z < 10.4 || s.on ? (s.on = 1, -HALF) : 0 })); near(s.yaw, HALF, 0.004, 'left'); assert.ok(s.x < 12.5, 'down the aisle: ' + s.x); near(s.z, 10, 0.9, 'in the aisle');
  s = await walk(8, 10, -HALF, 1.5, (t) => ({ m: 1, a: t > 0.3 ? -HALF : 0 })); near(s.yaw, 0, 0.004, 'faces the shelf'); near(s.x, 9.2, 0.35, 'and stays there');
  s = await walk(8, 10, -HALF, 1, () => ({ m: 1, a: -HALF / 2 })); near(s.yaw, -HALF, 1e-9, 'a slant along a shelf keeps you facing ahead'); assert.ok(s.x > 10.8, 'and slides along it: ' + s.x);
  s = await walk(16, 10, 0, 1.7, (t) => ({ m: 1, a: -HALF, turn: t < 0.35 ? -1 : 0 })); near(s.yaw, HALF, 0.004, 'both thumbs into one corner is one corner');
});
test('the view comes round smoothly: never faster than 340 degrees a second, never past the mark', async () => {
  for (const [a, end] of [[-HALF, HALF], [Math.PI, -Math.PI]]) { const s = await walk(16, 20, 0, 2.2, () => ({ m: 1, a })); let top = 0, over = 0; for (let i = 1; i < s.log.length; i++) { top = Math.max(top, Math.abs(s.log[i][3] - s.log[i - 1][3]) * 60); over = Math.max(over, (s.log[i][3] - end) * Math.sign(end)); } near(s.yaw, end, 0.004, 'end'); assert.ok(top < 340 * RAD, 'top ' + top / RAD); assert.ok(over < 0.001, 'over ' + over); }
});
test('any thumbs at all: never inside a shelf, never a broken number', async () => { const r = rng(4); let q = {}; const s = await walk(16, 20, 0, 400, (t) => { if (r() < 0.04) q = { m: r(), a: (r() - 0.5) * 6.28, turn: r() < 0.3 ? r() * 2 - 1 : 0, keep: r() < 0.1 }; return q; }); for (const [, x, z, y] of s.log) { assert.ok(Number.isFinite(y)); for (const b of M.SOLIDS) assert.ok(!(x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1)); } });
// a real thumb: leans, wobbles and shakes. px from where it landed, 60 readings a second
const thumbRun = async (lean, sec = 6, reach = 48, seed = 5) => { const { RunStick } = await import('../public/dash3d/corner.js'), r = rng(seed), k = new RunStick(), out = []; let jx = 0, jy = 0; for (let t = 0; t < sec; t += 1 / 60) { jx += (r() - 0.5) * 4 - jx * 0.1; jy += (r() - 0.5) * 4 - jy * 0.1; const g = Math.min(1, t / 0.12), a = lean + Math.min(0.17, 10 / reach) * Math.sin(t * 2.1);   // a thumb wanders in millimetres, about 2 either way
     k.read(Math.sin(a) * reach * g + jx, -Math.cos(a) * reach * g + jy, 1 / 60); out.push({ t, a: k.a, m: k.m }); } return out; };
test('a leaning, shaking thumb still runs dead straight at full speed, near or far out', async () => {
  for (const lean of [-0.38, -0.2, 0, 0.2, 0.38]) for (const reach of [38, 48, 110]) for (const seed of [1, 2, 3]) { const o = await thumbRun(lean, 6, reach, seed), on = o.filter((q) => q.t > 0.15); assert.ok(on.every((q) => q.m === 1), `lean ${lean} reach ${reach}: dropped out of the run`); const off = on.filter((q) => q.a).length / on.length; assert.ok(off < 0.02, `lean ${lean} reach ${reach} seed ${seed}: crooked ${(off * 100).toFixed(1)}% of the time`); }
});
const stickGo = async (pts) => { const { RunStick } = await import('../public/dash3d/corner.js'), k = new RunStick(), r = []; let [x, y] = [0, 0]; for (const [tx, ty] of pts) { const x0 = x, y0 = y; for (let i = 1; i <= 8; i++) { x = x0 + (tx - x0) * i / 8; y = y0 + (ty - y0) * i / 8; k.read(x, y); } r.push(k.m ? Math.round(k.a / RAD) : null); } return r; };
test('the stick: 8 clean directions from the middle and round the rim, never two at once, never flickering', async () => {
  for (const [deg] of SEEN) for (const off of [-12, 0, 12]) for (const r of [30, 60]) { const a = (deg + off) * RAD; assert.deepEqual(await stickGo([[Math.sin(a) * r, -Math.cos(a) * r]]), [deg === -180 ? 180 : deg], `${deg} off by ${off} at ${r}`); }
  assert.deepEqual(await stickGo(SEEN.map(([d]) => [Math.sin(d * RAD) * 45, -Math.cos(d * RAD) * 45])), SEEN.map(([d]) => d), 'round the rim');
  assert.deepEqual(await stickGo([[0, -100], [-50, -80], [-90, -60]]), [0, -45, -90], 'far out a short slide is enough'); assert.deepEqual(await stickGo([[0, -100], [0, -40], [0, -15]]), [0, 0, 0], 'easing off is never the other way'); assert.deepEqual(await stickGo([[0, -100], [0, -3]]), [0, null], 'back where it landed = stop'); assert.deepEqual(await stickGo([[0, -60], [0, 40]]), [0, 180], 'up to down');
  const { RunStick } = await import('../public/dash3d/corner.js'); for (const edge of [32, 66, 114, 148]) { const k = new RunStick(); let n = 0, was = null; for (let i = 0; i < 200; i++) { const a = (edge + (i % 2 ? 4 : -4)) * RAD; k.read(Math.sin(a) * 45, -Math.cos(a) * 45); if (was !== null && k.a !== was) n++; was = k.a; } assert.ok(n <= 1, `flickers at ${edge}: ${n}`); }
});
test('early or late for the corner: you still take it, at once', async () => {
  for (const z of [11.9, 11.4, 10.8, 10, 9.4, 9, 8.7, 8.4]) { const s = await walk(16, 14.5, 0, 2.6, (t, s) => ({ m: 1, a: s.z < z || s.on ? (s.on = 1, -HALF) : 0 })); near(s.yaw, HALF, 0.004, 'from ' + z); near(s.z, 10, 0.95, 'in the aisle, from ' + z); assert.ok(s.x < 13, `from ${z}: x ${s.x}`); }
});
test('running dead straight never gets you stuck on a customer', () => {
  const f = new P.Folk(), you = {}; for (const p of f.list) { if (!(p.x > 3 && p.x < 28 && p.z > 1.5)) continue; for (const off of [0, 0.05, -0.05, 0.2]) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x0 = p.x - dx * 1.6 + dz * off, z0 = p.z - dz * 1.6 + dx * off; if (!M.clearLine(x0, z0, p.x + dx * 1.6, p.z + dz * 1.6, M.SOLIDS, M.YOU.r)) continue; you.x = x0; you.z = z0;
    for (let t = 0; t < 2.5; t += 1 / 60) { const ox = you.x, oz = you.z; you.x += dx * M.YOU.run / 60; you.z += dz * M.YOU.run / 60; M.collide(you, M.YOU.r); f.push(you, M.YOU.r, dx, dz); M.easeBy(you, ox, oz, dx * M.YOU.run, dz * M.YOU.run, 1 / 60); }
    assert.ok((you.x - p.x) * dx + (you.z - p.z) * dz > 0.5, `${p.id} stops you, off ${off} going ${dx},${dz}: ${((you.x - p.x) * dx + (you.z - p.z) * dz).toFixed(2)}`); } }
});

// The first-person store (public/dash3d): the map, the bully and the bad light, in plain node. Run: node --test tests/dash3d.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as M from '../public/dash3d/map.js';
import { readFileSync } from 'node:fs';
// (people.js draws with three.js at the bottom; its talk and movement at the top are plain code, so node loads only that half)
const src = readFileSync(new URL('../public/dash3d/people.js', import.meta.url), 'utf8').split('// ---- drawing ----')[0].replace("'./map.js'", `'${new URL('../public/dash3d/map.js', import.meta.url).href}'`);
const P = await import('data:text/javascript,' + encodeURIComponent(src));
const F = await import('../public/dash3d/fight.js');
const rng = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };

test('every item, register and spawn can be reached on foot', () => {
  for (let s = 1; s < 40; s++) for (const it of M.placeItems(rng(s))) {
    const p = M.findPath(M.SPAWN.x, M.SPAWN.z, it.x, it.z + 0.8); assert.ok(p.length, it.id); const e = p.at(-1);
    assert.ok(Math.hypot(e[0] - it.x, e[1] - it.z) < 1.5, `${it.id} ends ${e} from ${it.x},${it.z}`);
  }
  for (const p of M.PADS) { assert.ok(M.free(p.x, p.z)); assert.ok(M.findPath(M.SPAWN.x, M.SPAWN.z, p.x, p.z).length); }
  assert.ok(M.findPath(M.SPAWN.x, M.SPAWN.z, M.BULLY_SPAWN.x, M.INSIDE).length);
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
  const items = M.placeItems(rng(2)), g = (left, all, o) => ({ left, near: (i) => i.x, shout: true, all, rand: rng(4), ...o });
  for (const c0 of P.CAST) for (const [left, all] of [[items, false], [[items[0]], false], [[], true]]) for (const o of [{}, { shout: false }, { two: true }, { chased: true, two: true }]) for (const st of [{}, { gave: true }, { sour: 5 }]) for (const asked of [0, 1, 2]) { const c = { ...c0, ...st, asked }; const walk = (step, depth) => { assert.ok(depth < 6); const t = P.talk(c, g(left, all, o), step); assert.ok(t.say && t.say.length < 74, t.say); assert.ok(!/undefined|NaN/.test(t.say)); if (o.two) assert.ok((t.opts || []).length <= 2, 'a headset has two buttons'); for (const q of t.opts || []) { assert.ok(q.t && q.t.length < 32, q.t); walk(q.go, depth + 1); } return t; }; const t = walk('hi', 0); if (c.job && all) assert.ok(t.opts.some((q) => q.go === 'pay')); if (c.job && o.chased && !all) assert.equal(t.opts[0].go, 'help'); }
});
test('everybody has something for you: ask, answer right in time, and it is yours, once', () => {
  const g = { left: M.placeItems(rng(2)), near: (i) => i.x, shout: true, all: false, rand: rng(9) }, gifts = new Set();
  for (const c of P.CAST) { const hi = P.talk(c, g); assert.ok(hi.opts.some((o) => o.go === 'quiz'), c.id); for (let n = 0; n < c.quiz.length; n++) { const q = P.talk({ ...c, asked: n }, g, 'quiz'); assert.ok(q.clock >= 5); assert.equal(q.opts.length, 3); assert.equal(q.opts.filter((o) => o.go === 'right').length, 1); assert.equal(q.opts.find((o) => o.go === 'right').t, c.quiz[n][1]); assert.equal(new Set(q.opts.map((o) => o.t)).size, 3); }
    const r = P.talk(c, g, 'right'); assert.equal(r.act, 'gift'); assert.ok(F.GIFTS[r.gift], r.gift); gifts.add(r.gift); assert.ok(!P.talk({ ...c, gave: true }, g).opts.some((o) => o.go === 'quiz'), 'only once'); assert.ok(!P.talk({ ...c, sour: 3 }, g).opts.some((o) => o.go === 'quiz'), 'not right after a wrong answer'); assert.equal(P.talk(c, g, 'slow').act, 'miss'); }
  assert.equal(gifts.size, 8, 'eight people, eight things');
  // the answers are true of the store
  const f = (id) => M.FIXTURES.find((q) => q.id === id), right = (id, n) => P.CAST.find((c) => c.id === id).quiz[n][1]; assert.equal(f('snack').name, right('unc', 0)); assert.equal(f('snack').header.toUpperCase(), right('unc', 1)); assert.equal(f('juice').header.toUpperCase(), right('nia', 1)); assert.equal(M.ITEMS.length, 7); assert.equal(M.ITEMS.reduce((a, b) => (b.pts > a.pts ? b : a)).id, right('cole', 1)); assert.ok(M.PROPS.wet.z > f('bread').z1 && M.PROPS.wet.z < f('juice').z0); const m = P.CAST.find((c) => c.id === 'marcus').walk[0]; assert.ok(m[1] > f('meat').z1 && m[1] < f('house').z0);
});
test('his circle: outside it he leaves you alone, inside it he comes, and far enough away he quits', () => {
  const B = M.BULLY, step = (b, you, n = 1) => { for (let i = 0; i < n; i++) b.step(1 / 60, you, 0); };
  const mk = (x, z) => { const b = new M.Bully(rng(3)); b.mode = 'hunt'; b.t = 99; b.x = x; b.z = z; return b; };
  let b = mk(16, 14); step(b, { x: 16, z: 14 + B.circle + 0.4, speed: 4.2 }); assert.equal(b.mode, 'hunt', 'running in plain sight, just outside');
  b = mk(16, 14); step(b, { x: 16, z: 14 + B.circle - 0.4, speed: 0 }); assert.equal(b.mode, 'chase', 'in plain sight, just inside');
  b = mk(8, 6.2); step(b, { x: 8, z: 10, speed: 2.3 }); assert.equal(b.mode, 'hunt', 'sneaking behind a shelf'); step(b, { x: 8, z: 10, speed: 4.2 }); assert.equal(b.mode, 'chase', 'running behind a shelf');
  b = mk(16, 14); step(b, { x: 16, z: 14 + B.circle - 0.5, speed: 0 }); assert.equal(b.mode, 'chase'); step(b, { x: 16, z: 14 + B.lose + 0.5, speed: 4.2 }); assert.equal(b.mode, 'hunt'); assert.ok(b.quit);
});
test('the bucket and the wet sign leave every place on the bread shelf open', () => { for (const k of M.SLOTS) { const x = M.L0 + (M.L1 - M.L0) * k; assert.ok(Math.abs(x - M.PROPS.bucket.x) > 1.2, x + ''); } });
test('the food glow swells slowly and softly, never a flash', async () => {
  const src = readFileSync(new URL('../public/dash3d/glow.js', import.meta.url), 'utf8'); const hz = +src.match(/swell: ([\d.]+)/)[1], amp = +src.match(/0\.9 \+ ([\d.]+) \* Math\.sin/)[1]; assert.ok(hz <= 0.5 && amp <= 0.1);
});
test('moving is not a struggle: corners let you round, walls let you slide, and you still never end up in a shelf', () => {
  const go = (x, z, vx, vz, sec) => { const p = { x, z }, dt = 1 / 60; for (let t = 0; t < sec; t += dt) { const ox = p.x, oz = p.z; p.x += vx * dt; p.z += vz * dt; M.collide(p, M.YOU.r); M.easeBy(p, ox, oz, vx, vz, dt); for (const b of M.SOLIDS) assert.ok(!(p.x > b.x0 + 0.01 && p.x < b.x1 - 0.01 && p.z > b.z0 + 0.01 && p.z < b.z1 - 0.01), b.id); } return p; };
  for (const off of [-0.1, 0.05, 0.2]) { const f = M.FIXTURES.find((q) => q.id === 'juice'), p = go(15.8, f.z0 + off, -4.25, 0, 2); assert.ok(p.x < 13, `clips the corner by ${off}: got to ${p.x}`); }
  const f = M.FIXTURES.find((q) => q.id === 'juice'), a = Math.PI / 4, q = go(5, f.z1 + M.YOU.r, 4.25 * Math.cos(a), -4.25 * Math.sin(a), 1); assert.ok(q.x - 5 > 3.2, 'slide ' + (q.x - 5)); for (const x of [9.5, f.x1 - 0.35, f.x1 - 0.6]) { const head = go(x, f.z1 + 1, 0, -4.25, 1.5); assert.ok(Math.abs(head.x - x) < 0.01, `straight into a shelf stays put, even near its end: ${x} went to ${head.x}`); }
  const r = rng(9), p = { x: 16, z: 20 }; let an = 0; for (let i = 0; i < 40000; i++) { if (i % 30 === 0) an = r() * 6.283; const ox = p.x, oz = p.z, vx = Math.cos(an) * 4.25, vz = Math.sin(an) * 4.25; p.x += vx / 60; p.z += vz / 60; M.collide(p, M.YOU.r); M.easeBy(p, ox, oz, vx, vz, 1 / 60); assert.ok(Math.hypot(p.x - ox, p.z - oz) < 0.08); for (const b of M.SOLIDS) assert.ok(!(p.x > b.x0 + 0.01 && p.x < b.x1 - 0.01 && p.z > b.z0 + 0.01 && p.z < b.z1 - 0.01)); }
});
// the two hands (stick.js)
const { MoveStick, landing, LookDrag, TurnHand, LOOK, MOVE, TURN } = await import('../public/dash3d/stick.js'), RAD = Math.PI / 180;
const SEEN = [[0, 'ahead'], [45, 'ahead-right'], [90, 'right'], [135, 'back-right'], [180, 'back'], [-135, 'back-left'], [-90, 'left'], [-45, 'ahead-left']];
test('moving never looks: nothing in the game turns the view but a finger, a key, a controller, a mouse, or somebody you talk to', () => {
  const src = readFileSync(new URL('../public/dash3d/main.js', import.meta.url), 'utf8'), sets = [...src.matchAll(/S\.yaw\s*[-+]?=(?!=)[^;]*/g)].map((m) => m[0].trim()).sort();
  assert.deepEqual(sets, ['S.yaw += q * e', 'S.yaw -= dx * k', 'S.yaw -= rate.x * dt', 'S.yaw = hand.yaw'], 'a new line turns the view: is that a hand on the look control?'); assert.ok(!/corner\.js|new Corner/.test(src), 'the view that turned itself is gone');
  const steer = src.slice(src.indexOf('function steer(dt)'), src.indexOf('function gamepad()')); assert.ok(!/stick|speed\b.*pitch|S\.you/.test(steer), 'turning does not know that you are moving');
  const h = new TurnHand(); for (let i = 0; i < 300; i++) { h.go(i % 50 < 40); h.step(1 / 60); assert.equal(h.yaw, 0); assert.equal(h.pitch, TURN.level); }
});
test('looking is one for one: the same finger travel is the same turn, fast or slow, and it stops with the finger', () => {
  const swipe = (n, px) => { const l = new LookDrag(); l.drag(0.5, 0); let y = 0; for (let i = 0; i < n; i++) y += l.drag(px / n, 0).yaw; return y; }; for (const n of [4, 12, 60]) assert.ok(Math.abs(swipe(n, 120) + 120 * LOOK.px) < 1e-9, n + ' steps'); assert.ok(Math.abs(swipe(10, -120) - 120 * LOOK.px) < 1e-9, 'and back the other way');
  const deg = 137 * LOOK.px / RAD; assert.ok(deg > 85 && deg < 95, 'a quarter turn is one swipe: ' + deg); const l = new LookDrag(); assert.deepEqual(l.drag(0, 0), { yaw: 0, pitch: 0 }); assert.ok(Math.abs(new LookDrag().drag(14, 0).yaw) <= LOOK.first * LOOK.px + 1e-12, 'no jump when a drag begins');
});
test('a sideways swipe with a thumb\'s natural arc stays level; a real up or down swipe tilts', () => {
  const l = new LookDrag(); let p = 0, y = 0; for (let i = 0; i < 30; i++) { const a = -0.35 + i / 30 * 0.7, o = l.drag(Math.cos(a) * 5, Math.sin(a) * 5); p += o.pitch; y += o.yaw; } assert.ok(Math.abs(p) < 0.02, 'tilted ' + p / RAD); assert.ok(y < -1.4); const u = new LookDrag(); let q = 0; for (let i = 0; i < 20; i++) q += u.drag(0.6, -5).pitch; assert.ok(q > 0.6, 'looks up ' + q);
});
// a real thumb: leans, wobbles and shakes. px from where it landed, 60 readings a second
const thumbRun = async (lean, sec = 6, reach = 48, seed = 5) => { const r = rng(seed), k = new MoveStick(), out = []; let jx = 0, jy = 0; for (let t = 0; t < sec; t += 1 / 60) { jx += (r() - 0.5) * 4 - jx * 0.1; jy += (r() - 0.5) * 4 - jy * 0.1; const g = Math.min(1, t / 0.12), a = lean + Math.min(0.17, 10 / reach) * Math.sin(t * 2.1);   // a thumb wanders in millimetres, about 2 either way
     k.read(Math.sin(a) * reach * g + jx, -Math.cos(a) * reach * g + jy, 1 / 60); out.push({ t, a: k.a, m: k.m }); } return out; };
test('a leaning, shaking thumb still runs dead straight at full speed, near or far out', async () => {
  for (const lean of [-0.38, -0.2, 0, 0.2, 0.38]) for (const reach of [38, 48, 110]) for (const seed of [1, 2, 3]) { const o = await thumbRun(lean, 6, reach, seed), on = o.filter((q) => q.t > 0.15); assert.ok(on.every((q) => q.m === 1), `lean ${lean} reach ${reach}: dropped out of the run`); const off = on.filter((q) => q.a).length / on.length; assert.ok(off < 0.02, `lean ${lean} reach ${reach} seed ${seed}: crooked ${(off * 100).toFixed(1)}% of the time`); }
});
const stickGo = async (pts) => { const k = new MoveStick(), r = []; let [x, y] = [0, 0]; for (const [tx, ty] of pts) { const x0 = x, y0 = y; for (let i = 1; i <= 8; i++) { x = x0 + (tx - x0) * i / 8; y = y0 + (ty - y0) * i / 8; k.read(x, y); } r.push(k.m ? Math.round(k.a / RAD) : null); } return r; };
test('the stick: 8 clean directions from the middle and round the rim, never two at once, never flickering', async () => {
  for (const [deg] of SEEN) for (const off of deg % 90 ? [0, Math.abs(deg) < 90 ? 12 * Math.sign(deg) : 0] : [-12, 0, 12]) for (const r of [20, 60]) { const a = (deg + off) * RAD; assert.deepEqual(await stickGo([[Math.sin(a) * r, -Math.cos(a) * r]]), [deg === -180 ? 180 : deg], `${deg} off by ${off} at ${r}`); }
  assert.deepEqual(await stickGo(SEEN.map(([d]) => [Math.sin(d * RAD) * 45, -Math.cos(d * RAD) * 45])), SEEN.map(([d]) => d), 'round the rim');
  assert.deepEqual(await stickGo([[0, -100], [-50, -80], [-90, -60]]), [0, -45, -90], 'far out a short slide is enough'); assert.deepEqual(await stickGo([[0, -100], [0, -40], [0, -15]]), [0, 0, 0], 'easing off is never the other way'); assert.deepEqual(await stickGo([[0, -100], [0, -3]]), [0, null], 'back where it landed = stop'); assert.deepEqual(await stickGo([[0, -60], [0, 40]]), [0, 180], 'up to down');
  for (const edge of [34, 66, 114, 148]) { const k = new MoveStick(); let n = 0, was = null; for (let i = 0; i < 200; i++) { const a = (edge + (i % 2 ? 4 : -4)) * RAD; k.read(Math.sin(a) * 45, -Math.cos(a) * 45); if (was !== null && k.a !== was) n++; was = k.a; } assert.ok(n <= 1, `flickers at ${edge}: ${n}`); }
});
test('running dead straight never gets you stuck on a customer', () => {
  const f = new P.Folk(), you = {}; for (const p of f.list) { if (!(p.x > 3 && p.x < 28 && p.z > 1.5)) continue; for (const off of [0, 0.05, -0.05, 0.2]) for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const x0 = p.x - dx * 1.6 + dz * off, z0 = p.z - dz * 1.6 + dx * off; if (!M.clearLine(x0, z0, p.x + dx * 1.6, p.z + dz * 1.6, M.SOLIDS, M.YOU.r)) continue; you.x = x0; you.z = z0;
    for (let t = 0; t < 2.5; t += 1 / 60) { const ox = you.x, oz = you.z; you.x += dx * M.YOU.run / 60; you.z += dz * M.YOU.run / 60; M.collide(you, M.YOU.r); f.push(you, M.YOU.r, dx, dz); M.easeBy(you, ox, oz, dx * M.YOU.run, dz * M.YOU.run, 1 / 60); }
    assert.ok((you.x - p.x) * dx + (you.z - p.z) * dz > 0.5, `${p.id} stops you, off ${off} going ${dx},${dz}: ${((you.x - p.x) * dx + (you.z - p.z) * dz).toFixed(2)}`); } }
});
// ---- the hard turn (TurnHand) and the corner it takes (cornerAt) ----
const Q4 = Math.PI / 2;
/** one swipe: px sideways (+ right) in sec, 60 readings a second, with a thumb's arc. returns the turns it made and how long until the view was square */
const swipeRun = (h, px, sec, { going = true, arc = 0.25, t0 = 0, lift = true } = {}) => { let t = t0, turns = 0, first = null, square = null; h.go(going); h.start(t); const n = Math.max(2, Math.round(sec * 60)); for (let i = 0; i < n; i++) { t += 1 / 60; const o = h.drag(px / n, Math.abs(px) / n * arc * (i < n / 2 ? -1 : 1), t, going); if (o) { turns += o; first ??= t - t0; } h.step(1 / 60); if (first !== null && square === null && h.yaw === h.way) square = t - t0 - first; } if (lift) { const o = h.lift(); if (o) { turns += o; first ??= t - t0; } } for (let i = 0; i < 60; i++) { t += 1 / 60; h.step(1 / 60); if (first !== null && square === null && h.yaw === h.way) square = t - t0 - first; } return { turns, first, square, t }; };
test('running, a swipe is one hard quarter turn: square to the aisles, quick, level, whatever the size of the swipe', () => {
  for (const dir of [1, -1]) for (const [px, sec] of [[30, 0.17], [31, 0.17], [41, 0.18], [58, 0.27], [85, 0.48], [60, 0.2], [120, 0.25], [180, 0.3], [70, 0.7], [30, 0.6], [45, 0.9], [25, 0.4]]) { const h = new TurnHand(); h.pitch = -0.3; const r = swipeRun(h, px * dir, sec); assert.equal(r.turns, dir, `${px} px in ${sec} s made ${r.turns} turns`); assert.ok(Math.abs(h.yaw + dir * Q4) < 1e-9, 'square: ' + h.yaw / RAD); assert.ok(r.square <= TURN.time + 0.02, 'takes ' + r.square); assert.ok(Math.abs(h.pitch - TURN.level) < 1e-9, 'level'); if (sec < 0.3) assert.ok(r.first <= 0.17, `${px} px: goes after ${r.first} s`); }
  const h = new TurnHand(); swipeRun(h, 60, 0.2); swipeRun(h, 60, 0.2, { t0: 2 }); assert.ok(Math.abs(Math.abs(h.yaw) - Math.PI) < 1e-9, 'two swipes turn you round');
});
test('a small wobble, a tap or a resting thumb never turns you, and it always comes back square', () => {
  for (const [px, sec] of [[8, 0.05], [12, 0.2], [15, 0.3], [30, 3], [0.1, 1]]) { const h = new TurnHand(), r = swipeRun(h, px, sec); assert.equal(r.turns, 0, `${px} px in ${sec} s`); assert.equal(h.yaw, 0); }
  const h = new TurnHand(); h.go(true); h.start(0); let m = 0; for (let i = 1; i < 30; i++) { h.drag(0.3, 0, i / 60, true); h.step(1 / 60); m = Math.max(m, Math.abs(h.yaw)); assert.equal(h.way, 0, 'you run straight on while you glance'); } assert.ok(m <= TURN.glance);
  const u = new TurnHand(); u.go(true); u.start(0); let n = 0; for (let i = 1; i < 20; i++) n += Math.abs(u.drag(i % 2 ? 1 : 0, -6, i / 60, true)); assert.equal(n, 0, 'an up swipe is not a turn');
});
test('a thumb that never leaves the glass: its way back is not a turn, the next swipe the same way is', () => {
  const h = new TurnHand(); let t = 0; const go = (px, sec) => { let k = 0; const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { t += 1 / 60; k += h.drag(px / n, 0, t, true); h.step(1 / 60); } return k; }; h.go(true); h.start(0); assert.equal(go(60, 0.2), 1); assert.equal(go(-60, 0.2), 0, 'the way back'); assert.equal(go(60, 0.2), 1, 'again'); assert.equal(go(0, 0.6), 0); assert.equal(go(-60, 0.2), -1, 'a rest, then the other way');
});
test('standing still you look around freely, and you let go square; running off from a look is square too', () => {
  const look = (list, going) => { const h = new TurnHand(); h.start(0); let t = 0; for (const [px, sec] of list) { const n = Math.round(sec * 60); for (let i = 0; i < n; i++) { t += 1 / 60; assert.equal(h.drag(px / n, 0, t, false), 0); h.step(1 / 60); } } const held = -h.yaw / RAD; if (going) h.go(true); else h.lift(); for (let i = 0; i < 40; i++) h.step(1 / 60); return [held, Math.round(-h.yaw / RAD) + 0]; };
  let r = look([[70, 1]]); assert.ok(Math.abs(r[0] - 70 * LOOK.px / RAD) < 4, 'one for one: ' + r[0]); assert.equal(r[1], 90); assert.equal(look([[40, 0.15]])[1], 90, 'a flick'); assert.equal(look([[12, 0.3]])[1], 0, 'a peek'); assert.equal(look([[-150, 1]])[1], -90, 'a bit past square comes back to it'); assert.equal(look([[270, 2]])[1], 180); assert.equal(look([[70, 1], [-45, 0.6]])[1], 0, 'looked and came back'); assert.equal(look([[70, 1]], true)[1], 90, 'and running');
});
test('somebody you talk to can have your eyes; afterwards you are square again, the way you faced', () => {
  const h = new TurnHand(); h.set(Math.PI); assert.ok(!h.moved(Math.PI, TURN.level)); h.adopt(Math.PI + 0.6, -0.06, true); for (let i = 0; i < 30; i++) h.step(1 / 60, 1, true); assert.equal(h.yaw, Math.PI + 0.6); for (let i = 0; i < 40; i++) h.step(1 / 60); assert.equal(h.yaw, Math.PI);
});
/** runs the real walls: ahead from (x, z) facing `yaw`, one swipe after `at` metres, then on. the same steps as tick() in main.js */
const corner = (x, z, yaw, dir, at, sec = 2) => {
  const you = { x, z }, dt = 1 / 60, sp = M.YOU.run, F = (a) => [-Math.sin(a), -Math.cos(a)]; let a = yaw, [vx, vz] = F(a).map((v) => v * sp), c = null, done = 0, slow = 0, t = 0, dist = 0;
  for (; t < at / sp + sec; t += dt) {
    if (!done && dist >= at) { done = 1; const f = F(a); a -= dir * Q4; const n = F(a), s = M.cornerAt(you.x, you.z, f[0], f[1], n[0], n[1]); if (s) c = { x: f[0] * Math.sign(s), z: f[1] * Math.sign(s), left: Math.abs(s) }; else [vx, vz] = [-vz * dir, vx * dir]; }
    let [tx, tz] = F(a).map((v) => v * sp); if (c) { const v = Math.min(sp, c.left / dt); tx = vx = c.x * v + F(a)[0] * (sp - v); tz = vz = c.z * v + F(a)[1] * (sp - v); } const k = 1 - Math.exp(-dt * 22); vx += (tx - vx) * k; vz += (tz - vz) * k; const ox = you.x, oz = you.z; you.x += vx * dt; you.z += vz * dt; M.collide(you, M.YOU.r); M.easeBy(you, ox, oz, tx, tz, dt); const went = Math.hypot(you.x - ox, you.z - oz); dist += went; if (done && went < sp * dt * 0.5) slow += dt;
    if (c) { c.left -= (you.x - ox) * c.x + (you.z - oz) * c.z; if (c.left < 0.02) { c = null; [vx, vz] = F(a).map((v) => v * sp); } }
    for (const b of M.SOLIDS) assert.ok(!(you.x > b.x0 + 0.01 && you.x < b.x1 - 0.01 && you.z > b.z0 + 0.01 && you.z < b.z1 - 0.01), 'inside ' + b.id);
  }
  return { ...you, slow };
};
test('every swipe out of the main aisle goes into an aisle at full speed, however early or late it comes', () => {
  let n = 0, worst = 0; for (const x of [15.4, 16, 16.6]) for (let at = 1; at < 17; at += 0.1) { const r = corner(x, 22.6, 0, -1, at); n++; worst = Math.max(worst, r.slow); assert.ok(r.x < 10.5, `swiped left at z ${(22.6 - at).toFixed(1)} from x ${x}: only got to x ${r.x.toFixed(1)}, z ${r.z.toFixed(1)}`); }
  for (const x of [15.4, 16, 16.6]) for (let at = 0.2; at < 7; at += 0.1) { const r = corner(x, 23.4, 0, 1, at); assert.ok(r.x > 21, `right at z ${(23.4 - at).toFixed(1)}: x ${r.x.toFixed(1)}`); }
  assert.ok(worst < 0.1, `stood still for ${worst.toFixed(2)} s in a corner`); console.log(`  ${n} left turns, longest stop ${worst.toFixed(2)} s`);
});
test('coming out of an aisle, a swipe either way takes you up or down the walkway', () => {
  for (const z of [6.2, 10, 13.8, 17.6, 21.4]) for (const dz of [-0.4, 0, 0.4]) for (const dir of [1, -1]) for (let at = 10.0; at < 12.6; at += 0.1) { const r = corner(4.2, z + dz, -Q4, dir, at, 1.2); assert.ok((r.z - z) * dir > 2.2, `east out of z ${z + dz}, swipe ${dir} at x ${(4.2 + at).toFixed(1)}: ended ${r.x.toFixed(1)},${r.z.toFixed(1)}`); }
});
test('turning to face a shelf or a register never carries you away from it', () => {
  for (const it of M.placeItems(rng(4))) for (const f of [[1, 0], [-1, 0]]) assert.equal(M.cornerAt(it.x, it.z + 1.0, f[0], f[1], 0, -1), 0, it.id);
  for (const p of M.PADS) for (const x of [15.4, 16, 16.8]) for (const d of [1, -1]) for (const o of [-0.5, 0, 0.5]) assert.equal(M.cornerAt(x, p.z + o, 0, d, 1, 0), 0, 'register at ' + p.z);
});
test('the left stick is a key: landing on a side of the ring is flat out that way at once, the middle waits, and there is one firm step between off and flat out', () => {
  for (const [deg] of SEEN) for (const r of [26, 45, 80]) for (const off of [-15, 0, 15]) { const a = (deg + off) * RAD, [mx, my] = landing(Math.sin(a) * r, -Math.cos(a) * r), k = new MoveStick().read(-mx, -my); assert.equal(k.m, 1, `landing ${deg} at ${r}`); assert.equal(Math.round(k.a / RAD), deg); }
  assert.deepEqual(landing(10, -15), [0, 0]); const up = landing(0, -40), k = new MoveStick(); k.read(-up[0], -up[1]); k.read(-up[0] - 34, -up[1]); assert.equal(Math.round(k.a / RAD), -45); k.read(-up[0] - 60, -up[1] + 8); assert.equal(Math.round(k.a / RAD), -90, 'and a slide from there still changes direction');
  const s = new MoveStick(), seen = []; for (let d = 0; d <= 60; d++) { s.read(0, -d); if (seen.at(-1) !== s.m) seen.push(s.m); } assert.deepEqual(seen, [0, 0.5, 1]); assert.equal(new MoveStick().read(0, -MOVE.run - 0.5).m, 1, 'flat out after 12 px'); let n = 0; for (let i = 0; i < 100; i++) { const m = s.m; s.read(0, i % 2 ? -10 : -14); if (s.m !== m) n++; } assert.equal(n, 0, 'a thumb near the edge never drops in and out of the run');
});
test('he does not know where you are: outside his circle he walks the store, and standing with somebody he passes you by', () => {
  const src = readFileSync(new URL('../public/dash3d/map.js', import.meta.url), 'utf8'), hunt = src.slice(src.indexOf("if (this.mode === 'hunt' && !this.path.length)"), src.indexOf('let left = sp * dt')); assert.ok(!/you\./.test(hunt), 'his walks are aimed at you'); assert.ok(M.BULLY.circle <= 4.5 && M.BULLY.lose <= 7);
  const mk = (z) => { const b = new M.Bully(rng(3)); b.mode = 'hunt'; b.t = 99; b.x = 16; b.z = z; return b; }, near = (gap, talking, n = 40) => { const b = mk(14); for (let i = 0; i < n; i++) { b.x = 16; b.z = 14; b.step(1 / 60, { x: 16, z: 14 + gap, speed: 0, talking }, 0); } return b; };
  assert.equal(near(3.2, false).mode, 'chase'); let b = mk(14); b.ring = M.BULLY.talk; for (let i = 0; i < 40; i++) { b.x = 16; b.z = 14; b.step(1 / 60, { x: 16, z: 17.2, speed: 0, talking: true }, 0); } assert.equal(b.mode, 'hunt', 'talking, 3.2 m away'); b.z = 15.4; b.step(1 / 60, { x: 16, z: 17.2, speed: 0, talking: true }, 0); assert.equal(b.mode, 'chase', 'right on top of you');
  b = mk(14); b.mode = 'chase'; b.step(1 / 60, { x: 16, z: 18, speed: 0, talking: true }, 0); assert.equal(b.mode, 'chase', 'talking does not shake him off');
});
// ---- fighting back ----
const you0 = { x: 16, z: 20 }, him0 = (z, x = 16) => ({ x, z });
test('the light only works on him in front of you, close enough, with nothing in between; it uses up, and charges again', () => {
  const f = new F.Fight(), aim = (h, open = true) => f.aim(you0, h, 0, -1, open);
  for (const [h, open, good] of [[him0(16), true, true], [him0(16), false, false], [him0(11), true, false], [him0(23), true, false], [him0(20, 13), true, false], [him0(17, 18), true, true]]) assert.equal(aim(h, open).good, good, JSON.stringify(h));
  assert.ok(f.use(aim(him0(23))).no); assert.equal(f.charge, 1, 'a miss costs nothing'); assert.ok(f.use(aim(him0(16)), false).no, 'not before he is in the store'); assert.equal(f.use(aim(him0(16))).did, 'blind'); assert.equal(f.charge, 0); assert.ok(f.use(aim(him0(16))).no); assert.ok(!f.armed);
  let t = 0; while (f.charge < 1 && t < 60) { f.step(1 / 60); t += 1 / 60; } assert.ok(Math.abs(t - F.LIGHT.cool) < 0.1, 'charges in ' + t); assert.ok(f.ready); f.give('battery'); f.use(aim(him0(16))); t = 0; while (f.charge < 1) { f.step(1 / 60); t += 1 / 60; } assert.ok(Math.abs(t - F.LIGHT.fresh) < 0.1);
});
test('the beam is one soft swell: never on again within seconds, so never a flash', () => { assert.ok(F.LIGHT.beam >= 1 && F.LIGHT.fresh > 5); const src = readFileSync(new URL('../public/dash3d/main.js', import.meta.url), 'utf8'); assert.match(src, /uFlash\.value \+= \(\(S\.flash \? 1 : 0\) - U\.uFlash\.value\) \* Math\.min\(1, dt \* 8\)/); });
test('your pocket comes first, newest first, and each thing does what it says', () => {
  const f = new F.Fight(), near = f.aim(you0, him0(17), 0, -1), away = f.aim(you0, him0(25), 0, -1); f.give('sauce'); f.give('soap'); assert.equal(f.label, 'DISH SOAP'); assert.equal(f.use(away).did, 'soap'); assert.equal(f.label, 'HOT SAUCE'); assert.ok(f.use(away).no); assert.equal(f.use(near).did, 'sauce'); assert.equal(f.label, 'BLIND HIM');
  f.give('prayer'); f.use(away); assert.equal(f.safe, F.GIFTS.prayer.sec); f.give('drink'); f.use(away); assert.ok(f.fast > 0); for (let i = 0; i < 60 * 9; i++) f.step(1 / 60); assert.equal(f.safe + f.fast, 0); f.puddles.push({ x: 10, z: 10, t: 5 }); assert.ok(!f.slip({ x: 12, z: 10 })); assert.ok(f.slip({ x: 10.4, z: 10.2 })); assert.ok(!f.slip({ x: 10.4, z: 10.2 }), 'one slip a pool');
  f.reset(); f.charge = 0.2; f.grip = 1; f.pocket = ['chicken']; const r = f.use(f.aim(you0, him0(20.6), 0, -1)); assert.ok(r.did === 'chicken' && r.held && f.grip === 0, 'when he has you, anything you hold works');
});
test('what you did to him holds him, then he has to find you again; and nobody is standing at the doors before he comes in', () => {
  const b = new M.Bully(rng(3)), far = { x: 5, z: 6, speed: 0 }; let t = 0; while (b.mode === 'wait') { assert.ok(b.z > M.D, 'he waits outside'); b.step(1 / 60, far, 0); t += 1 / 60; assert.ok(t < 20); } assert.ok(t >= M.BULLY.wait - 0.1); while (b.mode === 'enter') { assert.equal(b.step(1 / 60, { x: 16, z: 22, speed: 0 }, 0), null); } assert.ok(b.z <= M.INSIDE + 0.01 && M.free(b.x, b.z));
  const c = new M.Bully(rng(3)), by = { x: 16, z: 26, speed: 0 }; t = 0; while (c.mode === 'wait') { c.step(1 / 60, by, 0); t += 1 / 60; } assert.ok(t > M.BULLY.wait + 8, 'a little longer if you hang about by the doors');
  b.mode = 'chase'; b.last = { x: 16, z: 20 }; b.x = 16; b.z = 18; const you = { x: 16, z: 20.5, speed: 0 }; b.hit('blind', 4); for (let i = 0; i < 60 * 3.9; i++) { assert.equal(b.step(1 / 60, you, 3), null); assert.ok(Math.hypot(b.x - 16, b.z - 18) < 0.01, 'he stays put'); } for (let i = 0; i < 10; i++) b.step(1 / 60, you, 3); assert.equal(b.mode, 'hunt', 'and he has lost you'); assert.ok(!b.hurt && b.blank > 1);
  b.mode = 'chase'; b.page(1.2, 2.3, 14); const d0 = Math.hypot(b.x - 1.2, b.z - 2.3); for (let i = 0; i < 60 * 5; i++) b.step(1 / 60, { x: b.x + 2.5, z: b.z, speed: 0 }, 0); assert.equal(b.mode, 'hunt'); assert.ok(Math.hypot(b.x - 1.2, b.z - 2.3) < d0 - 5, 'on his way');
});
test('secrets are kept, once each', () => {
  const m = {}, box = { getItem: (k) => m[k] ?? null, setItem: (k, v) => { m[k] = v; } }, s = new F.Secrets(box); assert.equal(s.unlock('beams')[1], 'HIGH BEAMS'); assert.equal(s.unlock('beams'), null); assert.equal(s.unlock('nope'), null); assert.equal(new F.Secrets(box).count, `1 OF ${F.SECRETS.length}`); assert.equal(new Set(F.SECRETS.map((q) => q[0])).size, 12); assert.equal(new F.Secrets({ getItem: () => '{bad' }).have.size, 0); const src = readFileSync(new URL('../public/dash3d/main.js', import.meta.url), 'utf8'); for (const [id] of F.SECRETS) assert.ok(src.includes(`unlock('${id}')`), id + ' can never be earned');
});

test('the eight-step look: on for everybody, the first look still there, slow drip', () => {
  const src = readFileSync(new URL('../public/dash3d/look.js', import.meta.url), 'utf8'), post = readFileSync(new URL('../public/dash3d/post.js', import.meta.url), 'utf8');
  assert.ok(src.includes("on: Q.get('look') !== 'first'"), 'the owner picked it for everybody (Dec 27 2026); ?look=first is the way back');
  assert.ok(+src.match(/every: ([\d.]+)/)[1] >= 2, 'one drip every two seconds or slower (No flashing)');
  assert.ok(!/Math\.random/.test(src + post)); assert.ok(+src.match(/haze: ([\d.]+)/)[1] < 0.01, 'more haze than this washes the colours out');
  const gl = Object.fromEntries([...src.match(/GLOSS = \{([^}]*)\}/)[1].matchAll(/(\w+): (\d+)/g)].map((m) => [m[1], +m[2]])); for (const k of ['jug', 'carton', 'box', 'flat']) assert.ok(gl[k] < 3, k + ' has flat cardboard sides: a sheen there looks like chalk'); assert.ok(gl.bottle > 6 && gl.can > 6);
});

test("sound: the 3D game's own, and the overhead game's fast tune only while he is after you", async () => {
  const { CHASE, chaseStep } = await import('../public/dash3d/overhead-sound.js'), csd = readFileSync(new URL('../standalone/csd.js', import.meta.url), 'utf8'), main = readFileSync(new URL('../public/dash3d/main.js', import.meta.url), 'utf8');
  assert.deepEqual(CHASE.notes, JSON.parse(csd.match(/BASS_HOT=(\[[^\]]*\])/)[1])); assert.equal(CHASE.root, +csd.match(/ROOT=(\d+)/)[1]); assert.equal(Math.round(CHASE.step * 1000), +csd.match(/\},(\d+)\);\n\}\n\n\/\* -+ leaderboard/)[1]);
  const l = []; chaseStep((...a) => l.push(a), 0); assert.equal(l.length, 2); chaseStep((...a) => l.push(a), 1); assert.equal(l.length, 3);
  assert.ok(main.includes("S.state === 'play' && S.bully.mode === 'chase' && !S.bully.hurt")); assert.equal((main.match(/snd\.music\(after\(\)\)/g) || []).length, 2); assert.ok(!main.includes('snd.fx'), 'no other overhead sound (owner had them taken out again)'); for (const k of ['grab', 'heart', 'spotted', 'door', 'win', 'lose']) assert.ok(main.includes('snd.' + k), k);
});

test('a knock-down is a fall, not a plank: he lands in under half a second, bounces, settles, and is on his feet when he may chase again', async () => {
  const { Flop, FLAT } = await import('../public/dash3d/flop.js');
  for (const fps of [20, 60, 144]) {
    const f = new Flop(), sec = 5; let left = sec, hit = 0, worst = 0, peakArm = 0; for (let i = 0; i < sec * fps; i++) { f.step(1 / fps, 'down', left); left -= 1 / fps; if (f.thud && !hit) hit = i / fps; for (const k in f.a) worst = Math.max(worst, Math.abs(f.a[k].x)); peakArm = Math.min(peakArm, f.a.armL.x); if (i === 2 * fps) assert.ok(Math.abs(f.tilt - FLAT) < 1e-6, 'flat on his back after two seconds'); }
    assert.ok(hit > 0.3 && hit < 0.5, `lands with the thud: ${hit}`); assert.ok(peakArm < -1, 'his arms are thrown'); assert.ok(worst <= 2.7, 'no joint past where joints go'); assert.ok(f.tilt < 0.02, `up again: ${f.tilt}`);
    for (let i = 0; i < 3 * fps; i++) f.step(1 / fps, null, 0); assert.ok(f.still && f.tilt === 0, 'and then nothing of it is left');
  }
  const p = new Flop(); p.step(1 / 60, 'push', 2); for (let i = 0; i < 4; i++) p.step(1 / 60, 'push', 2); assert.ok(p.a.chest.x < -0.05 && p.tilt === 0, 'a shove rocks him, it does not floor him');
});

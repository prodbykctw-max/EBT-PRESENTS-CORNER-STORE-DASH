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

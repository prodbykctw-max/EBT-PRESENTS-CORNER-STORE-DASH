// The store's adaptive resolution on a slow phone, simulated: no change in a run's first 5 s, then the pixel ratio only steps down,
// with at most one step back, however long the run lasts (each change re-makes the render targets).  node tools-store3d/adapt.test.mjs
globalThis.location = { search: '' };
const { Store3D } = await import('../public/store3d/store3d.js');
function sim(frameMs, seconds, helps) {
  let pr = 1.5, changes = [], ao = true;
  const me = { renderer: { getPixelRatio: () => pr, setPixelRatio: (p) => { pr = p; } }, look: { get aoActive() { return ao; }, setAO: (o) => { ao = o; } }, view: { w: 393, h: 852 }, resize: () => changes.push(pr) };
  let t = 1000; Store3D.prototype.adaptRes.call(me, 0);
  for (; t < 1000 + seconds * 1000;) { const ms = helps ? frameMs * (pr / 1.5) ** 2 * (ao ? 1 : 0.95) : frameMs; t += ms; Store3D.prototype.adaptRes.call(me, t); }
  return { pr, ao, changes, firstAt: null };
}
let fail = 0; const ok = (n, c, v) => { console.log(c ? 'PASS' : 'FAIL', n, v ?? ''); if (!c) fail++; };
// nothing in the first 5 s even at 20 fps
{ const r = sim(50, 4.9, true); ok('no change in the first 5 s of a run', r.changes.length === 0 && r.ao, JSON.stringify(r)); }
// slow phone where lowering helps: steps down to 1.0 and stays, over 3 minutes
{ const r = sim(50, 180, true); ok('a slow phone steps down and stays down', r.pr === 1 && r.changes.every((p, i) => i === 0 || p <= r.changes[i - 1]), JSON.stringify(r.changes)); }
// slow phone where lowering doesn't help: one step down, one back, then never again
{ const r = sim(50, 180, false); ok('no back-and-forth when it does not help', r.changes.length <= 2, JSON.stringify(r.changes)); }
// fast phone: never changes
{ const r = sim(14, 120, true); ok('a phone that keeps up never changes', r.changes.length === 0 && r.ao, JSON.stringify(r)); }
process.exit(fail ? 1 : 0);

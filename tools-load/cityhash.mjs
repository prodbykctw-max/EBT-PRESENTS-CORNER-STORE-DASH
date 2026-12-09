// How long the drive's city build runs between two pauses (CPU only, in node: no browser, no GL). The prepare gives the page a turn at every pause, so the longest chunk is the longest
// the title can freeze for. Prints each chunk over 30 ms (name of the pause that ended it) and the longest.
//   node tools-load/chunks.mjs
import fs from 'fs';
const base = new URL('../public/drive/', import.meta.url), file = (f) => new URL(f, base);
const mkEl = () => { const l = {}; return { style: {}, addEventListener(t, f) { (l[t] ||= []).push(f); }, removeEventListener() {}, set src(v) { this._s = v; setTimeout(() => (l.load || []).forEach((f) => f({})), 0); }, get src() { return this._s; }, getContext: () => ({}) }; };
globalThis.document = { createElementNS: () => mkEl(), createElement: () => mkEl() };
globalThis.self = globalThis; globalThis.matchMedia = () => ({ matches: false }); globalThis.location = { search: '' };
const THREE = await import(file('vendor/three.module.min.js').href);
const { GLTFLoader } = await import(file('vendor/GLTFLoader.js').href);
const { MeshoptDecoder } = await import(file('vendor/meshopt_decoder.module.js').href);
const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder);
const parse = (f) => new Promise((ok, no) => { const b = fs.readFileSync(file(f)); loader.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), file('./').href, ok, no); });
const [hero, props, trees] = await Promise.all(['hero.glb', 'props.glb', 'trees.glb'].map(parse));
// (the lines above are chunks.mjs's set-up: three.js in node, the drive's models)
// The city build's OUTPUT, hashed: every mesh's name, transform, material type and every geometry attribute and index, in scene order, plus how many
// Math.random draws the build took and how long it ran. Two versions of the build code that print the same hash and draws make the same city.
//   node tools-load/cityhash.mjs [runs]
import { createHash } from 'node:crypto';
if (process.env.LAWN) globalThis.location.search = '?lawn=' + process.env.LAWN;   // (compare the lighter ground-cover options: landscape.js COVER_SPLIT)
const { pace } = await import(file('steps.js').href); pace.slow = false;
const city = await import(file('city.js').href), { RouteFrame } = await import(file('runner.js').href);
// BAKED=1: hand the city build setback.json, as drive.js does (the hash must not change)
if (process.env.BAKED) (await import(file('setback.js').href)).useBakedSetback(JSON.parse(fs.readFileSync(file('setback.json'))));
const W = JSON.parse(fs.readFileSync(file('world.json')));
const runs = +(process.argv[2] || 3); let draws = 0; const real = Math.random; Math.random = () => { draws++; return real(); };
const times = [], hashes = [];
for (let r = 0; r < runs; r++) {
  draws = 0; const t0 = performance.now();
  const ground = city.makeGround(W), route = new RouteFrame(W, ground, 200);
  const mk = () => new THREE.Texture();
  const tex = { brick: mk(), roof: mk(), concrete: mk(), sidewalk: mk(), map: mk(), normal: mk(), asphalt: mk(), grass: mk(), grassNor: mk(), bark: mk(), barkNor: mk(), leaves: mk(), tuft: mk() };
  const out = await city.buildCity(W, tex, ground, route, props.scene, trees.scene);
  times.push(Math.round(performance.now() - t0));
  const h = createHash('sha1'); let meshes = 0, verts = 0;
  const root = out && out.isObject3D ? out : (out.group || out.city || Object.values(out).find((v) => v && v.isObject3D));
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    h.update(o.type + '|' + o.name + '|' + o.matrixWorld.elements.join(',') + '|' + (o.visible ? 1 : 0) + (o.castShadow ? 1 : 0) + (o.receiveShadow ? 1 : 0) + '|' + (o.count ?? '') + '\n');
    if (o.isInstancedMesh) h.update(Buffer.from(o.instanceMatrix.array.buffer, o.instanceMatrix.array.byteOffset, o.instanceMatrix.array.byteLength));
    const g = o.geometry; if (!g) return; meshes++;
    for (const m of [].concat(o.material || [])) h.update('m:' + m.type + ':' + m.name + ':' + (m.color ? m.color.getHex() : '') + '\n');
    for (const k of Object.keys(g.attributes).sort()) { const a = g.attributes[k]; h.update(k + ':' + a.itemSize + ':' + a.array.constructor.name + '\n'); h.update(Buffer.from(a.array.buffer, a.array.byteOffset, a.array.byteLength)); if (k === 'position') verts += a.count; }
    if (g.index) h.update(Buffer.from(g.index.array.buffer, g.index.array.byteOffset, g.index.array.byteLength));
    h.update('groups:' + JSON.stringify(g.groups) + '\n');
    if (g.boundingBox) h.update('bb:' + [...g.boundingBox.min.toArray(), ...g.boundingBox.max.toArray()].join(',') + '\n');
    if (g.boundingSphere) h.update('bs:' + [...g.boundingSphere.center.toArray(), g.boundingSphere.radius].join(',') + '\n');
  });
  let cover = 0; root.traverse((o) => { if (/^cover_/.test(o.name) && o.geometry) cover += o.geometry.attributes.position.count / 3; });
  hashes.push(h.digest('hex').slice(0, 16)); if (r === 0) console.log(JSON.stringify({ meshes, verts, coverTriangles: cover }));
}
console.log('setback', JSON.stringify((await import(file('setback.js').href)).setbackUsed));
console.log(JSON.stringify({ hashes, draws, ms: times }));   // (each run in one process continues landscape.js's own scatter seed, so run 2 differs from run 1: compare run by run)

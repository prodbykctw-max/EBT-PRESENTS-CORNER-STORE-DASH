// The far street trees as pictures (realistic look only; the comic look never loads this file).
//
// ~1900 real trees (trunk + 220 leaf cards each) used to be drawn at every distance, leaf by leaf. Now only the trees near you are the real model; each one further
// off is a single flat card that shows photographs of that same tree, taken from 64 directions over the top half of a sphere when the drive loads
// (impostor.js: "octahedral impostors"). The card blends the three photographs nearest to where the camera is, so it turns properly as you pass and holds up from
// above in the opening flyover, and it is cut into strips that hug the tree so the phone doesn't work on the empty corners.
// The two swap by a fine dither over `band` metres (nothing pops, nothing flashes). Far trees still throw their shadow, from their card.
// ?treecards=0 draws every tree as the real model, the way it was. Nothing here draws from the shared Math.random.
import * as THREE from './vendor/three.module.min.js';
import { impostorKit } from './impostor.js';

/** near: metres where the real tree starts to hand over; band: over how many metres. One-line knobs. */
export const TREE_CARDS = { near: 40, band: 12, phoneNear: 34, phoneBand: 10 };
export const TREE_CARDS_ON = typeof location === 'undefined' || !/^(0|off|no|none)$/i.test(new URLSearchParams(location.search).get('treecards') || '');

/** city: what buildCity returned, after real.js upgradeCity. Returns { update(cameraPosition), dispose() } or null when there is nothing to do */
export function treeCards({ city, renderer, tex, mobile, sunDir, leafLight }) {
  const real = Math.random; let a = 0x51ed27;   // (three.js draws Math.random for every object id: the traffic shares that stream, so ours come from a private one)
  Math.random = () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  try { return build(); } finally { Math.random = real; }

  function build() {
    const near = mobile ? TREE_CARDS.phoneNear : TREE_CARDS.near, band = mobile ? TREE_CARDS.phoneBand : TREE_CARDS.band, kit = impostorKit(THREE), kinds = {}, imps = [], fields = [];
    city.group.traverse((o) => {
      const m = o.isInstancedMesh && /^(street|tree_leaves)_(tree_\w+)$/.exec(o.name); if (!m) return;
      const k = (kinds[m[2]] ||= { trunk: [], leaves: [] }); k[m[1] === 'street' ? 'trunk' : 'leaves'].push(o);
    });
    const parent = city.group.getObjectByName('streetscape'), patched = new Set();
    for (const [name, k] of Object.entries(kinds)) {
      if (!k.trunk.length || k.trunk.length !== k.leaves.length) return null;
      const T = k.trunk[0], L = k.leaves[0], items = [];
      for (const tile of k.leaves) for (let i = 0; i < tile.count; i++) { const m = new THREE.Matrix4(), c = new THREE.Color(); tile.getMatrixAt(i, m); tile.getColorAt(i, c); items.push({ m, c }); }
      // the same colours and the same rounded canopy normal the real leaves get (landscape.js treeMaterials, real.js leafPatch); mask: 0 bark, else 0.1 + 0.9 x height in the canopy
      const h = L.geometry.attributes.color ? ['color.r', 'vC.r'] : ['0.0', '0.0'];   // (trees.glb carries no height colour today, so the real leaves read 0 there: match what is on screen)
      const imp = kit.bake(renderer, [
        { geometry: T.geometry, map: tex.bark, mask: '0.', tint: 'c *= mix(0.72, 0.42, smoothstep(1.2, 3.4, vP.y));' },   // (the trunk stands in its own tree's shade)
        { geometry: L.geometry, map: tex.leaves, alphaTest: 0.5, mask: `0.1 + 0.9 * ${h[1]}`, tint: 'c *= vec3(0.84, 1.0, 0.74);',
          normal: `normalize(mix(normal, normalize(vec3(position.x, (${h[0]} - 0.45) * (length(position.xz) + 0.8) * 1.4, position.z)), 0.75))` },
      ], { grid: 8, cell: 128, strips: 8 });
      if (imp.blank) { imp.dispose(); return null; }   // (no picture came out: keep the real trees)
      imps.push(imp);
      const opt = { near, band, instanceTint: 'mask' }, mat = kit.material(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0 }), imp, opt); leafLight(mat);
      const far = kit.mesh(imp, mat, items.length); items.forEach((t, i) => { far.setMatrixAt(i, t.m); far.setColorAt(i, t.c); });
      far.customDepthMaterial = kit.material(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking }), imp, opt);
      Object.assign(far, { name: 'tree_cards_' + name, castShadow: true, receiveShadow: true, frustumCulled: false });
      for (const m of [T.material, L.material]) if (!patched.has(m)) { patched.add(m); kit.fade(m, { near, band }); }
      const field = new kit.Near([{ geometry: T.geometry, material: T.material }, { geometry: L.geometry, material: L.material, colour: true }], items, { reach: near + band + 6, cap: mobile ? 90 : 160 });
      field.meshes[0].name = 'near_trunk_' + name; field.meshes[1].name = 'near_leaves_' + name;
      fields.push(field); parent.add(far, ...field.meshes);
      for (const o of [...k.trunk, ...k.leaves]) { parent.remove(o); o.dispose(); }
    }
    const back = () => imps.forEach((i) => i.rebake()); renderer.domElement.addEventListener('webglcontextrestored', back);   // the pictures live only on the graphics chip
    kit.sunDir.value = sunDir;
    return { imps, fields, kit, update(p) { kit.eye.value.copy(p); for (const f of fields) f.update(p); }, dispose() { renderer.domElement.removeEventListener('webglcontextrestored', back); imps.forEach((i) => i.dispose()); } };
  }
}

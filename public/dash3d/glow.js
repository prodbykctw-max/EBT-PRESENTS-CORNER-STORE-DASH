// The food on the list stands out from the stock around it, the way the one live item does in the overhead game: a gold outline and a soft
// gold light behind it that come up as you get close, and a gold shape through the shelf when you are on the wrong side of it.
// The swell is slow and eased (0.4 a second, a fifth of the brightness): nothing here may flash (CLAUDE.md "No flashing").
import * as THREE from '../drive/vendor/three.module.min.js';
import { clearLine, FIXTURES } from './map.js';
export const NEAR = { far: 11, full: 4.5, alert: 4.6, behind: 3.4, line: 0.02, swell: 0.4 };
const GOLD = new THREE.Color(1.0, 0.5, 0.015), ease = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
export const swell = (t) => 0.9 + 0.1 * Math.sin(t * 6.28318 * NEAR.swell);
/** can you walk straight up to it from here? If not, it is on the other side of a shelf */
export const sameSide = (it, x, z) => z > FIXTURES.find((f) => f.id === it.fix).z1 - 0.05 && clearLine(x, z, it.x, it.z + 0.36);
export class Glow {
  constructor(models) {
    const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 1, 32, 32, 31); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.45, 'rgba(255,255,255,.42)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c), M = new THREE.Matrix4(), box = new THREE.Box3(), mid = new THREE.Vector3(), size = new THREE.Vector3(), inv = new THREE.Matrix4(); this.of = {}; this.v = {};
    for (const id in models) {
      const root = models[id], add = [], line = new THREE.MeshBasicMaterial({ color: GOLD, side: THREE.BackSide, transparent: true, opacity: 0, toneMapped: false, fog: false }), ghost = new THREE.MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0, depthTest: false, depthWrite: false, toneMapped: false, fog: false });
      root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert(); const ms = []; root.traverse((o) => { if (o.isMesh) ms.push(o); });
      for (const m of ms) {   // the same shape a little bigger about its own middle, seen from the inside: only its rim shows around the real one
        const rel = new THREE.Matrix4().multiplyMatrices(inv, m.matrixWorld); m.geometry.computeBoundingBox(); box.copy(m.geometry.boundingBox).applyMatrix4(rel); box.getCenter(mid); box.getSize(size); const k = (s) => 1 + 2 * NEAR.line / Math.max(0.03, s);
        const big = M.clone().makeTranslation(mid.x, mid.y, mid.z).multiply(new THREE.Matrix4().makeScale(k(size.x), k(size.y), k(size.z))).multiply(new THREE.Matrix4().makeTranslation(-mid.x, -mid.y, -mid.z)).multiply(rel);
        for (const [mat, order] of [[line, 1], [ghost, 5]]) { const h = new THREE.Mesh(m.geometry, mat); h.matrixAutoUpdate = false; h.matrix.copy(big); h.renderOrder = order; h.visible = false; h.userData.kind = mat === line ? 'line' : 'ghost'; add.push(h); }
      }
      const u = root.userData, halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: GOLD, transparent: true, opacity: 0, depthWrite: false, depthTest: false, toneMapped: false, fog: false })); halo.scale.setScalar(0.3 + u.r * 4.2); halo.position.copy(u.c); halo.renderOrder = -1;   // spills over the stock beside it; the food itself is drawn after it, so it stays clean
      for (const m of ms) { m.renderOrder = 3; m.material.transparent = true; m.material.depthWrite = true; } halo.visible = false; halo.userData.kind = 'halo'; add.push(halo);
      root.add(...add); this.of[id] = { add, line, ghost, halo: halo.material }; this.v[id] = { k: 0, g: 0 };
    }
  }
  /** every frame. Returns the item to tell you about: { it, d, same } or null. boost(root, v) lights the item itself */
  step(dt, t, you, items, models, boost, on) {
    let best = null; const e = Math.min(1, dt * 6), s = swell(t);
    for (const it of items) {
      const o = this.of[it.id], v = this.v[it.id]; let k = 0, g = 0;
      if (on && !it.got) { const d = Math.hypot(it.x - you.x, it.z - you.z), same = sameSide(it, you.x, you.z); k = same ? ease((NEAR.far - d) / (NEAR.far - NEAR.full)) : 0; g = same ? 0 : ease((NEAR.behind + 0.9 - d) / 0.9); if (d < (same ? NEAR.alert : NEAR.behind) && (!best || d < best.d)) best = { it, d, same }; }
      v.k = it.got ? 0 : v.k + (k - v.k) * e; v.g = it.got ? 0 : v.g + (g - v.g) * e; const a = v.k * s, b = v.g * 0.8 * s; o.line.opacity = Math.min(1, a * 1.05); o.halo.opacity = Math.max(a * 0.8, b * 0.55); o.ghost.opacity = b;
      for (const h of o.add) h.visible = h.userData.kind === 'ghost' ? b > 0.01 : h.userData.kind === 'halo' ? a + b > 0.01 : a > 0.01; if (!it.got) boost(models[it.id], 0.28 + 0.22 * a);
    }
    return best;
  }
}

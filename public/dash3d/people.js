// The people in the store: a cashier at every register and a few customers, and what they say. Talk with the same button that grabs. Talk and
// movement at the top; at the bottom, drawing: Microsoft Rocketbox people (MIT, people/CREDITS.txt) with their own idle, talk and walk clips.
import { REGISTERS, FIXTURES, collide } from './map.js';
const side = (it) => { const f = FIXTURES.find((q) => q.id === it.fix); return `${f.name}, ${f.x0 < 16 ? 'LEFT' : 'RIGHT'} SIDE${f.z0 < 1 ? ', BACK WALL' : ''}`; };
export const NPC_R = 0.24;
// seed: which idle a person has, where in it they start, the pitch of their voice
export const CAST = [
  { id: 'dee', name: 'MS. DEE', job: 'cashier', reg: 0, seed: 12, hi: 'HEY BABY. HE BOTHERING YOU AGAIN?' },
  { id: 'trey', name: 'TREY', job: 'cashier', reg: 1, seed: 5, hi: 'WHAT\'S GOOD. YOU FIND EVERYTHING?' },
  { id: 'cole', name: 'MRS. COLE', job: 'cashier', reg: 2, seed: 20, hi: 'TAKE YOUR TIME, SUGAR. BUT NOT TOO MUCH.' },
  { id: 'unc', name: 'UNC', seed: 9, walk: [[5.2, 14.2], [9.4, 14.2]], hi: 'THEY MOVED THE CHIPS AGAIN. EVERY WEEK WITH THIS.' },
  { id: 'nia', name: 'NIA', seed: 30, walk: [[12.6, 6.62], [9.3, 6.62]], hi: 'JUST GOT OFF WORK. WAS THAT YOU RACING OUT THERE?' },
  { id: 'marcus', name: 'MARCUS', seed: 3, walk: [[19.5, 18.02], [25.4, 18.02]], hi: 'I\'M JUST HERE FOR THE CHICKEN, MAN.' },
  { id: 'joy', name: 'MS. JOY', seed: 18, walk: [[6.4, 2.82], [11.6, 2.82]], hi: 'NO RUNNING IN THE DAIRY AISLE, NOW.' },
  { id: 'sam', name: 'SAM', seed: 27, walk: [[12.0, 25.0], [7.2, 25.0]], hi: 'I CAME FOR ONE THING. I HAVE FOUR.' },
];
const BYE = ['STAY SAFE OUT HERE.', 'TELL YOUR MAMA I SAID HEY.', 'WATCH THE WET FLOOR.', 'GO, GO, GO.', 'YOU GOT THIS.'];
/** what a person says when you walk up, and what you can answer. g: { left: items still to get, near(it) distance, shout: still unused, all } */
export function talk(c, g, step = 'hi') {
  const next = [...g.left].sort((a, b) => g.near(a) - g.near(b))[0], ask = next && { t: `WHERE'S THE ${next.id}?`, go: 'where' };
  if (c.job === 'cashier') {
    if (step === 'hi' && g.all) return { say: 'THAT EVERYTHING? HOW YOU PAYING?', opts: [{ t: 'E.B.T', go: 'pay' }, { t: 'CASH', go: 'cash' }] };
    if (step === 'cash') return { say: 'DRAWER\'S BROKE. CARD ONLY TODAY, BABY.', opts: [{ t: 'E.B.T THEN', go: 'pay' }] };
    if (step === 'pay') return { say: 'APPROVED. GO ON, I GOT YOU.', act: 'pay' };
    if (step === 'help') return { say: 'HEY! NOT IN MY STORE! YOU STAND RIGHT THERE.', act: 'shout', wait: 2.6 };
    if (step === 'where') return { say: `${next.id}? ${side(next)}.`, act: 'show', it: next, wait: 3 };
    return { say: c.hi, opts: [ask, g.shout && { t: 'HE\'S CHASING ME!', go: 'help' }].filter(Boolean) };
  }
  if (step === 'where') return { say: `${next.id}? I JUST SAW IT. ${side(next)}.`, act: 'show', it: next, wait: 3 };
  if (step === 'bye') return { say: BYE[c.seed % BYE.length], wait: 1.8 };
  return { say: c.hi, opts: [ask, { t: 'GOTTA RUN!', go: 'bye' }].filter(Boolean) };
}
/** where everyone stands and how they move: cashiers behind their counter, customers browse a shelf, stroll to the next spot, turn to you when you talk */
export class Folk {
  constructor() { this.list = CAST.map((c) => ({ ...c })); this.reset(); }
  reset() { for (const p of this.list) { if (p.job) { const r = REGISTERS[p.reg]; p.x = r.x0 + 0.95; p.z = r.z0 - 0.36; p.home = Math.atan2(-1, 0.75); } else { [p.x, p.z] = p.walk[0]; p.at = 0; p.home = 0; } p.yaw = p.home; p.v = 0; p.ph = p.seed; p.t = 3 + (p.seed % 7); p.jump = 0; p.met = 0; } }
  step(dt, you, him, talking) {
    for (const p of this.list) {
      const dy = Math.hypot(you.x - p.x, you.z - p.z), dh = Math.hypot(him.x - p.x, him.z - p.z); let want = p.home, sp = 0; p.t -= dt; p.jump += ((dh < 1.5 && him.v > 1 ? 1 : 0) - p.jump) * Math.min(1, dt * 4);
      if (talking === p || dy < 1.7) want = Math.atan2(you.x - p.x, you.z - p.z);
      else if (p.walk && p.t <= 0) { const n = p.walk[1 - p.at], dx = n[0] - p.x, dz = n[1] - p.z, d = Math.hypot(dx, dz); if (d < 0.08) { p.at = 1 - p.at; p.t = 6 + (p.seed % 5); } else { sp = 0.95; want = Math.atan2(dx, dz); const k = Math.min(1, sp * dt / d); p.x += dx * k; p.z += dz * k; } }
      p.v += (sp - p.v) * Math.min(1, dt * 5); p.ph += p.v * dt * 4.4; const q = ((want - p.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; p.yaw += q * Math.min(1, dt * 5);
    }
  }
  /** people are solid to you (not to him: he shoves past), softly, so you slide round them and never stick */
  /** nobody walks through anybody. vx, vz: the way you are going, so running straight at somebody slips you round them, on the side with room */
  push(you, r, vx = 0, vz = 0) {
    const m = r + NPC_R; for (const p of this.list) { const dx = you.x - p.x, dz = you.z - p.z, d = Math.hypot(dx, dz); if (d >= m || d < 1e-4) continue; const nx = dx / d, nz = dz / d, over = m - d; you.x += nx * over; you.z += nz * over; const v = Math.hypot(vx, vz), into = v ? -(vx * nx + vz * nz) / v : 0; if (into < 0.3) continue;
      const ux = vx / v, uz = vz / v, off = dx * -uz + dz * ux, room = (s) => { const q = { x: p.x - uz * s * (m + 0.02), z: p.z + ux * s * (m + 0.02) }, x = q.x, z = q.z; collide(q, r); return Math.hypot(q.x - x, q.z - z) < 0.05; }; let s = off < 0 ? -1 : 1; if (!room(s) && room(-s)) s = -s;
      you.x -= uz * s * over * 0.9; you.z += ux * s * over * 0.9; }
    collide(you, r); }
}

// ---- drawing ----
import * as THREE from '../drive/vendor/three.module.min.js';
const GENDER = { dee: 'f', trey: 'm', cole: 'f', unc: 'm', nia: 'f', marcus: 'm', joy: 'f', sam: 'm' }, STRIDE = { f: 1.295, m: 1.402 };   // m/s the planted foot sweeps in each walk
/** loads everyone (loader: the page's GLTFLoader) and returns the per-frame update. A person whose file fails is simply not there */
export async function drawFolk(folk, scene, loader) {
  const at = (n) => new URL('people/' + n, import.meta.url).href, tl = new THREE.TextureLoader(), tex = async (n) => { const t = await tl.loadAsync(at(n)); t.colorSpace = THREE.SRGBColorSpace; t.flipY = false; t.anisotropy = 4; return t; };
  const files = {}; await Promise.all(folk.list.map(async (p) => { try { files[p.id] = await loader.loadAsync(at(p.id + '.glb')); } catch (e) { console.warn('person', p.id, e); } }));
  const src = { f: files.dee, m: files.trey }, hips = (o) => { o.updateMatrixWorld(true); return o.getObjectByName('Bip01_Pelvis').getWorldPosition(new THREE.Vector3()).y; }, rest = {}; for (const g of ['f', 'm']) if (src[g]) rest[g] = hips(src[g].scene);
  const blobC = document.createElement('canvas'); blobC.width = blobC.height = 64; const bg = blobC.getContext('2d'), q = bg.createRadialGradient(32, 32, 2, 32, 32, 31); q.addColorStop(0, 'rgba(0,0,0,.6)'); q.addColorStop(1, 'rgba(0,0,0,0)'); bg.fillStyle = q; bg.fillRect(0, 0, 64, 64); const blobT = new THREE.CanvasTexture(blobC);
  const cast = []; await Promise.all(folk.list.map(async (p) => {
    const f = files[p.id], g = GENDER[p.id]; if (!f || !src[g]) return; const o = f.scene, maps = {};
    o.updateMatrixWorld(true); const meshes = []; o.traverse((m) => { if (m.isMesh) meshes.push(m); });
    for (const m of meshes) { const kind = m.material.name.split('_').pop(); try { maps[kind] ||= await tex(`${p.id}_${kind}.webp`); } catch { /* plain */ } m.material = new THREE.MeshLambertMaterial({ map: maps[kind] || null, side: kind === 'opacity' ? THREE.DoubleSide : THREE.FrontSide, alphaTest: kind === 'opacity' ? 0.45 : 0 }); m.frustumCulled = false; }
    const mixer = new THREE.AnimationMixer(o), k = hips(o) / rest[g],   // (a taller person's hips sway a little further)
      act = {};
    for (const c of src[g].animations) { const clip = c.clone(); for (const t of clip.tracks) if (t.name.endsWith('.position')) t.values = t.values.map((v) => v * k); const a = act[c.name] = mixer.clipAction(clip); if (c.name !== 'walk') a.setLoop(THREE.LoopPingPong, Infinity); a.play(); a.setEffectiveWeight(c.name === (p.seed % 2 ? 'idle' : 'look') ? 1 : 0); a.time = (p.seed * 1.7) % clip.duration; }
    // the jaw opens about the line through the ears: that line in the jaw bone's own parent
    const jaw = o.getObjectByName('Bip01_MJaw'); let ax = null, jq = null; if (jaw) { jq = jaw.quaternion.clone(); ax = new THREE.Vector3(1, 0, 0).applyQuaternion(jaw.parent.getWorldQuaternion(new THREE.Quaternion()).invert()); }
    const root = new THREE.Group(), blob = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.95), new THREE.MeshBasicMaterial({ map: blobT, transparent: true, depthWrite: false, fog: false })); blob.rotation.x = -Math.PI / 2; blob.position.y = 0.013; root.add(o, blob); scene.add(root); cast.push({ p, root, mixer, act, w: {}, jaw, ax, jq, open: 0, idle: p.seed % 2 ? 'idle' : 'look', stride: STRIDE[g] });
  }));
  const Q = new THREE.Quaternion();
  return (dt, eye, talking, speaking) => { for (const c of cast) {
    const { p } = c, d = Math.hypot(p.x - eye.x, p.z - eye.z); c.root.visible = d < 26; if (!c.root.visible) continue; c.root.position.set(p.x, 0, p.z); c.root.rotation.y = p.yaw;
    const wk = Math.min(1, p.v / 0.5), tk = talking === p ? 1 - wk : 0, want = { walk: wk, talk: tk, [c.idle]: Math.max(0, 1 - wk - tk) }; for (const n in c.act) { const w = c.w[n] ?? (n === c.idle ? 1 : 0); c.w[n] = w + ((want[n] || 0) - w) * Math.min(1, dt * 6); c.act[n].setEffectiveWeight(c.w[n]); } if (c.act.walk) c.act.walk.timeScale = (c.act.walk.timeScale < 0 ? -1 : 1) * Math.max(0.3, p.v / c.stride);
    c.mixer.update(dt); if (c.jaw) { c.t = (c.t || 0) + dt; const o = talking === p && speaking ? 0.05 + 0.13 * Math.abs(Math.sin(c.t * 9.5) * Math.sin(c.t * 5.3 + 1)) : 0; c.open += (o - c.open) * Math.min(1, dt * 18); c.jaw.quaternion.copy(c.jq).premultiply(Q.setFromAxisAngle(c.ax, c.open)); }
  } };
}

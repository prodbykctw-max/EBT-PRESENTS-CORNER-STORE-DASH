// Corner Store Dash 3D: the store in first person, one page for phone, computer and Meta Quest (vr.js). The map and the rules are map.js, the
// building is store.js + art.js, the camcorder is post.js. Look: the "Midnight Video" reel the owner sent (Dec 22 2026), our store, our food.
import { MoveStick, TurnHand, landing } from './stick.js';
import { Fight, Secrets, SECRETS, GIFTS, LIGHT, GRIP } from './fight.js';
import * as THREE from '../drive/vendor/three.module.min.js';
import { GLTFLoader } from '../drive/vendor/GLTFLoader.js';
import { MeshoptDecoder } from '../drive/vendor/meshopt_decoder.module.js';
import { makeBullyMaterial, makeRunClip, makeStandClip, addArmSwing, ARMS, MODEL_H } from '../drive/people.js';
import { useAtlas } from '../store3d/products.js';
import { pickupGeometry } from '../store3d/pickups.js';
import * as A from './art.js';
import * as M from './map.js';
import { Store, U, SHAPES, Buf, material } from './store.js';
import { Tape } from './post.js';
import { Sound } from './sound.js';
import { Headset } from './vr.js';
import { drawMap } from './minimap.js';
import { Glow, sameSide } from './glow.js';
import { has as hazy } from './look.js';
import { Folk, talk, SOUR, drawFolk } from './people.js';

const $ = (i) => document.getElementById(i), Q = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches || Q.has('touch'), QA = Q.has('qa'); document.body.classList.toggle('t', touch);
const BULLY_H = 1.9, HAND_T = 2.1, REACH = 1.75;
const canvas = $('gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { $('start').innerHTML = '<span>NO 3D HERE</span>'; $('keys').textContent = 'This browser has 3D graphics turned off.'; throw e; }
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.setClearColor(0x000000);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0); scene.fog = hazy(6) ? new THREE.FogExp2(0x8a8378, 1 / 58) : new THREE.FogExp2(0x000000, 1 / 36);
const camera = new THREE.PerspectiveCamera(66, 1, 0.04, 60), rig = new THREE.Group(); rig.add(camera); scene.add(rig);
const hemi = new THREE.HemisphereLight(0xfff8f2, 0x3a3630, 1), sun = new THREE.DirectionalLight(0xfff6ee, 1); sun.position.set(0.3, 3, 0.8); scene.add(hemi, sun, sun.target);
const tape = new Tape(renderer, { samples: touch ? 2 : 4, low: touch }), snd = new Sound(), store = new Store(scene, (p) => prog(p * 0.8));
const folk = new Folk(); let folkDraw = null;
const box = (() => { try { return localStorage; } catch { return null; } })(), fight = new Fight(), secrets = new Secrets(box);
const S = window.__dash = { folk, fight, secrets, state: 'load', t: 0, secs: 0, you: { x: 12.6, z: 10.35, speed: 0 }, yaw: Math.PI / 2, pitch: -0.05, items: [], got: 0, pts: 0, combo: 0, last: -99, bully: new M.Bully(), scale: 1, flash: false, hold: false, ready: false, near: 0 };
const prog = (p) => { $('start').style.setProperty('--p', Math.round(p * 100) + '%'); };
let quality = Math.min(devicePixelRatio || 1, touch ? 1.4 : 1.5);
function size() { const w = innerWidth, h = innerHeight; if (renderer.xr.isPresenting) return; renderer.setPixelRatio(quality); renderer.setSize(w, h, false); tape.size(Math.round(w * quality), Math.round(h * quality)); camera.aspect = w / h; const hf = 60 * Math.PI / 180, v = 2 * Math.atan(Math.tan(hf / 2) / camera.aspect) * 180 / Math.PI; camera.fov = Math.max(64, Math.min(84, v)); camera.updateProjectionMatrix(); }
addEventListener('resize', size); size();

// ---- the food you came for ----
const one = (n) => { const c = document.createElement('canvas'); c.width = c.height = 768; return c; };
async function labelTex(name) { const i = A.ALL.findIndex((p) => p.name === name), c = one(), g = c.getContext('2d'), r = i % A.COLS, k = Math.floor(i / A.COLS); A.drawLabel(g, i, 768); return [A.texture(c), A.ALL[i]]; }
function shape(t, size, map) { const b = new Buf(); b.add(t, 0, 0, 0, 0, size, [0, 0, 1], [1, 1, 1], 0); return new THREE.Mesh(b.geometry(), material(map)); }
const dress = (g) => { const n = g.attributes.position.count; if (!g.attributes.color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); else if (g.attributes.color.itemSize === 4) g.deleteAttribute('color'), g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setAttribute('glow', new THREE.BufferAttribute(new Float32Array(n), 1)); return g; };
async function buildItems(loader) {
  const white = document.createElement('canvas'); white.width = white.height = 4; const wg = white.getContext('2d'); wg.fillStyle = '#fff'; wg.fillRect(0, 0, 4, 4); const wt = A.texture(white);
  let glb = {}; try { const f = await loader.loadAsync(new URL('../store3d/items/items.glb', import.meta.url).href); f.scene.updateMatrixWorld(true); f.scene.traverse((o) => { if (o.isMesh) glb[o.name] = o; }); } catch (e) { console.warn('items.glb', e); }
  const scan = (name, h) => { const o = glb[name]; if (!o) return null; const g = dress(o.geometry), m = new THREE.Mesh(g, material(o.material.map || wt)); m.matrixAutoUpdate = true; o.matrixWorld.decompose(m.position, m.quaternion, m.scale); const q = new THREE.Group(); q.add(m); const bb = new THREE.Box3().setFromObject(q), s = h / (bb.max.y - bb.min.y), c = bb.getCenter(new THREE.Vector3()); m.position.sub(new THREE.Vector3(c.x, bb.min.y, c.z)); q.scale.setScalar(s); const w = new THREE.Group(); w.add(q); return w; };
  const lab = async (n, sh, k = 1) => { const [t, p] = await labelTex(n); return shape(SHAPES[sh || p.shape], p.size.map((v) => v * k), t); };
  useAtlas({ cell: () => [0, 0, 1, 1] }); const roast = new THREE.Mesh(dress(pickupGeometry('roastChicken')), material(wt)), rice = new THREE.Group(), r1 = await lab('UNCLE RAY', 'bag', 1.02), b1 = scan('beans', 0.125) || await lab('RED RIVER'); r1.position.x = -0.07; b1.position.set(0.12, 0, 0.05); rice.add(r1, b1);
  const wrap = (o, s = 1) => { const g = new THREE.Group(); o.scale.multiplyScalar(s); g.add(o); return g; };
  const models = { APPLE: wrap(scan('apple', 0.115) || shape(SHAPES.sphere, [0.12, 0.11, 0.12], wt)), MILK: wrap(await lab('CLOUD 9', 'jug', 1.1)), LEMONADE: wrap(await lab('STAND UP', 'bottle', 1.15)), CHIPS: wrap(await lab('LAYD BACK', 'bag', 1.1)), BREAD: wrap(await lab('WONDA', 'loaf', 1.05)), CHICKEN: wrap(roast, 1.1), 'RICE & BEANS': wrap(rice) };
  // each stands on its shelf with a yellow E.B.T card under it
  const tagG = new Buf(); const [u, v, w, h] = A.SIGNS.tag; tagG.box(-0.062, -0.062, 0, 0.062, 0.062, 0.004, [u, v, u + w, v + h], [1, 1, 1], { glow: 0.35, faces: 'fs' }); const tg = tagG.geometry();
  S.models = models; S.tags = {}; for (const k in models) { const g = models[k], bb = new THREE.Box3().setFromObject(g); g.userData.h = bb.max.y; g.userData.c = bb.getCenter(new THREE.Vector3()); g.userData.r = bb.getSize(new THREE.Vector3()).length() / 2; g.visible = false; scene.add(g); const t = new THREE.Mesh(tg, store.mat.sign); t.visible = false; scene.add(t); S.tags[k] = t; }
  S.glow = new Glow(models);
}
const boost = (g, v) => g.traverse((o) => { if (o.material?.uniforms?.uBoost) o.material.uniforms.uBoost.value = v; });

// ---- him ----
async function buildBully(loader) {
  const f = await loader.loadAsync(new URL('../drive/character.glb', import.meta.url).href), o = f.scene, walk = f.animations.find((a) => a.name === 'walk'); o.scale.setScalar(BULLY_H / MODEL_H);
  o.traverse((m) => { if (m.isMesh) { m.frustumCulled = false; const s = m.material; m.material = makeBullyMaterial(new THREE.MeshLambertMaterial({ map: s.map, side: s.side })); } });
  const mixer = new THREE.AnimationMixer(o), act = {}; for (const [k, c] of [['stand', makeStandClip(walk)], ['walk', addArmSwing(walk, o, ARMS.walk)], ['run', addArmSwing(makeRunClip(walk), o, ARMS.run)]]) { act[k] = mixer.clipAction(c); act[k].play(); act[k].setEffectiveWeight(k === 'stand' ? 1 : 0); }
  const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), q = g.createRadialGradient(32, 32, 2, 32, 32, 31); q.addColorStop(0, 'rgba(0,0,0,.85)'); q.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = q; g.fillRect(0, 0, 64, 64);
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.015; scene.add(o, sh); const get = (n) => o.getObjectByName(n); S.him = { o, mixer, act, sh, w: [1, 0, 0], ph: 0, down: 0, eyes: 0, arms: ['L', 'R'].map((k) => [get(k + '_Upperarm'), get(k + '_Forearm'), get(k + '_Hand')]), head: get('Head') };
}
function drawBully(dt) {
  const h = S.him, b = S.bully; if (!h) return; const out = b.mode === 'wait' && S.state !== 'title' && S.state !== 'load'; h.o.visible = !out; h.sh.visible = !out && b.z < M.D; h.sh.position.x = b.x; h.sh.position.z = b.z;
  h.down += ((b.hurt === 'down' && b.stun > 0.7 ? 1 : 0) - h.down) * Math.min(1, dt * (b.hurt === 'down' ? 9 : 4)); h.eyes += ((b.hurt === 'blind' && b.stun > 0.4 ? 1 : 0) - h.eyes) * Math.min(1, dt * 9); h.o.position.set(b.x, 0.13 * h.down, b.z); h.o.rotation.set(-1.5 * h.down, b.yaw, 0, 'YXZ'); doorStep(dt);
  const v = b.v, run = Math.max(0, Math.min(1, (v - 1.8) / 1.0)), mv = Math.min(1, v / 0.6), w = [1 - mv, mv * (1 - run), mv * run]; ['stand', 'walk', 'run'].forEach((k, i) => { h.w[i] += (w[i] - h.w[i]) * Math.min(1, dt * 9); h.act[k].setEffectiveWeight(h.w[i]); h.act[k].setEffectiveTimeScale(k === 'stand' ? 1 : 1); });
  const plant = run > 0.5 ? 2.45 : 1.25; h.mixer.update(dt * Math.min(2, Math.max(0.35, v / plant))); if (h.eyes > 0.01) coverEyes(h, b.yaw); const p0 = h.ph; h.ph += v * dt; if (Math.floor(p0 / 0.95) !== Math.floor(h.ph / 0.95) && S.state === 'play') { const dx = b.x - S.you.x, dz = b.z - S.you.z, d = Math.hypot(dx, dz); snd.hisStep(d, Math.max(-1, Math.min(1, (dx * Math.cos(S.yaw) - dz * Math.sin(S.yaw)) / Math.max(1, d)))); }
  const [on, fl] = store.light(b.x, b.z), L = 0.5 + Math.min(1.1, (on + fl * U.uFlick.value)) * 0.5; hemi.intensity += (L * 2.3 - hemi.intensity) * Math.min(1, dt * 6); sun.intensity = hemi.intensity * 0.9; sun.position.set(b.x + (camera.matrixWorld.elements[12] - b.x) * 0.25, 3, b.z + (camera.matrixWorld.elements[14] - b.z) * 0.25); sun.target.position.set(b.x, 1.1, b.z);
}

/** both hands over his eyes, rocking a little: each arm is bent so its hand lands on his face, whatever clip is playing underneath */
const _p = [0, 1, 2, 3, 4].map(() => new THREE.Vector3()), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _q3 = new THREE.Quaternion(), _q0 = new THREE.Quaternion();
const aimBone = (bone, tip, to, k) => { const [a, b, c] = _p; bone.getWorldPosition(a); tip.getWorldPosition(b).sub(a).normalize(); c.copy(to).sub(a).normalize(); _q3.setFromUnitVectors(b, c); _q0.identity().slerp(_q3, k); bone.getWorldQuaternion(_q1).premultiply(_q0); bone.quaternion.copy(bone.parent.getWorldQuaternion(_q2).invert().multiply(_q1)); bone.updateMatrixWorld(true); };
const _s = new THREE.Vector3(), _el = new THREE.Vector3(), _to = new THREE.Vector3(), _pole = new THREE.Vector3(), _hd = new THREE.Vector3();
function coverEyes(h, yaw) {
  if (!h.head) return; h.o.updateMatrixWorld(true); const fx = Math.sin(yaw), fz = Math.cos(yaw); h.head.getWorldPosition(_hd);
  h.arms.forEach(([up, fore, hand], i) => { if (!up || !fore || !hand) return; const side = i ? 1 : -1, rx = -fz * side, rz = fx * side;   // (his right is minus x when he looks along plus z)
    up.getWorldPosition(_s); const away = Math.sign((_s.x - _hd.x) * rx + (_s.z - _hd.z) * rz) || 1, ox = rx * away, oz = rz * away, L1 = _s.distanceTo(fore.getWorldPosition(_el)), L2 = _el.distanceTo(hand.getWorldPosition(_to));
    _to.set(_hd.x + fx * 0.21 + ox * 0.085, _hd.y + 0.2 + Math.sin(S.t * 2.2 + i) * 0.012, _hd.z + fz * 0.2 + oz * 0.075); const d = Math.min((L1 + L2) * 0.98, _s.distanceTo(_to)), c = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d))); _to.sub(_s).normalize(); _pole.set(ox * 0.8 + fx * 0.25, -0.75, oz * 0.8 + fz * 0.25); _pole.addScaledVector(_to, -_pole.dot(_to)).normalize();
    _el.copy(_s).addScaledVector(_to, L1 * c).addScaledVector(_pole, L1 * Math.sqrt(1 - c * c)); _to.multiplyScalar(d).add(_s); aimBone(up, fore, _el, h.eyes); aimBone(fore, hand, _to, h.eyes); });
}
/** the front doors: closed, until he comes through them. Two leaves over the dark outside, only there while they move */
let doors = null; const doorK = { v: 0 };
function buildDoors() {
  const [u, v, w, h] = A.SIGNS.door, root = new THREE.Group(), leaf = (side) => { const b = new Buf(), x0 = side < 0 ? 0 : -1.7, x1 = side < 0 ? 1.7 : 0, m = u + w / 2, uv = side < 0 ? [m, v, u + w, v + h] : [u, v, m, v + h]; b.quad([x1, 0, 0], [x0, 0, 0], [x0, 2.4, 0], [x1, 2.4, 0], [0, 0, -1], uv, [1, 1, 1], 0.55); b.quad([x0, 0, 0.02], [x1, 0, 0.02], [x1, 2.4, 0.02], [x0, 2.4, 0.02], [0, 0, 1], uv, [0.8, 0.8, 0.8], 0.4); const q = new THREE.Mesh(b.geometry(), store.mat.sign); q.position.set(M.DOOR.x + side * 1.7, 0, M.D - 0.05); root.add(q); return q; };
  const d = new Buf(); d.quad([1.7, 0, 0], [-1.7, 0, 0], [-1.7, 2.4, 0], [1.7, 2.4, 0], [0, 0, -1], [u + w * 0.3, v + h * 0.55, u + w * 0.31, v + h * 0.56], [0.25, 0.28, 0.45], 0.25); const dark = new THREE.Mesh(d.geometry(), store.mat.sign); dark.position.set(M.DOOR.x, 0, M.D - 0.035); root.add(dark); root.visible = false; scene.add(root); return { root, l: leaf(-1), r: leaf(1) };
}
function doorStep(dt) { if (!store.mat?.sign) return; doors ||= buildDoors(); const b = S.bully, open = S.state === 'play' && (b.mode === 'enter' || (S.cameIn && b.z > M.D - 2.6 && Math.abs(b.x - M.DOOR.x) < 2)); doorK.v += ((open ? 1 : 0) - doorK.v) * Math.min(1, dt * (open ? 7 : 3)); const k = doorK.v; doors.root.visible = k > 0.004; doors.l.rotation.y = 1.45 * k; doors.r.rotation.y = -1.45 * k; }

// ---- fighting back (fight.js): what the button does, and what it looks like ----
const face2 = () => { camera.getWorldDirection(_d); const m = Math.hypot(_d.x, _d.z) || 1; return [_d.x / m, _d.z / m]; }, aimNow = () => { const [x, z] = face2(), b = S.bully; return fight.aim(S.you, b, x, z, M.clearLine(S.you.x, S.you.z, b.x, b.z)); }, about = () => S.bully.mode !== 'wait' && S.bully.mode !== 'enter';
let toastT = 0; const toast = (t, small, sec = 3) => { $('toast').innerHTML = `<b>${t}</b>${small ? `<small>${small}</small>` : ''}`; $('toast').classList.add('on'); toastT = sec; if (renderer.xr.isPresenting) { S.toastV = t; vr.dirty = true; } };
const unlock = (id) => { const g = secrets.unlock(id); if (!g) return; toast('SECRET: ' + g[1], g[2], 3.4); snd.secret(); vr.dirty = true; };
const hurt = (kind, sec) => { S.bully.hit(kind, sec); snd.ow(); };
/** throw it at his face: it lands about a third of a second later wherever he is by then */
const flying = []; function fling(id, then) { const g = thrown(id); camera.getWorldPosition(_v); camera.getWorldDirection(_d); g.position.copy(_v).addScaledVector(_d, 0.45); g.position.y -= 0.22; scene.add(g); flying.push({ g, from: g.position.clone(), t: 0, T: Math.max(0.16, Math.min(0.5, Math.hypot(S.bully.x - S.you.x, S.bully.z - S.you.z) / 15)), then }); snd.whoosh(); }
const thrownOf = {}; function thrown(id) {
  if (thrownOf[id]) { thrownOf[id].visible = true; return thrownOf[id]; } const G = thrownOf[id] = new THREE.Group();
  if (id === 'chicken') { const m = S.models.CHICKEN.clone(true); m.visible = true; m.position.set(0, 0, 0); m.rotation.set(0, 0, 0); m.scale.setScalar(1.25); m.traverse((o) => { if (o.isMesh) o.visible = true; }); G.add(m); }
  else { const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d'); g.fillStyle = '#b3160f'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#f3ecd9'; g.fillRect(0, 84, 256, 104); g.fillStyle = '#b3160f'; g.font = '84px "Sedgwick Ave Display"'; g.textAlign = 'center'; g.fillText('HOT', 96, 162); const m = shape(SHAPES.bottle, [0.075, 0.21, 0.075], A.texture(c)); m.position.y = -0.1; G.add(m); }
  return G;
}
/** the soap on the floor: one flat pool, still, with a few bubbles drawn in it */
const pools = []; function pool(i) { if (pools[i]) return pools[i]; const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d'); g.fillStyle = 'rgba(120,205,235,.62)'; g.beginPath(); for (let k = 0; k <= 40; k++) { const a = k / 40 * Math.PI * 2, r = 96 + 14 * Math.sin(a * 3 + 1) + 9 * Math.sin(a * 5); g.lineTo(128 + Math.cos(a) * r, 128 + Math.sin(a) * r); } g.fill(); g.strokeStyle = 'rgba(255,255,255,.85)'; g.lineWidth = 3; for (const [x, y, r] of [[90, 100, 17], [150, 88, 10], [168, 150, 21], [110, 165, 12], [132, 126, 7], [80, 140, 8]]) { g.beginPath(); g.arc(x, y, r, 0, 7); g.stroke(); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 1.35), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, fog: false })); m.rotation.x = -Math.PI / 2; m.position.y = 0.012; scene.add(m); return (pools[i] = m); }
/** the one button: your pocket first, then the light */
export function hit() {
  if (S.state !== 'play' || S.paid) return false; const b = S.bully, a = aimNow(), r = fight.use(a, about()); vr.dirty = true; if (r.no) { say(r.no, 1.6); snd.tick(); return false; } feel(2);
  if (r.held) { unlock('nottoday'); b.stun = 0.6; } S.gripped = null;
  if (r.did === 'blind') { S.flash = true; snd.beam(); hurt('blind', LIGHT.blind); say('HE CAN\'T SEE. GO!', 1.8); unlock('beams'); }
  if (r.did === 'sauce') fling('sauce', () => { hurt('blind', GIFTS.sauce.sec); snd.splash(); say('RIGHT IN THE EYES.', 1.8); unlock('spicy'); });
  if (r.did === 'chicken') fling('chicken', () => { hurt('down', GIFTS.chicken.sec); snd.bonk(); say('GOODNIGHT.', 1.8); unlock('fowl'); });
  if (r.did === 'soap') { const [x, z] = face2(), p = r.held ? { x: b.x, z: b.z } : { x: S.you.x - x * 0.9, z: S.you.z - z * 0.9 }; M.collide(p, 0.3); fight.puddles.push({ ...p, t: GIFTS.soap.life }); snd.splash(); if (!r.held) say('NOW LET HIM COME.', 1.8); }
  if (r.did === 'prayer') { say('COVERED. HE CAN\'T TOUCH YOU.', 2); snd.secret(); if (r.held) shove(); }
  if (r.did === 'drink') { say('GO GO GO.', 1.6); snd.secret(); if (r.held) shove(); }
  return true;
}
/** he comes off you: a step back, and a moment to find his feet */
function shove() { const b = S.bully, x = b.x - S.you.x, z = b.z - S.you.z, d = Math.hypot(x, z) || 1; b.x += x / d * 0.9; b.z += z / d * 0.9; M.collide(b, 0.33); hurt('push', 2.4); }
/** he got to you. Covered: he can't. Facing him with something in hand: you have a moment to use it. Otherwise that's it */
function gotYou() {
  if (fight.safe > 0) { shove(); unlock('covered'); say('HE CAN\'T TOUCH YOU.', 1.6); return; }
  const a = aimNow(); if (a.held && fight.armed) { fight.grip = GRIP.time * (S.scale < 1 ? 1.4 : 1); S.bully.stun = fight.grip + 1; S.bully.v = 0; S.corner = null; hush(); if (S.held) stow(); say(renderer.xr.isPresenting ? 'HE GOT YOU! PULL THE TRIGGER!' : 'HE GOT YOU! HIT HIM!', 3); snd.spotted(); feel(2); return; }
  S.why = a.held ? 'YOUR LIGHT WAS STILL CHARGING.' : 'HE GOT YOU FROM BEHIND. TURN AND FACE HIM.'; finish(false);
}
function fightTick(dt) {
  fight.step(dt); if (fight.ready) { snd.ready(); vr.dirty = true; } S.flash = fight.beam > 0; const b = S.bully;
  if (fight.grip > 0 && (fight.grip -= dt) <= 0) { fight.grip = 0; S.why = 'TOO SLOW. HIT HIM WHEN HE GRABS YOU.'; finish(false); return; }
  if (about() && !b.hurt && b.stun <= 0.65 && fight.slip(b)) { hurt('down', GIFTS.soap.sec); snd.bonk(); say('CLEAN UP. WHOLE STORE.', 1.8); unlock('wet'); }
  for (let i = flying.length - 1; i >= 0; i--) { const f = flying[i]; f.t += dt; const k = Math.min(1, f.t / f.T); _v.set(b.x, 1.62, b.z); f.g.position.lerpVectors(f.from, _v, k); f.g.position.y += Math.sin(k * Math.PI) * 0.18; f.g.rotation.set(f.t * 11, f.t * 4, 0); if (k === 1) { f.g.visible = false; flying.splice(i, 1); f.then(); } }
}
const clearFight = () => { hotTill = 0; fight.reset(); for (const f of flying) f.g.visible = false; flying.length = 0; S.flash = false; toastT = 0; $('toast').classList.remove('on'); };

// ---- input ----
const keys = new Set(), stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, look = { id: null, x: 0, y: 0 }, edge = { x: 0 }, pad = { x: 0, y: 0, lx: 0, ly: 0, b: {} };
// ---- the instruction card: one row a thing, worded for how you are playing ----
const K = (t) => `<kbd>${t}</kbd>`, HOW = {
  touch: [`${K('LEFT STICK')} MOVES YOU. SMALL PUSH = SNEAK<br>${K('SWIPE')} THE RIGHT SIDE = HARD TURN`, `IT GLOWS UP CLOSE. TAP ${K('GRAB')}<br>GRAB FAST = COMBO X2, X3`, `FACE HIM, THEN TAP ${K('BLIND HIM')}<br>COMBO X3 CHARGES IT BACK UP`, `${K('TALK')} TO PEOPLE. THEY GIVE YOU THINGS<br>THE CASHIER TAKES E.B.T ONLY`],
  desk: [`${K('W')} ${K('A')} ${K('S')} ${K('D')} RUN, HOLD ${K('SHIFT')} TO SNEAK<br>${K('MOUSE')} OR ${K('LEFT')} ${K('RIGHT')} LOOK AROUND`, `FOOD GLOWS WHEN YOU'RE CLOSE. ${K('SPACE')} OR CLICK TO GRAB<br>GRAB FAST = COMBO X2, X3`, `STAY OUT OF HIS RED CIRCLE. ${K('M')} = BIG MAP<br>FACE HIM AND PRESS ${K('F')} TO BLIND HIM. COMBO X3 CHARGES IT`, `${K('SPACE')} TALKS TO PEOPLE. THEY GIVE YOU THINGS FOR ${K('F')}<br>PAY A CASHIER WITH E.B.T. ${K('P')} = PAUSE`],
  vr: [`${K('LEFT STICK')} WALK, ${K('RIGHT STICK')} TURN<br>BARE HANDS: LEFT PINCH AND PUSH WALKS, RIGHT PINCH AND PULL TURNS`, `FOOD GLOWS WHEN YOU'RE CLOSE. REACH AND PULL THE ${K('TRIGGER')} OR PINCH`, `HIS RED CIRCLE IS ON YOUR WRIST MAP. FACE HIM AND PRESS ${K('X')} TO BLIND HIM<br>COMBO X3 CHARGES IT. HE GRABS YOU? ${K('TRIGGER')}`, `TALK TO PEOPLE. THEY GIVE YOU THINGS FOR ${K('X')}. ${K('A')} AND ${K('B')} ANSWER<br>PAY A CASHIER WITH E.B.T. ${K('Y')} = MENU`] };
let howFrom = 'title', howVR = false;
function how(from, inVR = false) { howFrom = from; howVR = inVR; $('title').hidden = $('pause').hidden = true; $('rows').innerHTML = HOW[inVR ? 'vr' : touch ? 'touch' : 'desk'].map((t, i) => `<li><i><span>${i + 1}</span></i><p><b>${['<u>MOVE</u> THROUGH THE STORE', '<u>GRAB</u> ALL 7 ON YOUR LIST', '<u>FIGHT</u> THE BULLY OFF', '<u>PAY</u> TO WIN'][i]}</b><small>${t}</small></p></li>`).join(''); $('go').innerHTML = `<span>${from === 'pause' ? 'KEEP RUNNING' : inVR ? 'START IN HEADSET' : 'START RUN'}</span>`; $('back').textContent = from === 'pause' ? 'BACK' : 'MAIN MENU'; $('how').hidden = false; $('how').scrollTop = 0; $('go').focus({ preventScroll: true }); }
const howBack = () => { $('how').hidden = true; $(howFrom).hidden = false; $(howFrom === 'pause' ? 'resume' : 'start').focus({ preventScroll: true }); };
const howGo = () => { if (howFrom === 'pause') { $('how').hidden = true; resume(); } else if (howVR) { snd.start(); vr.enter(); } else start(); };
/** back to the title, with the store as it was when the page opened */
function toMenu() {
  hush(); stow(); S.show = S.hint = null; keys.clear(); letGoAll(); edge.x = rate.x = rate.y = 0; document.exitPointerLock?.(); say('', 0); S.state = 'title'; S.held = null; red = 0;
  for (const it of S.items) { S.models[it.id].visible = false; S.tags[it.id].visible = false; } for (const p of store.pads) p.visible = false; folk.reset(); S.bully.reset(); Object.assign(S.bully, { x: 16, z: 9.9 }); clearFight();
  for (const id of ['how', 'pause', 'end']) $(id).hidden = true; $('touch').hidden = $('deck').hidden = true; $('tip').classList.remove('on'); $('hud').classList.remove('live'); $('arrow').style.opacity = $('show').style.opacity = 0; $('title').hidden = false; mode('STOP'); $('start').focus({ preventScroll: true });
}
addEventListener('keydown', (e) => { if (!$('how').hidden && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { howBack(); return; } if (e.repeat) { if (S.state === 'play' && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault(); return; } keys.add(e.code); if (S.state === 'play') { if (e.code === 'KeyF') hit(); if (e.code === 'KeyM') bigMap(!S.big); if (/^Digit[123]$/.test(e.code)) answer(+e.code.slice(5) - 1); if (e.code === 'KeyE' || e.code === 'Space') { e.preventDefault(); grab(); } if (e.code === 'Escape' || e.code === 'KeyP') pause(); if (e.code.startsWith('Arrow')) e.preventDefault(); } });
addEventListener('keyup', (e) => keys.delete(e.code)); addEventListener('blur', () => { keys.clear(); if (S.state === 'play' && !renderer.xr.isPresenting) pause(); });
document.addEventListener('visibilitychange', () => { if (document.hidden && S.state === 'play' && !renderer.xr.isPresenting) pause(); if (document.hidden) snd.c?.suspend(); else if (snd.on) snd.c?.resume(); });
const lock = () => { if (!touch && canvas.requestPointerLock) { try { const p = canvas.requestPointerLock(); p?.catch?.(() => {}); } catch { /* the mouse still looks around while a button is held */ } } };
let locked = false; document.addEventListener('pointerlockchange', () => { const was = locked; locked = document.pointerLockElement === canvas; if (was && !locked && S.state === 'play') pause(); });
// turning with keys, a controller's right stick or a resting mouse: rate = full turn speed (radians a second), curve = finer near the middle, flat =
// sideways pushes stay level. a turn key starts at `soft` of the speed and builds to all of it over `build` seconds, so a tap is a nudge and a
// hold is a turn. On the phone you turn with a swipe (TURN in stick.js). SPEEDS is the LOOK SPEED line on the pause screen (kept on the device)
const TURN = { rate: 1.95, tilt: 0.8, curve: 1.5, ramp: 18, stop: 28, soft: 0.36, build: 0.25, flat: 0.85 }, SPEEDS = [['SLOW', 0.65], ['NORMAL', 1], ['FAST', 1.5]];
let speedAt = 1; try { const v = localStorage.getItem('csd3d-turn'); if (v !== null && SPEEDS[+v]) speedAt = +v; } catch { /* private mode */ }
const showSpeed = () => { $('spd').textContent = 'LOOK SPEED: ' + SPEEDS[speedAt][0]; }; showSpeed();
$('spd').onclick = () => { speedAt = (speedAt + 1) % SPEEDS.length; try { localStorage.setItem('csd3d-turn', speedAt); } catch { /* private mode */ } showSpeed(); };
const rate = { x: 0, y: 0, held: 0, dir: 0 }, clamp1 = (v) => Math.max(-1, Math.min(1, v));
function steer(dt) {
  const k = (c) => (keys.has(c) ? 1 : 0), way = k('ArrowRight') - k('ArrowLeft'); rate.held = way && way === rate.dir ? Math.min(TURN.build, rate.held + dt) : 0; rate.dir = way; const h = rate.held / TURN.build, key = way * (TURN.soft + (1 - TURN.soft) * h * h * (3 - 2 * h)), tx = clamp1(key + pad.x + (locked || touch ? 0 : edge.x)), ty = clamp1(pad.y), sp = SPEEDS[speedAt][1];
  rate.x += (tx * TURN.rate * sp - rate.x) * Math.min(1, dt * (Math.abs(tx) > 0.01 ? TURN.ramp : TURN.stop)); rate.y += (ty * TURN.tilt * sp - rate.y) * Math.min(1, dt * (Math.abs(ty) > 0.01 ? TURN.ramp : TURN.stop));
  S.yaw -= rate.x * dt; S.pitch = Math.max(-1.2, Math.min(1.1, S.pitch + rate.y * dt));
}
function gamepad() { const g = [...(navigator.getGamepads?.() || [])].find((q) => q && q.connected && q.mapping === 'standard'); if (!g) { pad.x = pad.y = pad.lx = pad.ly = 0; pad.on = null; return; } const two = (x, y) => { const m = Math.hypot(x, y); if (m < 0.16) return [0, 0]; const n = Math.min(1, (m - 0.16) / 0.78) / m; return [x * n, y * n]; }, [a, b] = two(g.axes[0], g.axes[1]), [c, d] = two(g.axes[2], g.axes[3]), cv = (v) => Math.sign(v) * Math.pow(Math.abs(v), TURN.curve); { const was = { a: padStick.a, m: padStick.m }, r = padStick.read(a * 40, b * 40); if (r.m || c || d) pad.on = g; if (S.state === 'play') clicks(was, r); pad.lx = Math.sin(r.a) * r.m; pad.ly = Math.cos(r.a) * r.m; } pad.x = cv(c); pad.y = Math.abs(d) < Math.abs(c) * TURN.flat ? 0 : -cv(d); const down = (i) => { const p = !!g.buttons[i]?.pressed, f = p && !pad.b[i]; pad.b[i] = p; return f; }; if (down(0) | down(7) | down(2)) { if (S.state === 'play') grab(); else if (S.state === 'pause') { $('how').hidden = true; resume(); } else if (S.state === 'title' && $('how').hidden) how('title'); else if (S.state === 'title') howGo(); else if (!$('end').hidden) start(); } if (down(3) | down(1)) if (S.state === 'play') hit(); if (down(9)) if (S.state === 'play') pause(); else if ($('how').hidden) resume(); else howBack(); }
const turn = (dx, dy, k) => { S.yaw -= dx * k; S.pitch = Math.max(-1.2, Math.min(1.1, S.pitch - dy * k)); };
addEventListener('mousemove', (e) => { if (S.state !== 'play' || touch) return; turn(Math.max(-160, Math.min(160, e.movementX)), Math.max(-160, Math.min(160, e.movementY)) * 0.8, 0.0034 * SPEEDS[speedAt][1]);
  // the browser did not give us the mouse: resting it near a side of the picture keeps you turning that way
  const u = e.clientX / innerWidth * 2 - 1; edge.x = locked || Math.abs(u) < 0.6 ? 0 : Math.sign(u) * Math.min(1, (Math.abs(u) - 0.6) / 0.32) * 0.8; });
document.addEventListener('mouseleave', () => { edge.x = 0; });
canvas.addEventListener('mousedown', (e) => { if (S.state !== 'play' || touch) return; if (!locked) lock(); if (e.button === 0) grab(); if (e.button === 2) hit(); });
// touch: the left side moves, the right side turns and looks (stick.js); a short tap on the right grabs what you are aiming at. The phone's own list of
// fingers on the glass decides what is held, so a lift it never reported lets go at the next touch; the stick's middle is where the thumb
// landed (lift or come back to it and you stop). Landing on the ring presses that side of it, like a key (landing in stick.js). The
// knob is only ever where the game has you: the middle, half way (sneaking) or hard against the ring (flat out)
const FULL = 38, thumb = new MoveStick(), padStick = new MoveStick(), hand = new TurnHand(), face = $('stick'), nub = face.firstElementChild;
const place = (el, x, y) => { const r = 66, X = Math.max(r, Math.min(innerWidth - r, x)), Y = Math.max(r, Math.min(innerHeight - r - 24, y)); el.style.cssText = `left:${X}px;top:${Y}px;right:auto;bottom:auto;opacity:1`; };
const knob = (el, dx, dy, full) => { const k = Math.min(1, full / Math.max(1, Math.hypot(dx, dy))); el.style.transform = `translate(${dx * k}px,${dy * k}px)`; };
/** a press you can tell without looking: a thud and a buzz when you reach flat out, a light click when the direction changes, a soft one when a turn goes.
 *  Android phones and controllers shake; iPhones let no web page shake while a thumb is sliding (checked Dec 25 2026), so there it is the sound and the ring */
const feel = (k) => { snd.key(k); if (!pad.on) navigator.vibrate?.([0, 7, 20, 13][k]); else pad.on.vibrationActuator?.playEffect?.('dual-rumble', { duration: [0, 18, 55, 35][k], strongMagnitude: k === 2 ? 0.8 : 0.2, weakMagnitude: [0, 0.35, 0.7, 0.5][k] })?.catch?.(() => {}); };
const clicks = (was, r) => { if (r.m === 1 && was.m !== 1) feel(2); else if (r.m && r.a !== was.a) feel(1); };
/** the stick, drawn as what it is: off, sneaking (half way) or flat out (against the wall of the ring, which goes solid) */
function push(dx, dy, dt) {
  const was = { a: thumb.a, m: thumb.m }, r = thumb.read(dx, dy, dt), k = r.m === 1 ? FULL : r.m ? FULL / 2 : 0; stick.x = Math.sin(r.a) * r.m; stick.y = Math.cos(r.a) * r.m; if (r.m) knob(nub, Math.sin(r.a) * k, -Math.cos(r.a) * k, FULL); else knob(nub, dx, dy, FULL);
  if (r.m !== was.m) { face.classList.toggle('run', r.m === 1); face.lastElementChild.textContent = r.m === 1 ? 'RUN' : r.m ? 'SNEAK' : 'MOVE'; } clicks(was, r); hand.go(r.m > 0, SPEEDS[speedAt][1]); if (r.m) S.keyed = false;
}
function letGo(o) { o.id = null; if (o === look) { const q = hand.lift(SPEEDS[speedAt][1]); if (q && S.state === 'play') quarter(q); return; } thumb.reset(); hand.go(false); stick.x = stick.y = 0; nub.style.transform = ''; face.style.cssText = ''; face.classList.remove('run'); face.lastElementChild.textContent = 'MOVE'; }
/** a hard turn at a run: your speed goes with you, and if you swiped a step early or late you still take the opening you meant (cornerAt in map.js) */
function quarter(dir) {
  const you = S.you, a = hand.way + dir * Math.PI / 2, f = [-Math.sin(a), -Math.cos(a)], n = [-Math.sin(hand.way), -Math.cos(hand.way)], v = [you.vx, you.vz]; S.corner = null; feel(3);
  if (thumb.k === 0 && Math.hypot(...v) > 1.2) { const s = M.cornerAt(you.x, you.z, f[0], f[1], n[0], n[1]); if (s) { S.corner = { x: f[0] * Math.sign(s), z: f[1] * Math.sign(s), left: Math.abs(s), wait: 0 }; return; } }
  you.vx = -v[1] * dir; you.vz = v[0] * dir;
}
const letGoAll = () => { letGo(stick); letGo(look); };
/** let go of anything whose finger is not on the glass any more */
const held = (list) => { const on = new Set([...list].map((q) => q.identifier)); for (const o of [stick, look]) if (o.id !== null && !on.has(o.id)) letGo(o); };
const lookFrom = (q, e, far = 0) => { Object.assign(look, { id: q.identifier, x: q.clientX, y: q.clientY, t: performance.now() }); S.keyed = false; hand.start(e.timeStamp / 1000, far); };
canvas.addEventListener('touchstart', (e) => {
  if (S.state !== 'play') return; e.preventDefault(); held(e.touches);
  for (const q of e.changedTouches) { const id = q.identifier, x = q.clientX, y = q.clientY;
    if (x < innerWidth * 0.48) { letGo(stick); const b = face.getBoundingClientRect(), hx = x - b.left - b.width / 2, hy = y - b.top - b.height / 2, on = Math.hypot(hx, hy) < 88, [mx, my] = on ? landing(hx, hy) : [0, 0]; Object.assign(stick, { id, ox: x + mx, oy: y + my, at: performance.now() }); if (!on) place(face, x, y); push(-mx, -my, 1 / 60); }   // a new thumb always takes over
    else lookFrom(q, e); }
}, { passive: false });
addEventListener('touchmove', (e) => {
  held(e.touches); if (S.state !== 'play') return; if (e.cancelable && e.target === canvas) e.preventDefault();
  for (const q of e.changedTouches) {
    if (q.identifier === stick.id) { const now = performance.now(), dt = (now - stick.at) / 1000; stick.at = now; push(q.clientX - stick.ox, q.clientY - stick.oy, dt); }
    else if (q.identifier === look.id) { const o = hand.drag(q.clientX - look.x, q.clientY - look.y, e.timeStamp / 1000, stick.id !== null && thumb.m > 0, SPEEDS[speedAt][1]); look.x = q.clientX; look.y = q.clientY; if (o) quarter(o); if (hand.far > 30) { if (S.chat) S.chat.age = 9; $('aim').classList.add('done'); } } }
}, { passive: false });
const lift = (e) => { if (S.state === 'play' && e.type === 'touchend') for (const q of e.changedTouches) if (q.identifier === look.id && hand.far < 12 && performance.now() - look.t < 320) grab(); held(e.touches); };
for (const n of ['touchstart', 'touchend', 'touchcancel']) addEventListener(n, n === 'touchstart' ? (e) => held(e.touches) : lift, { capture: true, passive: true }); for (const n of ['blur', 'pagehide', 'orientationchange']) addEventListener(n, letGoAll);
for (const n of ['contextmenu', 'gesturestart', 'dblclick']) document.addEventListener(n, (e) => e.preventDefault());
$('hit').onpointerdown = (e) => { e.preventDefault(); hit(); }; $('grab').onpointerdown = (e) => { e.preventDefault(); grab(); }; $('tpause').onclick = () => pause();
for (const id of ['grab', 'hit']) $(id).addEventListener('touchstart', (e) => { if (S.state === 'play' && look.id === null) lookFrom(e.changedTouches[0], e, 99); }, { passive: true });   // a thumb that starts on a button still turns when it swipes

// ---- the run ----
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
let msgT = 0; const say = (t, sec = 2.6) => { S.say = t; $('msg').textContent = t; $('msg').classList.toggle('on', !!t); $('msg').classList.toggle('up', fight.grip > 0); msgT = sec; vr.dirty = true; };
function drawList() { $('list').innerHTML = `<b>E.B.T LIST ${S.got}/${S.items.length}</b>` + S.items.map((i) => `<span class="${i.got ? 'got' : ''}">${i.id}</span>`).join(''); $('score').textContent = 'SCORE ' + String(S.pts).padStart(5, '0'); vr.dirty = true; }
// ---- the map: always in the corner; tap it or press M for the big one with the section names ----
const mapEl = $('map'), mapC = mapEl.firstElementChild; let mapAt = 0;
const bigMap = (on) => { if (S.big === on) return; S.big = on; mapEl.classList.toggle('big', on); mapEl.setAttribute('aria-label', on ? 'Close the map' : 'Store map'); mapC.width = on ? 1140 : 380; mapC.height = on ? 1086 : 362; mapAt = 0; };
const mapView = (yaw) => ({ x: S.you.x, z: S.you.z, yaw, him: S.bully.mode === 'wait' ? null : S.bully, soap: fight.puddles, items: S.items, show: S.show?.it, all: S.got === S.items.length });
mapEl.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); bigMap(!S.big); };
const mode = (m) => { mapEl.hidden = m !== 'PLAY' || renderer.xr.isPresenting; if (m !== 'PLAY') bigMap(false); $('hud').classList.toggle('off', m !== 'PLAY'); vr.dirty = true; };
export function begin(seed) {
  const r = seed === undefined ? Math.random : ((s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; })(seed);
  Object.assign(S, { state: 'play', secs: 0, got: 0, pts: 0, combo: 0, comboMax: 1, last: -99, held: null, near: 0, flash: false, items: M.placeItems(r), yaw: 0, pitch: -0.04 }); folk.reset(); $('chat').hidden = true; $('hud').classList.remove('talk'); Object.assign(S, { chat: null, shout: false, show: null, hint: null, told: {}, paid: 0, greeted: false }); Object.assign(S.you, { x: M.SPAWN.x, z: M.SPAWN.z, speed: 0, vx: 0, vz: 0 }); letGoAll(); hand.set(S.yaw, S.pitch); S.corner = null; S.keyed = false; rate.x = rate.y = edge.x = 0; S.bully.rand = r; S.bully.reset(); S.bully.spotted = false; clearFight(); secrets.fresh = []; S.why = ''; S.cameIn = S.chased = false;
  for (const it of S.items) { const g = S.models[it.id], t = S.tags[it.id]; scene.attach(g); g.position.set(it.x, it.y, it.z); g.quaternion.identity(); g.rotation.set(0, (it.x * 7 % 1 - 0.5) * 0.3, 0); g.scale.setScalar(1); g.visible = true; t.visible = true; t.position.set(it.x + 0.19, it.y + 0.065, it.z + 0.05); t.rotation.set(-0.12, -0.1, 0); boost(g, 0.28); it.top = it.y + g.userData.h * 0.55; }
  for (const id of ['title', 'how', 'pause', 'end']) $(id).hidden = true; $('hud').classList.add('live'); $('touch').hidden = !touch || renderer.xr.isPresenting; $('deck').hidden = touch || renderer.xr.isPresenting; $('card').classList.remove('on'); for (const p of store.pads) p.visible = false; mode('PLAY'); drawList(); say('GRAB YOUR LIST. HE\'S PARKING RIGHT NOW.', 4.5); vr.reset?.();
}
function start() { snd.start(); snd.fx.start(); lock(); begin(Q.has('seed') ? +Q.get('seed') : undefined); }
function pause() { if (S.state !== 'play') return; S.state = 'pause'; keys.clear(); letGoAll(); edge.x = rate.x = rate.y = 0; document.exitPointerLock?.(); $('pause').hidden = false; $('touch').hidden = $('deck').hidden = true; mode('PAUSE'); $('resume').focus({ preventScroll: true }); }
function resume() { if (S.state !== 'pause') return; S.state = 'play'; $('pause').hidden = true; $('touch').hidden = !touch; $('deck').hidden = touch; mode('PLAY'); snd.start(); lock(); }
$('start').onclick = () => how('title'); $('thow').onclick = () => how('title'); $('phow').onclick = () => how('pause'); $('go').onclick = howGo; $('back').onclick = () => (howFrom === 'pause' ? howBack() : toMenu()); $('menu').onclick = $('emenu').onclick = toMenu; $('resume').onclick = resume; $('retry').onclick = start; $('again').onclick = start; $('snd').onclick = () => { snd.start(); snd.set(!snd.on); $('snd').textContent = 'SOUND: ' + (snd.on ? 'ON' : 'OFF'); };
/** the item you could grab right now: close enough and roughly where you are looking (or near a hand, in the headset) */
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
function target() { camera.getWorldPosition(_e); camera.getWorldDirection(_d); let best = null, bs = 0; for (const it of S.items) { if (it.got) continue; _v.set(it.x, it.top, it.z).sub(_e); const flat = Math.hypot(_v.x, _v.z), d = _v.length(); if (flat > REACH + 0.25) continue; const c = _v.dot(_d) / d, s = c - d * 0.1; if ((_v.x * _d.x + _v.z * _d.z) / (flat * (Math.hypot(_d.x, _d.z) || 1)) > 0.3 && sameSide(it, _e.x, _e.z) && (!best || s > bs)) { best = it; bs = s; } } return best; }
export function take(it, from) {
  if (!it || it.got || S.state !== 'play') return false; it.got = true; S.got++; S.combo = S.secs - S.last < M.SCORE.combo ? Math.min(M.SCORE.comboMax, S.combo + 1) : 1; S.last = S.secs; S.comboMax = Math.max(S.comboMax, S.combo); const p = it.pts * S.combo; S.pts += p; snd.fx.pick(); if (S.got === S.items.length) snd.fx.register(); navigator.vibrate?.(25); if (S.combo >= 3) { unlock('stocked'); if (fight.charge < 1) { fight.charge = 1; snd.ready(); toast('COMBO X3', 'YOUR LIGHT IS CHARGED', 2.4); } }
  if (S.held) stow(); const g = S.models[it.id]; S.tags[it.id].visible = false; S.held = { it, g, t: 0, from, p }; (from || camera).attach(g); S.p0 = g.position.clone(); S.q0 = g.quaternion.clone(); boost(g, 0.5); card(it, p); drawList();
  if (S.got === S.items.length) { for (const q of store.pads) q.visible = true; say('THAT\'S EVERYTHING. GET TO A REGISTER.', 4); }
  return true;
}
function stow() { if (!S.held) return; S.held.g.visible = false; scene.attach(S.held.g); S.held = null; $('card').classList.remove('on'); $('hud').classList.remove('card'); S.cardLines = null; vr.dirty = true; }
/** who you could talk to: a person close by and in front of you */
function person() { camera.getWorldPosition(_e); camera.getWorldDirection(_d); const m = Math.hypot(_d.x, _d.z) || 1; let best = null, bs = 0; for (const p of folk.list) { const x = p.x - S.you.x, z = p.z - S.you.z, d = Math.hypot(x, z), reach = p.job ? 2.5 : 1.8; if (d > reach) continue; const c = (x * _d.x + z * _d.z) / (d * m), q = c - d * 0.12; if (c > 0.7 && (!best || q > bs)) { best = p; bs = q; } } return best; }
const ctx = () => ({ two: renderer.xr.isPresenting, chased: S.bully.mode === 'chase', left: S.items.filter((i) => !i.got), near: (i) => Math.hypot(i.x - S.you.x, i.z - S.you.z), shout: !S.shout && S.bully.mode !== 'wait', all: S.got === S.items.length });
export function speak(p, step = 'hi') {
  if (S.state !== 'play') return; const t = talk(p, ctx(), step); S.chat = { p, t, n: 0, first: step === 'hi', left: t.opts?.length ? 1e9 : t.wait || 1.6 }; if (step === 'hi') { p.met++; if (folk.list.every((q) => q.met)) unlock('regular'); } snd.voice(p.seed);
  $('who').textContent = p.name; $('line').textContent = ''; $('opts').innerHTML = ''; (t.opts || []).forEach((o, i) => { const b = document.createElement('button'); b.innerHTML = `<i>${touch ? '' : i + 1}</i>${o.t}`; b.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); answer(i); }; $('opts').append(b); }); $('chat').hidden = false; $('hud').classList.add('talk'); if (S.held) stow(); vr.dirty = true;
  if (t.act === 'shout') hold(5.5); if (t.act === 'show') S.show = { it: t.it, t: 14 }; if (t.act === 'gift') gift(p, t.gift); if (t.act === 'miss') { p.sour = SOUR; p.asked = (p.asked || 0) + 1; } S.chat.clock = t.clock || 0; $('chat').classList.toggle('quiz', !!t.clock); if (t.act === 'pay') { S.bully.stun = Math.max(S.bully.stun, 4); S.paid = 1.1; }
}
/** somebody gives you something: in your pocket, or it happens right now */
function gift(p, id) {
  p.gave = true; const g = fight.give(id); snd.gift(); vr.dirty = true; if (id === 'coupon') { S.pts += g.pts; drawList(); } if (id === 'page') { let far = [16, 26], bd = 0; for (const q of [[1.2, 2.3], [30, 2.3], [1.2, 27.5], [30, 27.5]]) { const d = Math.hypot(q[0] - S.you.x, q[1] - S.you.z); if (d > bd && M.free(...q)) { bd = d; far = q; } } S.bully.page(far[0], far[1], g.sec); unlock('speaker'); }
  toast((g.now ? '' : 'YOU GOT: ') + g.name, { battery: 'YOUR LIGHT CHARGES FASTER NOW', page: 'HE\'S GOING TO THE FAR CORNER', coupon: `+${g.pts} POINTS` }[id] || (renderer.xr.isPresenting ? 'X USES IT' : touch ? 'IT\'S ON YOUR BUTTON' : 'F USES IT'), 3.2);
}
const hold = (sec) => { S.shout = true; S.bully.stun = sec; snd.shout(); };
export function answer(i) { const o = S.chat?.t.opts?.[i]; if (o) { snd.tick(); speak(S.chat.p, o.go); } }
export const hush = () => { if (!S.chat) return; S.chat = null; $('chat').hidden = true; $('hud').classList.remove('talk'); vr.dirty = true; };
function chatTick(dt) {
  const c = S.chat; if (S.show && (S.show.t -= dt) <= 0) S.show = null;
  if (S.paid > 0 && (S.paid -= dt) <= 0) { S.paid = 0; hush(); finish(true); return; }
  if (!c) return; c.age = (c.age || 0) + dt; if (Math.abs(rate.x) > 0.05 || S.you.speed > 1) c.age = 9; if (c.first && c.age < 0.55 && !renderer.xr.isPresenting) { const yaw = Math.atan2(S.you.x - c.p.x, S.you.z - c.p.z), q = Math.atan2(Math.sin(yaw - S.yaw), Math.cos(yaw - S.yaw)), e = Math.min(1, dt * 7); S.yaw += q * e; S.pitch += (-0.06 - S.pitch) * e; }   // look at who is talking, once, and never against your own turn
  const L = c.t.say, a = Math.floor(c.n); c.n = Math.min(L.length, c.n + dt * 42); if (Math.floor(c.n) !== a) { $('line').textContent = L.slice(0, Math.floor(c.n)); if (Math.floor(c.n / 4) !== Math.floor(a / 4)) snd.blip(c.p.seed); }
  if (c.n >= L.length) { c.left -= dt; if (c.clock > 0 && (c.clock -= dt) <= 0) { speak(c.p, 'slow'); return; } if (c.clock > 0) $('chat').style.setProperty('--clock', (c.clock / c.t.clock).toFixed(3)); } if (!S.paid && (c.left <= 0 || Math.hypot(c.p.x - S.you.x, c.p.z - S.you.z) > (c.p.job ? 3.3 : 2.6))) hush();
}
function act() { if (S.state !== 'play' || S.paid) return false; if (fight.grip > 0) return hit(); if (S.chat?.t.opts?.length) { if (S.chat.n >= S.chat.t.say.length) { if (!S.chat.t.clock) answer(0); } else S.chat.n = S.chat.t.say.length - 0.01; return true; } const it = target(); if (it) return take(it); const p = person(); if (p) { speak(p); return true; } return false; }
const grab = () => act();
const crowd = (dt) => folkDraw?.(dt, camera.getWorldPosition(_e), S.chat?.p, S.chat && S.chat.n < S.chat.t.say.length);

let typed = null;
function card(it, p) { const L = [['em', `ITEM INFO · ${it.code}`], ['strong', it.id], ['em', 'E.B.T APPROVED'], ['hr', ''], ['div', 'AISLE', it.sec], ['div', 'SIZE', it.size], ['div', 'KIND', it.note], ['div', 'PTS', `+${p}${S.combo > 1 ? '  COMBO x' + S.combo : ''}`]]; S.cardLines = L; typed = { L, n: 0, total: L.reduce((a, l) => a + (l[2] ?? l[1]).length, 0) }; $('card').innerHTML = L.map((l) => (l[0] === 'hr' ? '<hr>' : l[0] === 'div' ? `<div><u>${l[1]}</u><s style="text-decoration:none"></s></div>` : `<${l[0]}></${l[0]}>`)).join(''); $('card').classList.add('on'); $('hud').classList.add('card'); vr.dirty = true; }
function typeOn(dt) { if (!typed) return; typed.n += dt * 95; let left = Math.floor(typed.n); const k = $('card').children; typed.L.forEach((l, i) => { if (l[0] === 'hr') return; const s = l[2] ?? l[1], q = s.slice(0, Math.max(0, left)), e = l[0] === 'div' ? k[i].lastElementChild : k[i]; if (e.textContent !== q) e.textContent = q; left -= s.length; }); if (typed.n > typed.total) typed = null; }
/** the overhead game's tune while you run, faster and with a heartbeat when he is on you: chasing, or you are inside his circle. Never from further off: that would tell you where he is. 40 of its pixels to a metre */
function tune() { const b = S.bully, d = Math.hypot(b.x - S.you.x, b.z - S.you.z), on = b.mode !== 'wait' && !b.hurt && (b.mode === 'chase' || d < b.ring); snd.music(S.state === 'play', on ? d * 40 : null); }
/** the overhead game's ending: once the fanfare is over the receipt adds itself up, a tick at a time, and a flourish on the score */
function addUp(end) {
  const dd = [...$('er').querySelectorAll('dd')].slice(0, 4), to = dd.map((e) => +e.textContent.replace(/\D/g, '')), t0 = performance.now(), put = (i, v) => { const s = Math.round(v).toLocaleString('en-US'); if (dd[i].textContent !== s) dd[i].textContent = s; }; let tick = -1, rang = false; dd.forEach((e, i) => put(i, 0));
  const go = () => { if (S.end !== end || S.state !== 'won' || document.hidden) { dd.forEach((e, i) => put(i, to[i])); return; } const t = (performance.now() - t0) / 1000 - 2.45; let sum = 0; for (let i = 0; i < 3; i++) { const k = Math.max(0, Math.min(1, (t - i * 0.75) / 0.6)); put(i, to[i] * k); sum += to[i] * k; if (k > 0 && k < 1) { const s = i * 12 + Math.floor(k * 12); if (s !== tick) { tick = s; snd.fx.tick(k); } } } put(3, sum); if (t > 2.2) { put(3, to[3]); if (!rang) { rang = true; snd.fx.bonus(); } return; } requestAnimationFrame(go); }; requestAnimationFrame(go);
}
function finish(won) {
  hush(); S.state = won ? 'won' : 'caught'; stow(); document.exitPointerLock?.(); $('touch').hidden = $('deck').hidden = true; $('tip').classList.remove('on'); $('arrow').style.opacity = 0; say('', 0); mode('STOP'); won ? snd.fx.fanfare() : snd.fx.death(); navigator.vibrate?.(won ? [30, 60, 30] : 180);
  if (won) { unlock('paid'); if (!S.chased) unlock('ghost'); if (S.secs < 45) unlock('inout'); } const f = M.finalScore(S.pts, S.secs), total = won ? f.items + f.checkout + f.speed : f.items; let best = 0; try { best = +localStorage.getItem('csd3d-best') || 0; if (total > best) localStorage.setItem('csd3d-best', total); } catch { /* private mode */ }
  const n = (v) => v.toLocaleString('en-US'), rows = won ? [['ITEMS', n(f.items)], ['CHECKOUT', n(f.checkout)], ['SPEED BONUS', n(f.speed)]] : [['ITEMS', `${S.got} OF ${S.items.length}`]]; rows.push(['SCORE', n(total), 1], ['BEST', n(Math.max(best, total))], ['SECRETS', secrets.count + (secrets.fresh.length ? `, ${secrets.fresh.length} NEW` : '')]); showSecrets();
  S.end = { won, head: won ? 'YOU MADE IT' : 'CAUGHT', sub: won ? `BAGGED AND GONE IN ${fmt(S.secs)}.` : S.why || ['HE TOOK THE BAG. AGAIN.', 'SO CLOSE TO DINNER.', 'HE HEARD YOU RUNNING.'][S.got % 3], rows }; $('eh').textContent = S.end.head; $('es').textContent = S.end.sub; $('er').innerHTML = rows.map(([a, b, t]) => `<dt class="${t ? 'tot' : ''}">${a}</dt><dd class="${t ? 'tot' : ''}">${b}</dd>`).join('');
  if (won && !QA && !renderer.xr.isPresenting && !matchMedia('(prefers-reduced-motion: reduce)').matches) addUp(S.end);
  setTimeout(() => { if (!renderer.xr.isPresenting && (S.state === 'won' || S.state === 'caught')) { $('end').hidden = false; $('retry').focus({ preventScroll: true }); } }, QA ? 0 : 900); vr.dirty = true;
}
let bob = 0, stepAt = 0, red = 0; const HP = new THREE.Vector3(), HR = new THREE.Euler(), HQ = new THREE.Quaternion();
/** one step of the game. mv: { x, y, run } from the headset's stick, else null */
export function tick(dt, mv) {
  S.t += dt; U.uFlick.value = M.flickerLevel(S.t); U.uTime.value = S.t;
  if (S.state === 'play') {
    S.secs += dt; let x = 0, y = 0, sp;
    if (mv) { x = mv.x; y = mv.y; sp = Math.min(1, Math.hypot(x, y)) * M.YOU.run * S.scale; } else { const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0); steer(dt); x = k('KeyD', 'KeyD') - k('KeyA', 'KeyA') + stick.x + pad.lx; y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + stick.y + pad.ly; const m = Math.min(1, Math.hypot(x, y)); sp = stick.id !== null || pad.lx || pad.ly ? m * M.YOU.run : m * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? M.YOU.walk : M.YOU.run); }
    if (fight.fast > 0) sp *= GIFTS.drink.speed; if (fight.grip > 0) { x = y = sp = 0; S.you.vx = S.you.vz = 0; }
    if (touch && !mv) { if (Math.abs(rate.x) > 0.01) S.keyed = true; if (!S.keyed) { if (hand.moved(S.yaw, S.pitch)) hand.adopt(S.yaw, S.pitch, !!S.chat); hand.step(dt, SPEEDS[speedAt][1], !!S.chat && !stick.y && !stick.x); S.yaw = hand.yaw; S.pitch = hand.pitch; } }
    const m = Math.hypot(x, y), a = mv ? mv.yaw : touch && !S.keyed ? hand.way : S.yaw, you = S.you; let tx = 0, tz = 0; if (m > 0.01) { const c = Math.cos(a), s = Math.sin(a), ux = x / m, uy = y / m; tx = (ux * c - uy * s) * sp; tz = (-ux * s - uy * c) * sp; }
    // round the end of a shelf: on along the way you were going until the opening, then straight in at full speed
    const co = S.corner; if (co) { if (!(stick.y > 0) || stick.x || co.wait > 0.12) S.corner = null; else { const v = Math.min(sp, co.left / dt); tx = co.x * v - Math.sin(a) * (sp - v); tz = co.z * v - Math.cos(a) * (sp - v); you.vx = tx; you.vz = tz; } }
    const ac = 1 - Math.exp(-dt * (m > 0.01 ? 22 : 26)); you.vx += (tx - you.vx) * ac; you.vz += (tz - you.vz) * ac; const ox = you.x, oz = you.z; you.x += you.vx * dt; you.z += you.vz * dt; M.collide(you, M.YOU.r); folk.push(you, M.YOU.r, tx, tz); M.easeBy(you, ox, oz, tx, tz, dt); you.dx = you.x - ox; you.dz = you.z - oz; if (S.corner) { const c = S.corner, went = you.dx * c.x + you.dz * c.z; c.left -= went; c.wait = went < sp * dt * 0.3 && c.left > 0.05 ? c.wait + dt : 0; if (c.left < 0.02) { S.corner = null; you.vx = -Math.sin(a) * sp; you.vz = -Math.cos(a) * sp; } } you.speed = Math.hypot(you.dx, you.dz) / Math.max(dt, 1e-4);
    bob += you.speed * dt; if (bob - stepAt > (you.speed > 3 ? 1.35 : 0.85)) { stepAt = bob; snd.step(you.speed > 3); }
    folk.step(dt, you, S.bully, S.chat?.p); chatTick(dt); if (S.state !== 'play') return;
    you.talking = !!S.chat; if (!S.hold) { const tell = S.bully.tellT > 0, lung = S.bully.lung > 0, c = S.bully.step(dt, you, S.got, S.scale); if (!tell && S.bully.tellT > 0) snd.fx.windup(); if (!lung && S.bully.lung > 0) snd.fx.lunge(); if (S.bully.entered) { S.bully.entered = false; S.cameIn = true; snd.door(); snd.fx.door(); snd.fx.alert(); say('HE JUST WALKED IN.', 2.4); } if (S.bully.spotted) { S.bully.spotted = false; if (S.secs - (S.sp0 || -99) > 9 || S.secs < 2) { S.sp0 = S.secs; snd.fx.spot(); say(S.bully.sees ? 'HE SEES YOU. RUN.' : 'HE HEARD YOU.', 1.8); } } if (S.bully.quit) { S.bully.quit = false; say('YOU LOST HIM.', 1.8); } if (S.bully.mode === 'chase') S.chased = true; if (c === 'caught') { gotYou(); if (S.state !== 'play') return; } } fightTick(dt); if (S.state !== 'play') return;
    const d = Math.hypot(S.bully.x - you.x, S.bully.z - you.z); S.near = S.bully.mode === 'wait' || S.bully.hurt ? 0 : Math.max(0, Math.min(1, (S.bully.ring + 0.5 - d) / (M.BULLY.circle * 0.8)));
    // at a register with everything: the cashier starts ringing you up, and holds him back once if nobody has yet
    if (S.got === S.items.length && !S.paid) { const k = M.PADS.findIndex((p) => Math.hypot(p.x - you.x, p.z - you.z) < p.r); if (k < 0) S.greeted = false; else if (!S.greeted) { S.greeted = true; if (!S.shout && S.bully.mode !== 'wait') hold(4.5); speak(folk.list.find((p) => p.reg === k)); } }
    if (msgT > 0 && (msgT -= dt) <= 0) say('', 0);
  } else S.near *= Math.exp(-dt * 3);
  red += (S.near - red) * Math.min(1, dt * 2.2);
  if (toastT > 0 && S.state !== 'pause' && (toastT -= dt) <= 0) { $('toast').classList.remove('on'); S.toastV = ''; vr.dirty = true; }
  // food close by: it lights up, a chime, and an arrow with its name (or "other side")
  if (S.glow && S.state !== 'pause') { const n = S.glow.step(dt, S.t, S.you, S.items, S.models, boost, S.state === 'play'); if (n && S.state === 'play') { const key = n.it.id + n.same; if (S.t - (S.told[key] ?? -99) > 10 && S.hint?.it !== n.it) { snd.close(n.same); navigator.vibrate?.(18); vr.nudge?.(); } S.told[key] = S.t; } if ((n?.it !== S.hint?.it) || n?.same !== S.hint?.same) vr.dirty = true; S.hint = n; }
  if (S.held) { const h = S.held; h.t += dt; const g = h.g, k = Math.min(1, h.t / 0.38), e = 1 - Math.pow(1 - k, 3), out = Math.max(0, Math.min(1, (h.t - HAND_T) / 0.3)), u = g.userData, s = Math.min(1.25, 0.15 / u.r); if (h.from) { HP.set(0, 0.03, -0.08); } else { const a = Math.min(1, camera.aspect); HP.set(-0.125 * a - 0.01, 0.0 - out * 0.4, -0.52); } HR.set(0.12, Math.sin(h.t * 1.5 - 0.35) * 1.15, 0.05); HQ.setFromEuler(HR); g.quaternion.copy(S.q0).slerp(HQ, e); g.scale.setScalar((1 + (s - 1) * e) * (h.from ? 1 - out : 1)); HP.sub(_v.set(u.c.x, u.c.y, u.c.z).multiplyScalar(g.scale.x).applyQuaternion(g.quaternion)); g.position.copy(S.p0).lerp(HP, e); typeOn(dt); if (h.t > HAND_T + 0.3) stow(); }
}
const caps = [...document.querySelectorAll('#deck [data-k]')]; for (const c of caps) { c.onpointerdown = (e) => { e.preventDefault(); keys.add(c.dataset.k); }; c.onpointerup = c.onpointerleave = c.onpointercancel = () => keys.delete(c.dataset.k); }
/** the button, in words: what the headset's wrist says too */
const toolLine = () => (fight.grip > 0 ? 'HIT HIM!' : fight.label);
let toolWas = '', hotTill = 0;   // (lit for half a second at least, so it never flickers when he walks along the edge of your aim)
function toolFrame() {
  const on = S.state === 'play' && !renderer.xr.isPresenting, el = $('hit'); if (el.hidden === on) el.hidden = !on; for (let i = 0; i < Math.max(pools.length, fight.puddles.length); i++) { const p = fight.puddles[i], m = p ? pool(i) : pools[i]; m.visible = !!p; if (p) { m.position.x = p.x; m.position.z = p.z; } }
  const buff = !on ? '' : fight.safe > 0 ? 'COVERED ' + Math.ceil(fight.safe) : fight.fast > 0 ? 'FAST ' + Math.ceil(fight.fast) : '', aura = on && fight.safe > 0.5; if ($('buff').textContent !== buff) $('buff').textContent = buff; $('buff').classList.toggle('on', !!buff); $('aura').classList.toggle('on', aura);
  if (!on) return; const a = aimNow(); if (fight.hot(a, about() && !S.bully.hurt)) hotTill = S.t + 0.5; const hot = S.t < hotTill && fight.armed, k = [toolLine(), hot, fight.grip > 0, fight.armed, Math.round(fight.charge * 40)].join(); if (k === toolWas) return; toolWas = k; el.className = (hot ? 'hot ' : '') + (fight.grip > 0 ? 'grip ' : '') + (fight.armed ? 'armed' : ''); el.lastElementChild.textContent = toolLine(); el.style.setProperty('--full', fight.pocket.length ? 1 : fight.charge.toFixed(3));
}
/** the list of secrets: a receipt. A name you don't have yet is a hint */
function showSecrets() { $('slist').innerHTML = SECRETS.map(([id, name, how]) => `<li class="${secrets.have.has(id) ? 'got' : ''}"><b>${name}</b><small>${secrets.have.has(id) ? how : '?'}</small></li>`).join(''); for (const e of document.querySelectorAll('.seen')) e.textContent = 'SECRETS ' + secrets.count; $('scount').textContent = secrets.count + ' FOUND'; }
let secFrom = 'title'; const openSecrets = (from) => { secFrom = from; showSecrets(); $(from).hidden = true; $('sec').hidden = false; $('sback').focus({ preventScroll: true }); }; $('sback').onclick = () => { $('sec').hidden = true; $(secFrom).hidden = false; };
for (const id of ['title', 'pause', 'end']) document.querySelector(`#${id} .seen`).onclick = () => openSecrets(id); showSecrets();
function hudFrame() { toolFrame();
  if (!touch) for (const c of caps) { const on = keys.has(c.dataset.k) || (c.dataset.k === 'KeyW' && keys.has('ArrowUp')) || (c.dataset.k === 'KeyS' && keys.has('ArrowDown')); if (on !== c.on) { c.on = on; c.classList.toggle('on', on); } }
  if (S.state === 'play' && S.t - mapAt > 0.045 || mapAt > S.t || !mapAt) { mapAt = S.t || 0.001; drawMap(mapC, mapView(S.yaw), !!S.big); }
  const t = S.state === 'play' && !S.held && !S.chat ? target() || person() : null; if (t !== S.aim) { S.aim = t; $('tip').classList.toggle('on', !!t); $('grab').classList.toggle('on', !!t); if (t) $('tip').innerHTML = t.code ? `${t.id}<small>${touch ? 'TAP GRAB' : 'CLICK OR SPACE TO GRAB'}</small>` : `${t.name}<small>${touch ? 'TAP TALK' : 'CLICK OR SPACE TO TALK'}</small>`; $('grab').textContent = t && !t.code ? 'TALK' : 'GRAB'; }
  const sh = $('show'), hi = S.hint, pt = hi ? hi.it : S.show?.it, up = S.state === 'play' && pt && !pt.got && !S.chat && !S.held && t !== pt; sh.classList.toggle('near', !!hi); if (up) { const dx = pt.x - S.you.x, dz = pt.z - S.you.z, a = Math.atan2(dx * Math.cos(S.yaw) - dz * Math.sin(S.yaw), -(dx * Math.sin(S.yaw) + dz * Math.cos(S.yaw))); sh.style.opacity = hi ? 1 : Math.min(1, S.show.t); sh.firstElementChild.style.transform = `rotate(${a}rad)`; const tx = pt.id + (hi && !hi.same ? ': OTHER SIDE OF THIS SHELF' : hi ? ' RIGHT HERE' : ''); if (sh.lastElementChild.textContent !== tx) sh.lastElementChild.textContent = tx; } else sh.style.opacity = 0;
  // where he is, when he is close and you can't see him
  const ar = $('arrow'); if (S.state === 'play' && S.near > 0.08) { const dx = S.bully.x - S.you.x, dz = S.bully.z - S.you.z, a = Math.atan2(dx * Math.cos(S.yaw) - dz * Math.sin(S.yaw), -(dx * Math.sin(S.yaw) + dz * Math.cos(S.yaw))), off = Math.abs(a) > 0.55 || !S.bully.sees; ar.style.opacity = off ? 0.35 + 0.65 * S.near : 0; const rx = Math.min(innerWidth * 0.36, 250), ry = Math.min(innerHeight * 0.3, 210), X = Math.sin(a) * rx, Y = -Math.cos(a) * ry; ar.firstElementChild.style.transform = `translate(${X}px,${Y}px) rotate(${a}rad)`; ar.lastElementChild.style.transform = `translate(calc(${X * 0.86}px - 50%),calc(${Y * 0.84}px - 50%))`; } else ar.style.opacity = 0;
}
function flatCamera() {
  if (S.state === 'title' || S.state === 'load') { const k = S.t * 0.05; rig.position.set(0, 0, 0); camera.position.set(8.7 - Math.sin(k) * 0.25, 1.6, 9.8); camera.rotation.set(0.02, Math.PI / 2 - 0.1 + Math.sin(S.t * 0.11) * 0.035, 0, 'YXZ'); return; }
  const b = Math.min(1, S.you.speed / 4), p = bob * (Math.PI / 1.1); rig.position.set(S.you.x, 0, S.you.z); rig.rotation.y = 0; camera.position.set(0, M.EYE + Math.sin(p * 2) * 0.007 * b, 0); camera.rotation.set(S.pitch, S.yaw, 0, 'YXZ');   // a small step up and down only: swaying and rolling read as drunk (owner)
}
/** skip what can't be seen: too far into the dark, facing away, or behind a shelf (the shelves reach the ceiling, so a clear line on the floor
 *  plan is the whole test; it is made from a little to each side of you too, so nothing appears late) */
export const cull = () => { camera.getWorldPosition(_e); const X = _e.x, Z = _e.z; for (const m of store.group.children) { if (m.userData.pad) continue; const g = m.geometry.boundingBox; if (!g) continue; const dx = Math.max(g.min.x - X, 0, X - g.max.x), dz = Math.max(g.min.z - Z, 0, Z - g.max.z), d2 = dx * dx + dz * dz, f = m.userData.face; let v = d2 < 34 * 34;
  if (v && f) { v = f.far ? d2 < 49 : true; if (v) v = f.dir === 's' ? Z > f.back - 0.2 : f.dir === 'n' ? Z < f.back + 0.2 : f.dir === 'e' ? X > f.back - 0.2 : X < f.back + 0.2; if (v && d2 > 4) { v = false; for (const [ox, oz] of EYES) { for (const [x, z] of f.pts) if (M.clearLine(X + ox, Z + oz, x, z)) { v = true; break; } if (v) break; } } } m.visible = v; } };
const EYES = [[0, 0], [0.4, 0], [-0.4, 0], [0, 0.4], [0, -0.4]];
export function drawFlat(dt = 1 / 60) { flatCamera(); rig.updateMatrixWorld(true); cull(); camera.getWorldPosition(U.uFPos.value); camera.getWorldDirection(U.uFDir.value); U.uFlash.value += ((S.flash ? 1 : 0) - U.uFlash.value) * Math.min(1, dt * 8); const still = S.state === 'title' || S.state === 'load'; tape.render(scene, camera, { time: S.t, dt, soft: still ? 0.011 : S.state === 'pause' ? 0.007 : S.state === 'play' ? 0 : 0.005, dim: still ? 0.62 : S.state === 'play' ? 1 : 0.6, red: S.state === 'play' ? red : 0 }); }

const vr = new Headset({ THREE, renderer, scene, camera, rig, S, M, U, take, begin, tick, cull, snd, drawBully, start: () => { snd.start(); }, act, hit, toolLine, answer, mapView, drawMap, crowd, toMenu, ended: () => { size(); if (S.state === 'won' || S.state === 'caught') $('end').hidden = false; if (S.state === 'play') { S.state = 'pause'; $('pause').hidden = false; mode('PAUSE'); } document.body.classList.remove('vr'); } });
S.vr = vr; S.api = { begin, take, hit, toMenu, aimNow, clearFight, fight, speak, answer, hush, person, act, folk, crowd, tick, drawFlat, drawBully, target, finish, pause, resume, renderer, scene, camera, rig, store, tape, snd, U, M, THREE, hudFrame, cull };
let last = 0, slow = 0, cnt = 0;
function frame(now, xf) {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60); last = now;
  if (renderer.xr.isPresenting) { vr.frame(dt, xf); tune(); return; }
  if (S.manual) return; gamepad();
  if (S.state !== 'pause') tick(dt); drawBully(S.state === 'pause' ? 0 : dt); crowd(S.state === 'pause' ? 0 : dt); drawFlat(dt); hudFrame(); tune();
  // keep it smooth: a phone that can't hold about 45 frames a second gets a slightly softer picture
  if (S.state === 'play' && dt < 0.05) { cnt++; if (dt > 1 / 44) slow++; if (cnt > 90) { if (slow > 45 && quality > 0.75) { quality = Math.max(0.75, quality * 0.85); size(); } cnt = slow = 0; } }
}
const pauseALittle = () => new Promise((r) => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); });
(async () => {
  await Promise.race([Promise.all(['40px VT323', '40px Anton', '40px "Sedgwick Ave Display"'].map((f) => document.fonts.load(f))), new Promise((r) => setTimeout(r, 4000))]);
  const loader = new GLTFLoader(); loader.setMeshoptDecoder(MeshoptDecoder); const him = buildBully(loader), crew = drawFolk(folk, scene, loader).catch((e) => { console.warn('people', e); return null; }); await store.build(async () => { await new Promise((r) => requestAnimationFrame(r)); await pauseALittle(); }); for (const p of store.pads) p.userData.pad = 1;
  await buildItems(loader); prog(0.9); await him; crew.then((f) => { folkDraw = f; }); await Promise.race([crew, new Promise((r) => setTimeout(r, 6000))]);  prog(1); S.state = 'title'; S.ready = true; mode('STOP'); Object.assign(S.bully, { x: 16, z: 9.9 }); folk.step(0.01, { x: 0, z: 0 }, { x: 99, z: 99, v: 0 }); S.him.o.visible = true; U.uDirect.value = 0;
  $('start').disabled = false; $('start').innerHTML = `<span>${touch ? 'TAP TO START' : 'START'}</span>`; vr.offer($('vr'), () => how('title', true)); renderer.setAnimationLoop(frame);
})().catch((e) => { console.error(e); $('start').innerHTML = '<span>COULD NOT LOAD</span>'; $('keys').textContent = 'Reload the page to try again.'; });

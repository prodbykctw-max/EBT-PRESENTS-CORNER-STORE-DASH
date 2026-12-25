// Corner Store Dash 3D: the store in first person, one page for phone, computer and Meta Quest (vr.js). The map and the rules are map.js, the
// building is store.js + art.js, the camcorder is post.js. Look: the "Midnight Video" reel the owner sent (Dec 22 2026), our store, our food.
import { MoveStick, TurnHand, landing } from './stick.js';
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
import { Folk, talk, drawFolk } from './people.js';

const $ = (i) => document.getElementById(i), Q = new URLSearchParams(location.search), touch = matchMedia('(pointer: coarse)').matches || Q.has('touch'), QA = Q.has('qa');
const BULLY_H = 1.9, HAND_T = 2.1, REACH = 1.75;
const canvas = $('gl');
let renderer;
try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); } catch (e) { $('start').innerHTML = '<span>NO 3D HERE</span>'; $('keys').textContent = 'This browser has 3D graphics turned off.'; throw e; }
renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.setClearColor(0x000000);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0); scene.fog = new THREE.FogExp2(0x000000, 1 / 36);
const camera = new THREE.PerspectiveCamera(66, 1, 0.04, 60), rig = new THREE.Group(); rig.add(camera); scene.add(rig);
const hemi = new THREE.HemisphereLight(0xfff8f2, 0x3a3630, 1), sun = new THREE.DirectionalLight(0xfff6ee, 1); sun.position.set(0.3, 3, 0.8); scene.add(hemi, sun, sun.target);
const tape = new Tape(renderer, { samples: touch ? 2 : 4, low: touch }), snd = new Sound(), store = new Store(scene, (p) => prog(p * 0.8));
const folk = new Folk(); let folkDraw = null;
const S = window.__dash = { folk, state: 'load', t: 0, secs: 0, you: { x: 12.6, z: 10.35, speed: 0 }, yaw: Math.PI / 2, pitch: -0.05, items: [], got: 0, pts: 0, combo: 0, last: -99, bully: new M.Bully(), scale: 1, flash: false, hold: false, ready: false, near: 0 };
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
  const sh = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.015; scene.add(o, sh); S.him = { o, mixer, act, sh, w: [1, 0, 0], ph: 0 };
}
function drawBully(dt) {
  const h = S.him, b = S.bully; if (!h) return; h.o.position.set(b.x, 0, b.z); h.o.rotation.y = b.yaw; h.sh.position.x = b.x; h.sh.position.z = b.z;
  const v = b.v, run = Math.max(0, Math.min(1, (v - 1.8) / 1.0)), mv = Math.min(1, v / 0.6), w = [1 - mv, mv * (1 - run), mv * run]; ['stand', 'walk', 'run'].forEach((k, i) => { h.w[i] += (w[i] - h.w[i]) * Math.min(1, dt * 9); h.act[k].setEffectiveWeight(h.w[i]); h.act[k].setEffectiveTimeScale(k === 'stand' ? 1 : 1); });
  const plant = run > 0.5 ? 2.45 : 1.25; h.mixer.update(dt * Math.min(2, Math.max(0.35, v / plant))); const p0 = h.ph; h.ph += v * dt; if (Math.floor(p0 / 0.95) !== Math.floor(h.ph / 0.95) && S.state === 'play') { const dx = b.x - S.you.x, dz = b.z - S.you.z, d = Math.hypot(dx, dz); snd.hisStep(d, Math.max(-1, Math.min(1, (dx * Math.cos(S.yaw) - dz * Math.sin(S.yaw)) / Math.max(1, d)))); }
  const [on, fl] = store.light(b.x, b.z), L = 0.5 + Math.min(1.1, (on + fl * U.uFlick.value)) * 0.5; hemi.intensity += (L * 2.3 - hemi.intensity) * Math.min(1, dt * 6); sun.intensity = hemi.intensity * 0.9; sun.position.set(b.x + (camera.matrixWorld.elements[12] - b.x) * 0.25, 3, b.z + (camera.matrixWorld.elements[14] - b.z) * 0.25); sun.target.position.set(b.x, 1.1, b.z);
}

// ---- input ----
const keys = new Set(), stick = { id: null, x: 0, y: 0, ox: 0, oy: 0 }, look = { id: null, x: 0, y: 0 }, edge = { x: 0 }, pad = { x: 0, y: 0, lx: 0, ly: 0, b: {} };
// ---- the instruction card: one row a thing, worded for how you are playing ----
const K = (t) => `<kbd>${t}</kbd>`, HOW = {
  touch: [`${K('LEFT STICK')} MOVES YOU. SMALL PUSH = SNEAK<br>${K('SWIPE')} THE RIGHT SIDE = HARD TURN`, `IT GLOWS UP CLOSE. TAP ${K('GRAB')}<br>GRAB FAST = COMBO X2, X3`, `STAY OUT OF HIS RED CIRCLE<br>IT'S ON THE MAP. HE HEARS RUNNING`, `THE CASHIER TAKES E.B.T ONLY<br>TAP ${K('TALK')} NEAR PEOPLE FOR HELP`],
  desk: [`${K('W')} ${K('A')} ${K('S')} ${K('D')} RUN, HOLD ${K('SHIFT')} TO SNEAK<br>${K('MOUSE')} OR ${K('LEFT')} ${K('RIGHT')} LOOK AROUND`, `FOOD GLOWS WHEN YOU'RE CLOSE. ${K('SPACE')} OR CLICK TO GRAB<br>GRAB FAST = COMBO X2, X3`, `STAY OUT OF HIS RED CIRCLE. ${K('M')} = BIG MAP<br>HE HEARS YOU RUN`, `BRING IT ALL TO A CASHIER, PAY WITH E.B.T<br>${K('SPACE')} NEAR PEOPLE TO ASK FOR HELP. ${K('P')} = PAUSE`],
  vr: [`${K('LEFT STICK')} WALK, ${K('RIGHT STICK')} TURN<br>BARE HANDS: LEFT PINCH AND PUSH WALKS, RIGHT PINCH AND PULL TURNS`, `FOOD GLOWS WHEN YOU'RE CLOSE. REACH AND PULL THE ${K('TRIGGER')} OR PINCH`, `STAY OUT OF HIS RED CIRCLE. THE MAP IS ON YOUR LEFT WRIST<br>HE HEARS YOU RUN`, `BRING IT ALL TO A CASHIER, PAY WITH E.B.T<br>${K('A')} AND ${K('B')} ANSWER. ${K('Y')} = MENU`] };
let howFrom = 'title', howVR = false;
function how(from, inVR = false) { howFrom = from; howVR = inVR; $('title').hidden = $('pause').hidden = true; $('rows').innerHTML = HOW[inVR ? 'vr' : touch ? 'touch' : 'desk'].map((t, i) => `<li><i><span>${i + 1}</span></i><p><b>${['<u>MOVE</u> THROUGH THE STORE', '<u>GRAB</u> ALL 7 ON YOUR LIST', '<u>DODGE</u> THE BULLY', '<u>PAY</u> TO WIN'][i]}</b><small>${t}</small></p></li>`).join(''); $('go').innerHTML = `<span>${from === 'pause' ? 'KEEP RUNNING' : inVR ? 'START IN HEADSET' : 'START RUN'}</span>`; $('back').textContent = from === 'pause' ? 'BACK' : 'MAIN MENU'; $('how').hidden = false; $('how').scrollTop = 0; $('go').focus({ preventScroll: true }); }
const howBack = () => { $('how').hidden = true; $(howFrom).hidden = false; $(howFrom === 'pause' ? 'resume' : 'start').focus({ preventScroll: true }); };
const howGo = () => { if (howFrom === 'pause') { $('how').hidden = true; resume(); } else if (howVR) { snd.start(); vr.enter(); } else start(); };
/** back to the title, with the store as it was when the page opened */
function toMenu() {
  hush(); stow(); S.show = S.hint = null; keys.clear(); letGoAll(); edge.x = rate.x = rate.y = 0; document.exitPointerLock?.(); say('', 0); S.state = 'title'; S.held = null; red = 0;
  for (const it of S.items) { S.models[it.id].visible = false; S.tags[it.id].visible = false; } for (const p of store.pads) p.visible = false; folk.reset(); S.bully.reset(); Object.assign(S.bully, { x: 16, z: 9.9 }); S.flash = false; $('light').classList.remove('on');
  for (const id of ['how', 'pause', 'end']) $(id).hidden = true; $('touch').hidden = $('deck').hidden = true; $('tip').classList.remove('on'); $('hud').classList.remove('live'); $('arrow').style.opacity = $('show').style.opacity = 0; $('title').hidden = false; mode('STOP'); $('start').focus({ preventScroll: true });
}
addEventListener('keydown', (e) => { if (!$('how').hidden && (e.code === 'Escape' || e.code === 'KeyP') && !e.repeat) { howBack(); return; } if (e.repeat) { if (S.state === 'play' && (e.code.startsWith('Arrow') || e.code === 'Space')) e.preventDefault(); return; } keys.add(e.code); if (S.state === 'play') { if (e.code === 'KeyF') light(); if (e.code === 'KeyM') bigMap(!S.big); if (e.code === 'Digit1' || e.code === 'Digit2') answer(+e.code.slice(5) - 1); if (e.code === 'KeyE' || e.code === 'Space') { e.preventDefault(); grab(); } if (e.code === 'Escape' || e.code === 'KeyP') pause(); if (e.code.startsWith('Arrow')) e.preventDefault(); } });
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
function gamepad() { const g = [...(navigator.getGamepads?.() || [])].find((q) => q && q.connected && q.mapping === 'standard'); if (!g) { pad.x = pad.y = pad.lx = pad.ly = 0; pad.on = null; return; } const two = (x, y) => { const m = Math.hypot(x, y); if (m < 0.16) return [0, 0]; const n = Math.min(1, (m - 0.16) / 0.78) / m; return [x * n, y * n]; }, [a, b] = two(g.axes[0], g.axes[1]), [c, d] = two(g.axes[2], g.axes[3]), cv = (v) => Math.sign(v) * Math.pow(Math.abs(v), TURN.curve); { const was = { a: padStick.a, m: padStick.m }, r = padStick.read(a * 40, b * 40); if (r.m || c || d) pad.on = g; if (S.state === 'play') clicks(was, r); pad.lx = Math.sin(r.a) * r.m; pad.ly = Math.cos(r.a) * r.m; } pad.x = cv(c); pad.y = Math.abs(d) < Math.abs(c) * TURN.flat ? 0 : -cv(d); const hit = (i) => { const p = !!g.buttons[i]?.pressed, f = p && !pad.b[i]; pad.b[i] = p; return f; }; if (hit(0) | hit(7) | hit(2)) { if (S.state === 'play') grab(); else if (S.state === 'pause') { $('how').hidden = true; resume(); } else if (S.state === 'title' && $('how').hidden) how('title'); else if (S.state === 'title') howGo(); else if (!$('end').hidden) start(); } if (hit(3)) if (S.state === 'play') light(); if (hit(9)) if (S.state === 'play') pause(); else if ($('how').hidden) resume(); else howBack(); }
const turn = (dx, dy, k) => { S.yaw -= dx * k; S.pitch = Math.max(-1.2, Math.min(1.1, S.pitch - dy * k)); };
addEventListener('mousemove', (e) => { if (S.state !== 'play' || touch) return; turn(Math.max(-160, Math.min(160, e.movementX)), Math.max(-160, Math.min(160, e.movementY)) * 0.8, 0.0034 * SPEEDS[speedAt][1]);
  // the browser did not give us the mouse: resting it near a side of the picture keeps you turning that way
  const u = e.clientX / innerWidth * 2 - 1; edge.x = locked || Math.abs(u) < 0.6 ? 0 : Math.sign(u) * Math.min(1, (Math.abs(u) - 0.6) / 0.32) * 0.8; });
document.addEventListener('mouseleave', () => { edge.x = 0; });
canvas.addEventListener('mousedown', (e) => { if (S.state !== 'play' || touch) return; if (!locked) lock(); if (e.button === 0) grab(); });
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
const light = () => { S.flash = !S.flash; $('light').classList.toggle('on', S.flash); snd.tick(); };
$('light').onclick = light; $('grab').onpointerdown = (e) => { e.preventDefault(); grab(); }; $('tpause').onclick = () => pause();
for (const id of ['grab', 'light']) $(id).addEventListener('touchstart', (e) => { if (S.state === 'play' && look.id === null) lookFrom(e.changedTouches[0], e, 99); }, { passive: true });   // a thumb that starts on a button still turns when it swipes

// ---- the run ----
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
let msgT = 0; const say = (t, sec = 2.6) => { S.say = t; $('msg').textContent = t; $('msg').classList.toggle('on', !!t); msgT = sec; vr.dirty = true; };
function drawList() { $('list').innerHTML = `<b>E.B.T LIST ${S.got}/${S.items.length}</b>` + S.items.map((i) => `<span class="${i.got ? 'got' : ''}">${i.id}</span>`).join(''); $('score').textContent = 'SCORE ' + String(S.pts).padStart(5, '0'); vr.dirty = true; }
// ---- the map: always in the corner; tap it or press M for the big one with the section names ----
const mapEl = $('map'), mapC = mapEl.firstElementChild; let mapAt = 0;
const bigMap = (on) => { if (S.big === on) return; S.big = on; mapEl.classList.toggle('big', on); mapEl.setAttribute('aria-label', on ? 'Close the map' : 'Store map'); mapC.width = on ? 1140 : 380; mapC.height = on ? 1086 : 362; mapAt = 0; };
const mapView = (yaw) => ({ x: S.you.x, z: S.you.z, yaw, him: S.bully.mode === 'wait' ? null : S.bully, items: S.items, show: S.show?.it, all: S.got === S.items.length });
mapEl.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); bigMap(!S.big); };
const mode = (m) => { mapEl.hidden = m !== 'PLAY' || renderer.xr.isPresenting; if (m !== 'PLAY') bigMap(false); $('hud').classList.toggle('off', m !== 'PLAY'); vr.dirty = true; };
export function begin(seed) {
  const r = seed === undefined ? Math.random : ((s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; })(seed);
  Object.assign(S, { state: 'play', secs: 0, got: 0, pts: 0, combo: 0, comboMax: 1, last: -99, held: null, near: 0, flash: false, items: M.placeItems(r), yaw: 0, pitch: -0.04 }); folk.reset(); $('chat').hidden = true; $('hud').classList.remove('talk'); Object.assign(S, { chat: null, shout: false, show: null, hint: null, told: {}, paid: 0, greeted: false }); Object.assign(S.you, { x: M.SPAWN.x, z: M.SPAWN.z, speed: 0, vx: 0, vz: 0 }); letGoAll(); hand.set(S.yaw, S.pitch); S.corner = null; S.keyed = false; rate.x = rate.y = edge.x = 0; S.bully.rand = r; S.bully.reset(); S.bully.spotted = false; $('light').classList.remove('on');
  for (const it of S.items) { const g = S.models[it.id], t = S.tags[it.id]; scene.attach(g); g.position.set(it.x, it.y, it.z); g.quaternion.identity(); g.rotation.set(0, (it.x * 7 % 1 - 0.5) * 0.3, 0); g.scale.setScalar(1); g.visible = true; t.visible = true; t.position.set(it.x + 0.19, it.y + 0.065, it.z + 0.05); t.rotation.set(-0.12, -0.1, 0); boost(g, 0.28); it.top = it.y + g.userData.h * 0.55; }
  for (const id of ['title', 'how', 'pause', 'end']) $(id).hidden = true; $('hud').classList.add('live'); $('touch').hidden = !touch || renderer.xr.isPresenting; $('deck').hidden = touch || renderer.xr.isPresenting; $('card').classList.remove('on'); for (const p of store.pads) p.visible = false; mode('PLAY'); drawList(); say('GRAB YOUR LIST. HE\'S PARKING RIGHT NOW.', 4.5); vr.reset?.();
}
function start() { snd.start(); lock(); begin(Q.has('seed') ? +Q.get('seed') : undefined); }
function pause() { if (S.state !== 'play') return; S.state = 'pause'; keys.clear(); letGoAll(); edge.x = rate.x = rate.y = 0; document.exitPointerLock?.(); $('pause').hidden = false; $('touch').hidden = $('deck').hidden = true; mode('PAUSE'); $('resume').focus({ preventScroll: true }); }
function resume() { if (S.state !== 'pause') return; S.state = 'play'; $('pause').hidden = true; $('touch').hidden = !touch; $('deck').hidden = touch; mode('PLAY'); snd.start(); lock(); }
$('start').onclick = () => how('title'); $('thow').onclick = () => how('title'); $('phow').onclick = () => how('pause'); $('go').onclick = howGo; $('back').onclick = () => (howFrom === 'pause' ? howBack() : toMenu()); $('menu').onclick = $('emenu').onclick = toMenu; $('resume').onclick = resume; $('retry').onclick = start; $('again').onclick = start; $('snd').onclick = () => { snd.start(); snd.set(!snd.on); $('snd').textContent = 'SOUND: ' + (snd.on ? 'ON' : 'OFF'); };
/** the item you could grab right now: close enough and roughly where you are looking (or near a hand, in the headset) */
const _v = new THREE.Vector3(), _d = new THREE.Vector3(), _e = new THREE.Vector3();
function target() { camera.getWorldPosition(_e); camera.getWorldDirection(_d); let best = null, bs = 0; for (const it of S.items) { if (it.got) continue; _v.set(it.x, it.top, it.z).sub(_e); const flat = Math.hypot(_v.x, _v.z), d = _v.length(); if (flat > REACH + 0.25) continue; const c = _v.dot(_d) / d, s = c - d * 0.1; if ((_v.x * _d.x + _v.z * _d.z) / (flat * (Math.hypot(_d.x, _d.z) || 1)) > 0.3 && sameSide(it, _e.x, _e.z) && (!best || s > bs)) { best = it; bs = s; } } return best; }
export function take(it, from) {
  if (!it || it.got || S.state !== 'play') return false; it.got = true; S.got++; S.combo = S.secs - S.last < M.SCORE.combo ? Math.min(M.SCORE.comboMax, S.combo + 1) : 1; S.last = S.secs; S.comboMax = Math.max(S.comboMax, S.combo); const p = it.pts * S.combo; S.pts += p; snd.grab(S.got); navigator.vibrate?.(25);
  if (S.held) stow(); const g = S.models[it.id]; S.tags[it.id].visible = false; S.held = { it, g, t: 0, from, p }; (from || camera).attach(g); S.p0 = g.position.clone(); S.q0 = g.quaternion.clone(); boost(g, 0.5); card(it, p); drawList();
  if (S.got === S.items.length) { for (const q of store.pads) q.visible = true; say('THAT\'S EVERYTHING. GET TO A REGISTER.', 4); }
  return true;
}
function stow() { if (!S.held) return; S.held.g.visible = false; scene.attach(S.held.g); S.held = null; $('card').classList.remove('on'); $('hud').classList.remove('card'); S.cardLines = null; vr.dirty = true; }
/** who you could talk to: a person close by and in front of you */
function person() { camera.getWorldPosition(_e); camera.getWorldDirection(_d); const m = Math.hypot(_d.x, _d.z) || 1; let best = null, bs = 0; for (const p of folk.list) { const x = p.x - S.you.x, z = p.z - S.you.z, d = Math.hypot(x, z), reach = p.job ? 2.5 : 1.8; if (d > reach) continue; const c = (x * _d.x + z * _d.z) / (d * m), q = c - d * 0.12; if (c > 0.7 && (!best || q > bs)) { best = p; bs = q; } } return best; }
const ctx = () => ({ left: S.items.filter((i) => !i.got), near: (i) => Math.hypot(i.x - S.you.x, i.z - S.you.z), shout: !S.shout && S.bully.mode !== 'wait', all: S.got === S.items.length });
export function speak(p, step = 'hi') {
  if (S.state !== 'play') return; const t = talk(p, ctx(), step); S.chat = { p, t, n: 0, first: step === 'hi', left: t.opts?.length ? 1e9 : t.wait || 1.6 }; if (step === 'hi') p.met++; snd.voice(p.seed);
  $('who').textContent = p.name; $('line').textContent = ''; $('opts').innerHTML = ''; (t.opts || []).forEach((o, i) => { const b = document.createElement('button'); b.innerHTML = `<i>${touch ? '' : i + 1}</i>${o.t}`; b.onpointerdown = (e) => { e.preventDefault(); e.stopPropagation(); answer(i); }; $('opts').append(b); }); $('chat').hidden = false; $('hud').classList.add('talk'); if (S.held) stow(); vr.dirty = true;
  if (t.act === 'shout') hold(5.5); if (t.act === 'show') S.show = { it: t.it, t: 14 }; if (t.act === 'pay') { S.bully.stun = Math.max(S.bully.stun, 4); S.paid = 1.1; }
}
const hold = (sec) => { S.shout = true; S.bully.stun = sec; snd.shout(); };
export function answer(i) { const o = S.chat?.t.opts?.[i]; if (o) { snd.tick(); speak(S.chat.p, o.go); } }
export const hush = () => { if (!S.chat) return; S.chat = null; $('chat').hidden = true; $('hud').classList.remove('talk'); vr.dirty = true; };
function chatTick(dt) {
  const c = S.chat; if (S.show && (S.show.t -= dt) <= 0) S.show = null;
  if (S.paid > 0 && (S.paid -= dt) <= 0) { S.paid = 0; hush(); finish(true); return; }
  if (!c) return; c.age = (c.age || 0) + dt; if (Math.abs(rate.x) > 0.05 || S.you.speed > 1) c.age = 9; if (c.first && c.age < 0.55 && !renderer.xr.isPresenting) { const yaw = Math.atan2(S.you.x - c.p.x, S.you.z - c.p.z), q = Math.atan2(Math.sin(yaw - S.yaw), Math.cos(yaw - S.yaw)), e = Math.min(1, dt * 7); S.yaw += q * e; S.pitch += (-0.06 - S.pitch) * e; }   // look at who is talking, once, and never against your own turn
  const L = c.t.say, a = Math.floor(c.n); c.n = Math.min(L.length, c.n + dt * 42); if (Math.floor(c.n) !== a) { $('line').textContent = L.slice(0, Math.floor(c.n)); if (Math.floor(c.n / 4) !== Math.floor(a / 4)) snd.blip(c.p.seed); }
  if (c.n >= L.length) c.left -= dt; if (!S.paid && (c.left <= 0 || Math.hypot(c.p.x - S.you.x, c.p.z - S.you.z) > (c.p.job ? 3.3 : 2.6))) hush();
}
function act() { if (S.state !== 'play' || S.paid) return false; if (S.chat?.t.opts?.length) { if (S.chat.n >= S.chat.t.say.length) answer(0); else S.chat.n = S.chat.t.say.length - 0.01; return true; } const it = target(); if (it) return take(it); const p = person(); if (p) { speak(p); return true; } return false; }
const grab = () => act();
const crowd = (dt) => folkDraw?.(dt, camera.getWorldPosition(_e), S.chat?.p, S.chat && S.chat.n < S.chat.t.say.length);

let typed = null;
function card(it, p) { const L = [['em', `ITEM INFO · ${it.code}`], ['strong', it.id], ['em', 'E.B.T APPROVED'], ['hr', ''], ['div', 'AISLE', it.sec], ['div', 'SIZE', it.size], ['div', 'KIND', it.note], ['div', 'PTS', `+${p}${S.combo > 1 ? '  COMBO x' + S.combo : ''}`]]; S.cardLines = L; typed = { L, n: 0, total: L.reduce((a, l) => a + (l[2] ?? l[1]).length, 0) }; $('card').innerHTML = L.map((l) => (l[0] === 'hr' ? '<hr>' : l[0] === 'div' ? `<div><u>${l[1]}</u><s style="text-decoration:none"></s></div>` : `<${l[0]}></${l[0]}>`)).join(''); $('card').classList.add('on'); $('hud').classList.add('card'); vr.dirty = true; }
function typeOn(dt) { if (!typed) return; typed.n += dt * 95; let left = Math.floor(typed.n); const k = $('card').children; typed.L.forEach((l, i) => { if (l[0] === 'hr') return; const s = l[2] ?? l[1], q = s.slice(0, Math.max(0, left)), e = l[0] === 'div' ? k[i].lastElementChild : k[i]; if (e.textContent !== q) e.textContent = q; left -= s.length; }); if (typed.n > typed.total) typed = null; }
function finish(won) {
  hush(); S.state = won ? 'won' : 'caught'; stow(); document.exitPointerLock?.(); $('touch').hidden = $('deck').hidden = true; $('tip').classList.remove('on'); $('arrow').style.opacity = 0; say('', 0); mode('STOP'); (won ? snd.win : snd.lose).call(snd); navigator.vibrate?.(won ? [30, 60, 30] : 180);
  const f = M.finalScore(S.pts, S.secs), total = won ? f.items + f.checkout + f.speed : f.items; let best = 0; try { best = +localStorage.getItem('csd3d-best') || 0; if (total > best) localStorage.setItem('csd3d-best', total); } catch { /* private mode */ }
  const n = (v) => v.toLocaleString('en-US'), rows = won ? [['ITEMS', n(f.items)], ['CHECKOUT', n(f.checkout)], ['SPEED BONUS', n(f.speed)]] : [['ITEMS', `${S.got} OF ${S.items.length}`]]; rows.push(['SCORE', n(total), 1], ['BEST', n(Math.max(best, total))]);
  S.end = { won, head: won ? 'YOU MADE IT' : 'CAUGHT', sub: won ? `BAGGED AND GONE IN ${fmt(S.secs)}.` : ['HE TOOK THE BAG. AGAIN.', 'SO CLOSE TO DINNER.', 'HE HEARD YOU RUNNING.'][S.got % 3], rows }; $('eh').textContent = S.end.head; $('es').textContent = S.end.sub; $('er').innerHTML = rows.map(([a, b, t]) => `<dt class="${t ? 'tot' : ''}">${a}</dt><dd class="${t ? 'tot' : ''}">${b}</dd>`).join('');
  setTimeout(() => { if (!renderer.xr.isPresenting && (S.state === 'won' || S.state === 'caught')) { $('end').hidden = false; $('retry').focus({ preventScroll: true }); } }, QA ? 0 : 900); vr.dirty = true;
}
let bob = 0, stepAt = 0, heartT = 0, red = 0; const HP = new THREE.Vector3(), HR = new THREE.Euler(), HQ = new THREE.Quaternion();
/** one step of the game. mv: { x, y, run } from the headset's stick, else null */
export function tick(dt, mv) {
  S.t += dt; U.uFlick.value = M.flickerLevel(S.t); U.uTime.value = S.t;
  if (S.state === 'play') {
    S.secs += dt; let x = 0, y = 0, sp;
    if (mv) { x = mv.x; y = mv.y; sp = Math.min(1, Math.hypot(x, y)) * M.YOU.run * S.scale; } else { const k = (a, b) => (keys.has(a) || keys.has(b) ? 1 : 0); steer(dt); x = k('KeyD', 'KeyD') - k('KeyA', 'KeyA') + stick.x + pad.lx; y = k('KeyW', 'ArrowUp') - k('KeyS', 'ArrowDown') + stick.y + pad.ly; const m = Math.min(1, Math.hypot(x, y)); sp = stick.id !== null || pad.lx || pad.ly ? m * M.YOU.run : m * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? M.YOU.walk : M.YOU.run); }
    if (touch && !mv) { if (Math.abs(rate.x) > 0.01) S.keyed = true; if (!S.keyed) { if (hand.moved(S.yaw, S.pitch)) hand.adopt(S.yaw, S.pitch, !!S.chat); hand.step(dt, SPEEDS[speedAt][1], !!S.chat && !stick.y && !stick.x); S.yaw = hand.yaw; S.pitch = hand.pitch; } }
    const m = Math.hypot(x, y), a = mv ? mv.yaw : touch && !S.keyed ? hand.way : S.yaw, you = S.you; let tx = 0, tz = 0; if (m > 0.01) { const c = Math.cos(a), s = Math.sin(a), ux = x / m, uy = y / m; tx = (ux * c - uy * s) * sp; tz = (-ux * s - uy * c) * sp; }
    // round the end of a shelf: on along the way you were going until the opening, then straight in at full speed
    const co = S.corner; if (co) { if (!(stick.y > 0) || stick.x || co.wait > 0.12) S.corner = null; else { const v = Math.min(sp, co.left / dt); tx = co.x * v - Math.sin(a) * (sp - v); tz = co.z * v - Math.cos(a) * (sp - v); you.vx = tx; you.vz = tz; } }
    const ac = 1 - Math.exp(-dt * (m > 0.01 ? 22 : 26)); you.vx += (tx - you.vx) * ac; you.vz += (tz - you.vz) * ac; const ox = you.x, oz = you.z; you.x += you.vx * dt; you.z += you.vz * dt; M.collide(you, M.YOU.r); folk.push(you, M.YOU.r, tx, tz); M.easeBy(you, ox, oz, tx, tz, dt); you.dx = you.x - ox; you.dz = you.z - oz; if (S.corner) { const c = S.corner, went = you.dx * c.x + you.dz * c.z; c.left -= went; c.wait = went < sp * dt * 0.3 && c.left > 0.05 ? c.wait + dt : 0; if (c.left < 0.02) { S.corner = null; you.vx = -Math.sin(a) * sp; you.vz = -Math.cos(a) * sp; } } you.speed = Math.hypot(you.dx, you.dz) / Math.max(dt, 1e-4);
    bob += you.speed * dt; if (bob - stepAt > (you.speed > 3 ? 1.35 : 0.85)) { stepAt = bob; snd.step(you.speed > 3); }
    folk.step(dt, you, S.bully, S.chat?.p); chatTick(dt); if (S.state !== 'play') return;
    you.talking = !!S.chat; if (!S.hold) { const c = S.bully.step(dt, you, S.got, S.scale); if (S.bully.entered) { S.bully.entered = false; snd.door(); say('HE JUST WALKED IN.', 2.4); } if (S.bully.spotted) { S.bully.spotted = false; if (S.secs - (S.sp0 || -99) > 9 || S.secs < 2) { S.sp0 = S.secs; snd.spotted(); say(S.bully.sees ? 'HE SEES YOU. RUN.' : 'HE HEARD YOU.', 1.8); } } if (S.bully.quit) { S.bully.quit = false; say('YOU LOST HIM.', 1.8); } if (c === 'caught') { finish(false); return; } }
    const d = Math.hypot(S.bully.x - you.x, S.bully.z - you.z); S.near = S.bully.mode === 'wait' ? 0 : Math.max(0, Math.min(1, (S.bully.ring + 0.5 - d) / (M.BULLY.circle * 0.8))); heartT -= dt; if (S.near > 0.05 && heartT <= 0) { snd.heart(S.near); heartT = 1.15 - 0.45 * S.near; }
    // at a register with everything: the cashier starts ringing you up, and holds him back once if nobody has yet
    if (S.got === S.items.length && !S.paid) { const k = M.PADS.findIndex((p) => Math.hypot(p.x - you.x, p.z - you.z) < p.r); if (k < 0) S.greeted = false; else if (!S.greeted) { S.greeted = true; if (!S.shout && S.bully.mode !== 'wait') hold(4.5); speak(folk.list.find((p) => p.reg === k)); } }
    if (msgT > 0 && (msgT -= dt) <= 0) say('', 0);
  } else S.near *= Math.exp(-dt * 3);
  red += (S.near - red) * Math.min(1, dt * 2.2);
  // food close by: it lights up, a chime, and an arrow with its name (or "other side")
  if (S.glow && S.state !== 'pause') { const n = S.glow.step(dt, S.t, S.you, S.items, S.models, boost, S.state === 'play'); if (n && S.state === 'play') { const key = n.it.id + n.same; if (S.t - (S.told[key] ?? -99) > 10 && S.hint?.it !== n.it) { snd.close(n.same); navigator.vibrate?.(18); vr.nudge?.(); } S.told[key] = S.t; } if ((n?.it !== S.hint?.it) || n?.same !== S.hint?.same) vr.dirty = true; S.hint = n; }
  if (S.held) { const h = S.held; h.t += dt; const g = h.g, k = Math.min(1, h.t / 0.38), e = 1 - Math.pow(1 - k, 3), out = Math.max(0, Math.min(1, (h.t - HAND_T) / 0.3)), u = g.userData, s = Math.min(1.25, 0.15 / u.r); if (h.from) { HP.set(0, 0.03, -0.08); } else { const a = Math.min(1, camera.aspect); HP.set(-0.125 * a - 0.01, 0.0 - out * 0.4, -0.52); } HR.set(0.12, Math.sin(h.t * 1.5 - 0.35) * 1.15, 0.05); HQ.setFromEuler(HR); g.quaternion.copy(S.q0).slerp(HQ, e); g.scale.setScalar((1 + (s - 1) * e) * (h.from ? 1 - out : 1)); HP.sub(_v.set(u.c.x, u.c.y, u.c.z).multiplyScalar(g.scale.x).applyQuaternion(g.quaternion)); g.position.copy(S.p0).lerp(HP, e); typeOn(dt); if (h.t > HAND_T + 0.3) stow(); }
}
const caps = [...document.querySelectorAll('#deck [data-k]')]; for (const c of caps) { c.onpointerdown = (e) => { e.preventDefault(); keys.add(c.dataset.k); }; c.onpointerup = c.onpointerleave = c.onpointercancel = () => keys.delete(c.dataset.k); }
function hudFrame() {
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

const vr = new Headset({ THREE, renderer, scene, camera, rig, S, M, U, take, begin, tick, cull, snd, drawBully, start: () => { snd.start(); }, light, act, answer, mapView, drawMap, crowd, toMenu, ended: () => { size(); if (S.state === 'won' || S.state === 'caught') $('end').hidden = false; if (S.state === 'play') { S.state = 'pause'; $('pause').hidden = false; mode('PAUSE'); } document.body.classList.remove('vr'); } });
S.vr = vr; S.api = { begin, take, speak, answer, hush, person, act, folk, crowd, tick, drawFlat, drawBully, target, finish, pause, resume, renderer, scene, camera, rig, store, tape, U, M, THREE, hudFrame, cull };
let last = 0, slow = 0, cnt = 0;
function frame(now, xf) {
  const dt = Math.min(0.05, last ? (now - last) / 1000 : 1 / 60); last = now;
  if (renderer.xr.isPresenting) { vr.frame(dt, xf); snd.music(); return; }
  if (S.manual) return; gamepad();
  if (S.state !== 'pause') tick(dt); drawBully(S.state === 'pause' ? 0 : dt); crowd(S.state === 'pause' ? 0 : dt); drawFlat(dt); hudFrame(); snd.music();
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

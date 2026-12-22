// Meta Quest: the same page, in the headset's own browser, no download (the way CREASE's VR works). Sticks to run and turn, reach out and grab
// with a trigger, a grip or a bare-hand pinch. No sticks with bare hands: pinch the left hand and push it the way you want to go.

const DEADZ = 0.16, SNAP = Math.PI / 6;
export class Headset {
  constructor(o) { Object.assign(this, o); this.dirty = true; this.src = []; this.vig = 0; this.pin = {}; this.S.scaleVR = 0.72; }
  async offer(btn) { this.btn = btn; let ok = false; try { ok = !!(await navigator.xr?.isSessionSupported?.('immersive-vr')); } catch { /* no headset */ } this.supported = ok; btn.hidden = !ok; btn.onclick = () => this.enter(); }
  build() {
    if (this.built) return; this.built = true; const { THREE, camera, rig, renderer, scene } = this;
    const panel = (w, h, pw, ph) => { const c = document.createElement('canvas'); c.width = pw; c.height = ph; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false })); m.renderOrder = 20; m.userData = { c, g: c.getContext('2d'), t }; return m; };
    this.hud = panel(1.15, 0.62, 1150, 620); this.hud.position.set(0, 0.02, -1.35); camera.add(this.hud);         // PLAY / SP / messages, like the camcorder's own
    this.list = panel(0.2, 0.25, 400, 500); this.info = panel(0.34, 0.25, 680, 500); this.info.visible = false; scene.add(this.info);
    this.board = panel(1.7, 1.2, 1360, 960); this.board.visible = false; scene.add(this.board);
    // comfort: the edges of the view close in softly while the stick moves you
    const g = new THREE.RingGeometry(0.16, 1.4, 48, 6), a = [], p = g.attributes.position; for (let i = 0; i < p.count; i++) { const r = Math.hypot(p.getX(i), p.getY(i)); a.push(0, 0, 0, Math.min(1, Math.max(0, (r - 0.17) / 0.12))); } g.setAttribute('color', new THREE.Float32BufferAttribute(a, 4)); this.ring = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false })); this.ring.position.z = -0.2; this.ring.renderOrder = 15; camera.add(this.ring);
    this.ctl = [0, 1].map((i) => { const ray = renderer.xr.getController(i), grip = renderer.xr.getControllerGrip(i), hand = renderer.xr.getHand(i); rig.add(ray, grip, hand); const glove = new THREE.Mesh(new THREE.CapsuleGeometry(0.026, 0.075, 4, 10), new THREE.MeshLambertMaterial({ color: 0x2a2b31, emissive: 0x17161c })); glove.rotation.x = -Math.PI / 2.6; grip.add(glove); const c = { ray, grip, hand, glove, i, src: null, joints: [] }; ray.addEventListener('connected', (e) => { c.src = e.data; glove.visible = !e.data.hand; this.dirty = true; }); ray.addEventListener('disconnected', () => { c.src = null; }); return c; });
    this.jg = new THREE.SphereGeometry(1, 8, 6); this.jm = new THREE.MeshLambertMaterial({ color: 0x6b4630, emissive: 0x24160d });
  }
  async enter() {
    if (this.busy || this.renderer.xr.isPresenting) return; this.busy = true;
    try {
      const s = await navigator.xr.requestSession('immersive-vr', { requiredFeatures: ['local-floor'], optionalFeatures: ['hand-tracking', 'bounded-floor'] }); this.start(); this.build(); this.renderer.xr.setReferenceSpaceType('local-floor'); this.renderer.xr.setFoveation(0.6); await this.renderer.xr.setSession(s); this.session = s;
      s.addEventListener('end', () => { this.session = null; this.U.uDirect.value = 0; this.S.scale = 1; this.camera.position.set(0, 0, 0); this.hud.visible = this.ring.visible = false; this.board.visible = this.info.visible = false; this.rig.rotation.y = 0; this.ended(); }); s.addEventListener('visibilitychange', () => { this.away = s.visibilityState !== 'visible'; });
      this.hud.visible = this.ring.visible = true; this.U.uDirect.value = 1; this.S.scale = this.S.scaleVR; document.body.classList.add('vr'); this.begin();
    } catch (e) { this.btn.textContent = 'HEADSET SAID NO. TAP TO TRY AGAIN'; console.warn(e); } finally { this.busy = false; }
  }
  reset() { this.fresh = true; if (this.board) this.board.visible = false; }
  buzz(c, a, ms) { try { c?.src?.gamepad?.hapticActuators?.[0]?.pulse?.(a, ms); } catch { /* none */ } }
  where(c) { const v = c.p || (c.p = new this.THREE.Vector3()); if (c.src?.hand) { const a = c.hand.joints?.['index-finger-tip'], b = c.hand.joints?.['thumb-tip']; if (!a || !b) return null; const q = this.q || (this.q = new this.THREE.Vector3()); a.getWorldPosition(v); b.getWorldPosition(q); const d = v.distanceTo(q); c.pinch = c.pinch ? d < 0.035 : d < 0.02; v.lerp(q, 0.5); return v; } c.pinch = false; c.grip.getWorldPosition(v); return v; }
  frame(dt, xf) {
    const { S, M, THREE, camera, rig, U } = this, head = this.head || (this.head = new THREE.Vector3()), dir = this.dir || (this.dir = new THREE.Vector3()), you = S.you; if (this.away) dt = 0;
    rig.updateMatrixWorld(true); this.renderer.xr.updateCamera(camera);   // (this frame's head, not the last one's)
    const xc = this.renderer.xr.getCamera(); head.setFromMatrixPosition(camera.matrixWorld); if (xc.cameras?.length) { head.set(0, 0, 0); for (const e of xc.cameras) head.add(_t.set(e.matrixWorld.elements[12], e.matrixWorld.elements[13], e.matrixWorld.elements[14])); head.multiplyScalar(1 / xc.cameras.length); }
    dir.set(0, 0, -1).transformDirection(camera.matrixWorld);
    if (this.fresh) { this.fresh = false; const y = Math.atan2(-dir.x, -dir.z); this.turnBy(-y, head); rig.updateMatrixWorld(true); this.shift(you.x - head.x, you.z - head.z, head); }
    // real steps: your head moved in the room, so you did, unless a shelf is there (then the store is pushed back with you)
    if (S.state === 'play') { const p = { x: head.x, z: head.z }; M.collide(p, 0.16); if (Math.hypot(p.x - head.x, p.z - head.z) > 1e-4) this.shift(p.x - head.x, p.z - head.z, head); you.x = head.x; you.z = head.z; }
    let mv = { x: 0, y: 0, yaw: Math.atan2(-dir.x, -dir.z) }, sel = false;
    for (const c of this.ctl) {
      const g = c.src?.gamepad, left = c.src?.handedness !== 'right', at = this.where(c); if (!c.src) continue;
      if (g && !c.src.hand) { const ax = g.axes[2] ?? 0, ay = g.axes[3] ?? 0; if (left) { const m = Math.hypot(ax, ay); if (m > DEADZ) { const k = Math.min(1, (m - DEADZ) / (0.92 - DEADZ)) / m; mv.x = ax * k; mv.y = -ay * k; } } else if (Math.abs(ax) > 0.62) { if (!c.snap) { c.snap = true; this.turnBy(ax > 0 ? -SNAP : SNAP, head); } } else if (Math.abs(ax) < 0.35) c.snap = false; const x = !!g.buttons[4]?.pressed; if (x && !c.x) this.light(); c.x = x; }
      const down = c.src.hand ? c.pinch : !!(g?.buttons[0]?.pressed || g?.buttons[1]?.pressed), first = down && !c.down; c.down = down;
      if (first) sel = true;
      if (c.src.hand) { this.skin(c); if (left && at) { if (first) c.o = at.clone().sub(rig.position); if (down && c.o) { const q = at.clone().sub(rig.position).sub(c.o), m = Math.hypot(q.x, q.z), k = m > 0.02 ? Math.min(1, (m - 0.02) / 0.09) / m : 0, a = mv.yaw; mv.x = (q.x * Math.cos(a) - q.z * Math.sin(a)) * k; mv.y = -(q.x * Math.sin(a) + q.z * Math.cos(a)) * k; } else c.o = null; } else if (at) { if (first) c.o = at.clone(); if (down && c.o) { const q = at.clone().sub(c.o), s = q.x * Math.cos(mv.yaw) - q.z * Math.sin(mv.yaw); if (Math.abs(s) > 0.11) { this.turnBy(s > 0 ? -SNAP : SNAP, head); c.o = at.clone(); } } else c.o = null; } }
      if (first && S.state === 'play' && at) { const it = this.reach(c, at); if (it && this.take(it, c.src.hand ? c.hand.joints['wrist'] || c.grip : c.grip)) { this.buzz(c, 0.7, 70); this.holder = c; } }
    }
    if (sel && (S.state === 'won' || S.state === 'caught') && S.t - (this.endT || 0) > 1.2) { this.begin(); return; }
    const was = S.state, bx = you.x, bz = you.z; if (S.state === 'pause') S.state = 'play'; this.tick(dt, mv); if (S.state === 'play') { this.shift(you.x - bx, you.z - bz, head); } if (was === 'play' && S.state !== 'play') { this.endT = S.t; this.showEnd(head, dir); for (const c of this.ctl) this.buzz(c, S.state === 'won' ? 0.5 : 1, S.state === 'won' ? 120 : 350); }
    if (S.near > 0.3 && S.state === 'play') { this.bt = (this.bt || 0) - dt; if (this.bt <= 0) { this.bt = 1.2 - 0.5 * S.near; for (const c of this.ctl) this.buzz(c, 0.25 * S.near, 40); } }
    this.drawBully(dt); this.vig += ((Math.hypot(mv.x, mv.y) > 0.1 && S.state === 'play' ? 0.72 : 0) - this.vig) * Math.min(1, dt * 5); this.ring.material.opacity = this.vig; this.ring.visible = this.vig > 0.01;
    U.uFPos.value.copy(head); U.uFDir.value.copy(dir); const lc = this.ctl.find((c) => c.src && !c.src.hand && c.src.handedness === 'right'); if (lc) { lc.ray.getWorldPosition(U.uFPos.value); U.uFDir.value.set(0, 0, -1).transformDirection(lc.ray.matrixWorld); } U.uFlash.value += ((S.flash ? 1 : 0) - U.uFlash.value) * Math.min(1, dt * 8);
    this.panels(head); this.cull(); this.renderer.render(this.scene, camera);
  }
  /** what a hand can take: anything within arm's length of it, or pointed at from close by */
  reach(c, at) { const { S, THREE } = this; let best = null, bd = 1e9; const o = new THREE.Vector3(), d = new THREE.Vector3(0, 0, -1), v = new THREE.Vector3(); c.ray.getWorldPosition(o); d.transformDirection(c.ray.matrixWorld); for (const it of S.items) { if (it.got) continue; v.set(it.x, it.top, it.z); const n = v.distanceTo(at); let s = n < 0.42 ? n : 1e9; v.sub(o); const l = v.length(); if (l < 1.9 && v.dot(d) / l > 0.93) s = Math.min(s, 0.4 + l); if (s < bd) { bd = s; best = it; } } return bd < 1e8 ? best : null; }
  turnBy(a, head) { const r = this.rig, c = Math.cos(a), s = Math.sin(a), x = r.position.x - head.x, z = r.position.z - head.z; r.position.x = head.x + x * c + z * s; r.position.z = head.z - x * s + z * c; r.rotation.y += a; }
  shift(x, z, head) { this.rig.position.x += x; this.rig.position.z += z; head.x += x; head.z += z; this.rig.updateMatrixWorld(true); }
  skin(c) { const { THREE } = this, J = c.hand.joints || {}; for (const n in J) { const j = J[n]; if (!j.userData.ball) { const m = j.userData.ball = new THREE.Mesh(this.jg, this.jm); j.add(m); } j.userData.ball.scale.setScalar(Math.max(0.006, (j.jointRadius || 0.008) * 1.02)); } }
  text(m, fn) { const { c, g, t } = m.userData; g.clearRect(0, 0, c.width, c.height); g.textBaseline = 'top'; g.shadowColor = 'rgba(190,170,255,.7)'; g.shadowBlur = 10; g.fillStyle = '#ece8f6'; fn(g, c.width, c.height); t.needsUpdate = true; }
  panels(head) {
    const { S } = this, sec = Math.floor(S.secs); if (this.dirty || sec !== this.sec || S.where !== this.lw) { this.sec = sec; this.dirty = false; S.where = this.M.where(S.you.x, S.you.z); this.lw = S.where;
      this.text(this.hud, (g, w, h) => { g.font = '46px VT323'; g.fillText((S.modeText || 'PLAY') + ' ▶', 60, 40); g.textAlign = 'right'; g.fillText(`SP 0:${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`, w - 60, 40); g.textAlign = 'left'; g.font = '30px VT323'; g.fillText(S.where, 60, 88); if (S.say) { g.font = '42px VT323'; g.textAlign = 'center'; g.fillText(S.say, w / 2, h * 0.72); g.textAlign = 'left'; } });
      this.text(this.list, (g, w, h) => { g.shadowBlur = 0; g.fillStyle = 'rgba(8,6,14,.82)'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe14a'; g.font = '44px VT323'; g.fillText(`E.B.T LIST ${S.got}/${S.items.length}`, 24, 18); g.font = '40px VT323'; S.items.forEach((it, i) => { g.fillStyle = it.got ? '#6f6a80' : '#ece8f6'; g.fillText((it.got ? 'x ' : '- ') + it.id, 24, 76 + i * 48); }); g.fillStyle = '#ece8f6'; g.fillText('SCORE ' + S.pts, 24, 76 + S.items.length * 48 + 10); });
      if (S.cardLines) this.text(this.info, (g, w) => { g.fillStyle = 'rgba(8,6,14,.6)'; g.fillRect(0, 0, w, 500); let y = 20; for (const l of S.cardLines) { g.fillStyle = '#ece8f6'; if (l[0] === 'hr') { g.strokeStyle = '#ece8f6'; g.setLineDash([12, 8]); g.lineWidth = 3; g.beginPath(); g.moveTo(24, y + 14); g.lineTo(w - 24, y + 14); g.stroke(); y += 34; } else if (l[0] === 'strong') { g.font = '76px VT323'; g.fillText(l[1], 24, y); y += 82; } else if (l[0] === 'em') { g.font = '36px VT323'; g.globalAlpha = 0.7; g.fillText(l[1], 24, y); g.globalAlpha = 1; y += 44; } else { g.font = '42px VT323'; g.globalAlpha = 0.65; g.fillText(l[1], 24, y); g.globalAlpha = 1; g.fillText(l[2], 160, y); y += 50; } } });
    }
    const L = this.ctl.find((c) => c.src?.handedness === 'left'); if (L) { const p = L.src.hand ? L.hand.joints?.['wrist'] : L.grip; if (p && this.list.parent !== p) { p.add(this.list); this.list.position.set(0.02, 0.1, 0.03); } this.list.lookAt(head); }
    const h = this.holder; this.info.visible = !!(S.held && h?.p); if (this.info.visible) { this.info.position.copy(h.p); this.info.position.y += 0.2; const dx = head.x - h.p.x, dz = head.z - h.p.z, l = Math.hypot(dx, dz) || 1; this.info.position.x += dz / l * 0.2; this.info.position.z += -dx / l * 0.2; this.info.lookAt(head); }
  }
  showEnd(head, dir) { const e = this.S.end; if (!e) return; this.board.visible = true; const l = Math.hypot(dir.x, dir.z) || 1; this.board.position.set(head.x + dir.x / l * 1.6, head.y - 0.05, head.z + dir.z / l * 1.6); this.board.lookAt(head); this.text(this.board, (g, w, h) => { g.fillStyle = 'rgba(6,4,10,.85)'; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '170px Anton'; g.fillText(e.head, w / 2, 50); g.font = '58px VT323'; g.fillText(e.sub, w / 2, 280); e.rows.forEach(([a, b, t], i) => { g.fillStyle = t ? '#ffe14a' : '#ece8f6'; g.font = (t ? 76 : 58) + 'px VT323'; g.textAlign = 'left'; g.fillText(a, 330, 390 + i * 74); g.textAlign = 'right'; g.fillText(b, w - 330, 390 + i * 74); }); g.fillStyle = '#ff8fc0'; g.textAlign = 'center'; g.font = '62px VT323'; g.fillText('PULL THE TRIGGER OR PINCH TO RUN IT BACK', w / 2, h - 110); g.textAlign = 'left'; }); }
}
import { Vector3 } from '../drive/vendor/three.module.min.js'; const _t = new Vector3();

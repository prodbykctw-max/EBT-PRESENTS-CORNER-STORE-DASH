// All sound is made in the browser: the ceiling's hum, your steps, his steps (from where he is), a slow muffled groove on the menus, and in the
// run the overhead game's own tune and effects (overhead-sound.js), at the overhead game's own loudness.
import { effects, tuneStep, TUNE } from './overhead-sound.js';
import { BULLY } from './map.js';
export class Sound {
  constructor() { this.on = true; this.step8 = 0; this.fx = effects((...a) => this.tone(...a), BULLY.tell); }
  /** the overhead game's one instrument */
  tone(f0, f1, dur, type, gain, when = 0) { const c = this.c; if (!c || !this.on) return; const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + when; o.type = type; o.frequency.setValueAtTime(f0, t); if (f1) o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur); g.gain.setValueAtTime(Math.max(0.0002, gain), t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); o.connect(g); g.connect(this.over); o.start(t); o.stop(t + dur + 0.02); }
  start() { if (this.c) { this.c.resume?.(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = this.c = new AC(), m = this.m = c.createGain(); m.gain.value = this.on ? 0.8 : 0; const k = c.createDynamicsCompressor(); m.connect(k); k.connect(c.destination); this.over = c.createGain(); this.over.gain.value = 1.25; this.over.connect(m);
    const n = this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const hum = c.createGain(); hum.gain.value = 0.007; hum.connect(m); for (const [f, g] of [[120, 1], [240, 0.5], [360, 0.22], [60, 0.7]]) { const o = c.createOscillator(), q = c.createGain(); o.frequency.value = f; q.gain.value = g; o.connect(q); q.connect(hum); o.start(); }
    const a = c.createBufferSource(), lp = c.createBiquadFilter(), ag = c.createGain(); a.buffer = n; a.loop = true; lp.type = 'lowpass'; lp.frequency.value = 320; ag.gain.value = 0.012; a.connect(lp); lp.connect(ag); ag.connect(m); a.start(); this.tune = c.createGain(); this.tune.gain.value = 0.085; const tl = c.createBiquadFilter(); tl.type = 'lowpass'; tl.frequency.value = 1300; this.tune.connect(tl); tl.connect(m); this.next = c.currentTime + 0.3; this.bar = 0; }
  set(on) { this.on = on; if (this.m) this.m.gain.setTargetAtTime(on ? 0.8 : 0, this.c.currentTime, 0.03); }
  note(f, t, len, type, g, out) { const c = this.c, o = c.createOscillator(), q = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); q.gain.setValueAtTime(0, t); q.gain.linearRampToValueAtTime(g, t + 0.015); q.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(q); q.connect(out || this.m); o.start(t); o.stop(t + len + 0.05); }
  hit(t, len, freq, g, pan = 0, type = 'lowpass') { const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), q = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.value = freq; q.gain.setValueAtTime(g, t); q.gain.exponentialRampToValueAtTime(0.0006, t + len); if (p.pan) p.pan.value = pan; s.connect(f); f.connect(q); q.connect(p); p.connect(this.m); s.start(t, Math.random() * 0.8); s.stop(t + len + 0.02); }
  /** called every frame. run: you are in the store (the overhead game's tune); px: how close he is, null when he is not on you. Otherwise the menus' slow groove */
  music(run = false, px = null) { const c = this.c; if (!c || !this.on) return; if (run !== this.run) { this.run = run; this.tune.gain.setTargetAtTime(run ? 0 : 0.085, c.currentTime, run ? 0.08 : 0.4); this.next = this.next8 = c.currentTime + (run ? 0.3 : 0.1); if (run) this.step8 = 0; }
    if (run) { if (this.next8 < c.currentTime) this.next8 = c.currentTime + 0.02; while (this.next8 < c.currentTime + 0.12) { tuneStep((...a) => this.tone(...a), this.fx, this.step8++, px, Math.max(0, this.next8 - c.currentTime)); this.next8 += TUNE.step; } return; }
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05; while (this.next < c.currentTime + 0.5) { const b = this.bar++, t = this.next, ch = [[0, 3, 7, 10], [5, 8, 12, 15], [3, 7, 10, 14], [-2, 2, 5, 9]][Math.floor(b / 8) % 4], F = (n) => 174.6 * Math.pow(2, n / 12); if (b % 8 === 0) for (const n of ch) this.note(F(n), t, 2.6, 'triangle', 0.35, this.tune); if (b % 4 === 0) this.note(F(ch[0] - 24), t, 0.5, 'sine', 0.9, this.tune); if (b % 8 === 5) this.note(F(ch[0] - 24), t, 0.3, 'sine', 0.7, this.tune); if (b % 4 === 2) this.hit(t, 0.09, 1700, 0.022, 0, 'highpass'); if (b % 2) this.note(F(ch[(b >> 1) % 4] + 12), t, 0.35, 'sine', 0.12, this.tune); this.next += 0.29; } }
  step(run) { if (this.c) { this.hit(this.c.currentTime, 0.09, run ? 420 : 300, run ? 0.16 : 0.08); } }
  hisStep(dist, pan) { if (this.c && dist < 16) this.hit(this.c.currentTime, 0.14, 170, 0.75 * Math.pow(1 - dist / 16, 1.7), pan); }
  spotted() { if (this.c) { const t = this.c.currentTime; this.note(98, t, 0.7, 'sawtooth', 0.1); this.note(104, t, 0.7, 'sawtooth', 0.1); } }
  voice(k) { if (this.c) this.note(170 + (k % 7) * 22, this.c.currentTime, 0.12, 'triangle', 0.12); }
  blip(k) { if (this.c) this.note(150 + (k % 7) * 20 + Math.random() * 40, this.c.currentTime, 0.055, 'triangle', 0.07); }
  shout() { if (this.c) { const t = this.c.currentTime; for (const [d, f] of [[0, 330], [0.16, 262]]) { this.note(f, t + d, 0.2, 'sawtooth', 0.13); this.hit(t + d, 0.15, 1300, 0.16); } } }
  door() { if (this.c) { const t = this.c.currentTime; this.note(1318, t, 0.7, 'sine', 0.13); this.note(1047, t + 0.28, 0.9, 'sine', 0.13); } }
  /** food close by: two soft notes up; one low note when it is on the other side of the shelf */
  close(same) { if (this.c) { const t = this.c.currentTime; if (same) { this.note(784, t, 0.3, 'triangle', 0.09); this.note(1175, t + 0.11, 0.45, 'triangle', 0.09); } else this.note(440, t, 0.4, 'triangle', 0.08); } }
  /** fighting back */
  beam() { if (this.c) { const t = this.c.currentTime; this.hit(t, 0.03, 2600, 0.2, 0, 'highpass'); this.note(660, t, 0.9, 'sine', 0.07); this.note(990, t + 0.05, 0.8, 'sine', 0.05); } }
  ow() { if (this.c) { const t = this.c.currentTime, o = this.c.createOscillator(), q = this.c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(210, t); o.frequency.exponentialRampToValueAtTime(96, t + 0.55); q.gain.setValueAtTime(0.16, t); q.gain.exponentialRampToValueAtTime(0.001, t + 0.6); const f = this.c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 700; o.connect(f); f.connect(q); q.connect(this.m); o.start(t); o.stop(t + 0.65); } }
  whoosh() { if (this.c) this.hit(this.c.currentTime, 0.28, 900, 0.2, 0, 'bandpass'); }
  splash() { if (this.c) { const t = this.c.currentTime; this.hit(t, 0.22, 1800, 0.35); this.hit(t + 0.05, 0.3, 700, 0.25); } }
  bonk() { if (this.c) { const t = this.c.currentTime; this.hit(t, 0.12, 420, 0.8); this.note(120, t, 0.18, 'sine', 0.5); this.hit(t + 0.34, 0.3, 150, 0.9); } }
  ready() { if (this.c) { const t = this.c.currentTime; this.note(880, t, 0.12, 'triangle', 0.1); this.note(1320, t + 0.09, 0.22, 'triangle', 0.1); } }
  gift() { if (this.c) { const t = this.c.currentTime; [0, 5, 9, 12].forEach((k, i) => this.note(440 * Math.pow(2, k / 12), t + i * 0.07, 0.3, 'triangle', 0.14)); } }
  secret() { if (this.c) { const t = this.c.currentTime; [0, 7, 12, 16].forEach((k, i) => this.note(587 * Math.pow(2, k / 12), t + i * 0.09, 0.5, 'sine', 0.13)); } }
  /** the controls under your thumb: 1 a direction, 2 flat out, 3 a turn */
  key(k) { if (this.c) { const t = this.c.currentTime; this.hit(t, k === 2 ? 0.05 : 0.028, [0, 1500, 620, 950][k], [0, 0.1, 0.42, 0.2][k]); if (k === 2) this.note(92, t, 0.07, 'sine', 0.3); } }
  tick() { if (this.c) this.note(1900, this.c.currentTime, 0.02, 'square', 0.012); }
}

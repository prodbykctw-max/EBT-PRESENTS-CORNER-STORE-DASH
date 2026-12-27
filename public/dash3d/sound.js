// All sound is made in the browser: the ceiling's hum, your steps, his steps (from where he is), a slow muffled groove, the pickup and the register.
// While he is after you the groove gives way to the overhead game's fast tune (overhead-sound.js), and comes back when he is not.
import { chaseStep, CHASE } from './overhead-sound.js';
export class Sound {
  constructor() { this.on = true; }
  start() { if (this.c) { this.c.resume?.(); return; } const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; const c = this.c = new AC(), m = this.m = c.createGain(); m.gain.value = this.on ? 0.8 : 0; const k = c.createDynamicsCompressor(); m.connect(k); k.connect(c.destination);
    const n = this.noise = c.createBuffer(1, c.sampleRate, c.sampleRate), d = n.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const hum = c.createGain(); hum.gain.value = 0.007; hum.connect(m); for (const [f, g] of [[120, 1], [240, 0.5], [360, 0.22], [60, 0.7]]) { const o = c.createOscillator(), q = c.createGain(); o.frequency.value = f; q.gain.value = g; o.connect(q); q.connect(hum); o.start(); }
    const a = c.createBufferSource(), lp = c.createBiquadFilter(), ag = c.createGain(); a.buffer = n; a.loop = true; lp.type = 'lowpass'; lp.frequency.value = 320; ag.gain.value = 0.012; a.connect(lp); lp.connect(ag); ag.connect(m); a.start(); this.tune = c.createGain(); this.tune.gain.value = 0.085; const tl = c.createBiquadFilter(); tl.type = 'lowpass'; tl.frequency.value = 1300; this.tune.connect(tl); tl.connect(m); this.next = c.currentTime + 0.3; this.bar = 0; }
  set(on) { this.on = on; if (this.m) this.m.gain.setTargetAtTime(on ? 0.8 : 0, this.c.currentTime, 0.03); }
  note(f, t, len, type, g, out) { const c = this.c, o = c.createOscillator(), q = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); q.gain.setValueAtTime(0, t); q.gain.linearRampToValueAtTime(g, t + 0.015); q.gain.exponentialRampToValueAtTime(0.0008, t + len); o.connect(q); q.connect(out || this.m); o.start(t); o.stop(t + len + 0.05); }
  hit(t, len, freq, g, pan = 0, type = 'lowpass') { const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), q = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); s.buffer = this.noise; f.type = type; f.frequency.value = freq; q.gain.setValueAtTime(g, t); q.gain.exponentialRampToValueAtTime(0.0006, t + len); if (p.pan) p.pan.value = pan; s.connect(f); f.connect(q); q.connect(p); p.connect(this.m); s.start(t, Math.random() * 0.8); s.stop(t + len + 0.02); }
  /** one beep of the overhead game's instrument, at its own loudness (the 1.25 undoes the 0.8 everything here goes through) */
  beep(f, len, type, g, t) { const c = this.c, o = c.createOscillator(), q = c.createGain(); o.type = type; o.frequency.setValueAtTime(f, t); q.gain.setValueAtTime(g * 1.25, t); q.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(q); q.connect(this.m); o.start(t); o.stop(t + len + 0.02); }
  /** called every frame: keeps the store music two beats ahead. chase: he sees you or is after you */
  music(chase = false) { const c = this.c; if (!c || !this.on) return; if (chase !== !!this.chase) { this.chase = chase; this.tune.gain.setTargetAtTime(chase ? 0 : 0.085, c.currentTime, chase ? 0.05 : 0.5); this.fast = c.currentTime + 0.05; this.i = 0; }
    if (chase) { if (this.fast < c.currentTime) this.fast = c.currentTime + 0.02; while (this.fast < c.currentTime + 0.12) { chaseStep((f, len, type, g) => this.beep(f, len, type, g, this.fast), this.i++); this.fast += CHASE.step; } }
    if (this.next < c.currentTime) this.next = c.currentTime + 0.05; while (this.next < c.currentTime + 0.5) { const b = this.bar++, t = this.next, ch = [[0, 3, 7, 10], [5, 8, 12, 15], [3, 7, 10, 14], [-2, 2, 5, 9]][Math.floor(b / 8) % 4], F = (n) => 174.6 * Math.pow(2, n / 12); if (b % 8 === 0) for (const n of ch) this.note(F(n), t, 2.6, 'triangle', 0.35, this.tune); if (b % 4 === 0) this.note(F(ch[0] - 24), t, 0.5, 'sine', 0.9, this.tune); if (b % 8 === 5) this.note(F(ch[0] - 24), t, 0.3, 'sine', 0.7, this.tune); if (b % 4 === 2 && !chase) this.hit(t, 0.09, 1700, 0.022, 0, 'highpass'); if (b % 2) this.note(F(ch[(b >> 1) % 4] + 12), t, 0.35, 'sine', 0.12, this.tune); this.next += 0.29; } }
  step(run) { if (this.c) { this.hit(this.c.currentTime, 0.09, run ? 420 : 300, run ? 0.16 : 0.08); } }
  hisStep(dist, pan) { if (this.c && dist < 16) this.hit(this.c.currentTime, 0.14, 170, 0.75 * Math.pow(1 - dist / 16, 1.7), pan); }
  heart(g) { if (this.c) { const t = this.c.currentTime; this.note(52, t, 0.16, 'sine', 0.34 * g); this.note(46, t + 0.2, 0.18, 'sine', 0.24 * g); } }
  spotted() { if (this.c) { const t = this.c.currentTime; this.note(98, t, 0.7, 'sawtooth', 0.1); this.note(104, t, 0.7, 'sawtooth', 0.1); } }
  grab(n) { if (this.c) { const t = this.c.currentTime; [0, 4, 7, 12].forEach((k, i) => this.note(523 * Math.pow(2, (k + n) / 12), t + i * 0.06, 0.35, 'triangle', 0.16)); this.hit(t, 0.12, 2400, 0.05, 0, 'highpass'); } }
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
  win() { if (this.c) { const t = this.c.currentTime; this.hit(t, 0.08, 3000, 0.2, 0, 'highpass'); [0, 4, 7, 12, 16, 19].forEach((k, i) => this.note(392 * Math.pow(2, k / 12), t + 0.1 + i * 0.1, 0.7, 'triangle', 0.17)); } }
  lose() { if (this.c) { const t = this.c.currentTime; this.hit(t, 0.35, 240, 0.7); [0, -1, -3, -8].forEach((k, i) => this.note(196 * Math.pow(2, k / 12), t + 0.1 + i * 0.22, 0.5, 'sawtooth', 0.07)); } }
}

// The overhead game's own sounds and music (standalone/csd.js, "audio"), note for note, for the 3D store (Dec 27 2026, owner: "get the sound
// effects and the music and all of that stuff that's in the overhead game added to my 3-D version"). tests/dash3d.test.mjs plays both lists
// side by side and fails if a note differs: change csd.js first, then here.
// tone(from Hz, to Hz or 0, seconds, wave, loudness, start in seconds)
export const effects = (tone, wind = 0.46) => ({
  pick() { tone(880, 1320, 0.1, 'square', 0.08); },
  alert() { tone(220, 440, 0.18, 'sawtooth', 0.1); tone(220, 440, 0.18, 'sawtooth', 0.08, 0.2); },
  register() { tone(1200, 0, 0.06, 'square', 0.09); tone(1600, 0, 0.1, 'square', 0.09, 0.08); },
  death() { tone(500, 55, 0.85, 'sawtooth', 0.1); },
  start() { tone(392, 0, 0.1, 'square', 0.06); tone(523, 0, 0.12, 'square', 0.06, 0.12); },
  fanfare() {
    const n = (semi, t, d, g) => tone(523.25 * Math.pow(2, semi / 12), 0, d, 'square', g, t);
    for (const [s, t] of [[4, 0], [4, 0.1], [4, 0.2]]) n(s, t, 0.09, 0.07); n(7, 0.3, 0.3, 0.075);
    for (const [s, t] of [[2, 0.68], [2, 0.78], [2, 0.88]]) n(s, t, 0.09, 0.07); n(5, 0.98, 0.3, 0.075);
    n(12, 1.34, 1.0, 0.07); n(0, 1.34, 1.0, 0.045); n(4, 1.34, 1.0, 0.045); n(7, 1.34, 1.0, 0.045);
    tone(65.4, 0, 0.28, 'triangle', 0.12, 0); tone(87.3, 0, 0.28, 'triangle', 0.12, 0.68); tone(65.4, 0, 1.0, 'triangle', 0.13, 1.34);
  },
  tick(k) { tone(900 + 700 * (k || 0), 0, 0.035, 'square', 0.045); },
  bonus() { [0, 4, 7, 12, 16].forEach((s, i) => tone(659 * Math.pow(2, s / 12), 0, 0.1, 'square', 0.07, i * 0.07)); tone(329, 0, 0.4, 'triangle', 0.1, 0); },
  spot() { tone(660, 990, 0.08, 'square', 0.09); tone(990, 0, 0.1, 'square', 0.07, 0.09); },
  windup() { tone(110, 330, wind, 'sawtooth', 0.09); },
  lunge() { tone(260, 70, 0.3, 'sawtooth', 0.12); tone(80, 40, 0.25, 'triangle', 0.15); },
  beat(k) { tone(62, 40, 0.09, 'sine', 0.18 * k); tone(58, 36, 0.09, 'sine', 0.14 * k, 0.14); },
  door() { tone(196, 98, 0.4, 'square', 0.08); tone(130, 65, 0.5, 'sawtooth', 0.07, 0.12); },
});
export const TUNE = { step: 0.17, root: 98, calm: [0, 0, 3, 5, 0, 0, 7, 5], hot: [12, 10, 8, 7, 12, 10, 7, 5] };
/** one step of the tune, `at` seconds from now. px: how far he is in the overhead game's pixels, or null when he is not on you */
export function tuneStep(tone, fx, i, px, at = 0) {
  const hot = px !== null, pat = hot ? TUNE.hot : TUNE.calm, f = TUNE.root * Math.pow(2, pat[i % pat.length] / 12), T = (a, b, c, d, e) => tone(a, b, c, d, e, at);
  if (hot && i % (px < 120 ? 3 : px < 200 ? 4 : 6) === 0) fx.beat(Math.max(0, Math.min(1, (300 - px) / 200)));
  T(f, 0, hot ? 0.09 : 0.12, 'triangle', 0.05); if (i % 4 === 0) T(f * 2, 0, 0.05, 'square', 0.02);
}

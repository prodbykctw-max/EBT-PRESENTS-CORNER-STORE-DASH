// The one thing borrowed from the overhead game (standalone/csd.js, "audio"): its fast tune, note for note, only while he is after you.
// Everything else you hear is the 3D game's own (sound.js). Owner, Dec 27 2026: "the only time we're gonna borrow the fast pace beeping music
// is when ... he's chasing us and when he sees us, other than that revert everything back to how it was." A test checks the notes.
export const CHASE = { step: 0.17, root: 98, notes: [12, 10, 8, 7, 12, 10, 7, 5] };
/** one step of it. tone(Hz, seconds, wave, loudness) */
export function chaseStep(tone, i) { const f = CHASE.root * Math.pow(2, CHASE.notes[i % CHASE.notes.length] / 12); tone(f, 0.09, 'triangle', 0.05); if (i % 4 === 0) tone(f * 2, 0.05, 'square', 0.02); }

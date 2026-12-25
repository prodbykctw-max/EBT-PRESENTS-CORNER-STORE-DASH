// Fighting back (owner, Dec 25 2026: "we need to be able to fight back... if we run from him and he get us we fucked, but as long as we facing him we should
// be able to fight back, and there's a timeout after... three items in a row, a combo, to speed it up", and the people should give you "weapons or
// something... or invulnerability" for answering "something really quick"). Pure data and maths, no three.js: tested in tests/dash3d.test.mjs.
// One button for all of it. It is the first thing in your pocket, or your light when the pocket is empty.
export const LIGHT = {
  reach: 7, cone: 0.72,   // he has to be this near (metres) and this much in front of you (cosine: about 44 degrees each side), with nothing in between
  blind: 4.2,             // seconds he can't see
  cool: 22, fresh: 13,    // seconds to charge again; with Ms. Dee's batteries. Three grabs in a row (combo x3) charge it at once
  beam: 1.1,              // seconds the beam is on: one soft swell, never a flash (CLAUDE.md "No flashing")
};
export const GRIP = { cone: 0.3, time: 1.8 };   // he has hold of you, you are facing him (about 72 degrees each side) and you have something to hit him with: this long to use it
export const GIFTS = {
  sauce: { name: 'HOT SAUCE', aim: true, sec: 6 },          // Unc: thrown in his eyes
  drink: { name: 'ENERGY DRINK', sec: 7, speed: 1.35 },     // Nia
  chicken: { name: 'FROZEN CHICKEN', aim: true, sec: 8 },   // Marcus: knocks him flat
  prayer: { name: 'PRAYER', sec: 8 },                       // Ms. Joy: he can't touch you
  soap: { name: 'DISH SOAP', sec: 5.5, life: 45 },          // Sam: poured out behind you, he slips on it
  battery: { name: 'FRESH BATTERIES', now: true },          // Ms. Dee: the light charges faster for the rest of the run
  page: { name: 'STORE SPEAKER', now: true, sec: 14 },      // Trey: sends him to the far corner
  coupon: { name: 'COUPON', now: true, pts: 300 },          // Mrs. Cole
};
export class Fight {
  constructor() { this.reset(); }
  reset() { return Object.assign(this, { charge: 1, cool: LIGHT.cool, pocket: [], safe: 0, fast: 0, grip: 0, beam: 0, puddles: [], ready: false }); }
  step(dt) {
    this.ready = false; for (const k of ['safe', 'fast', 'beam']) if (this[k] > 0) this[k] = Math.max(0, this[k] - dt);
    if (this.charge < 1) { this.charge = Math.min(1, this.charge + dt / this.cool); this.ready = this.charge === 1; }
    for (const p of this.puddles) p.t -= dt; this.puddles = this.puddles.filter((p) => p.t > 0);
  }
  /** where he is from where you look (fx, fz: unit). open: nothing in between */
  aim(you, him, fx, fz, open = true) { const x = him.x - you.x, z = him.z - you.z, d = Math.hypot(x, z) || 1e-6, c = (x * fx + z * fz) / d; return { d, front: c, good: open && d < LIGHT.reach && c > LIGHT.cone, held: d < 1.6 && c > GRIP.cone }; }
  get armed() { return this.pocket.length > 0 || this.charge >= 1; }
  /** what the button is right now */
  get tool() { return this.pocket[0] || 'light'; }
  get label() { return this.pocket.length ? GIFTS[this.pocket[0]].name : this.charge >= 1 ? 'BLIND HIM' : String(Math.ceil((1 - this.charge) * this.cool)); }
  /** would pressing it do something right now? a: from aim() */
  hot(a, him = true) { return this.grip > 0 || (this.pocket.length ? !GIFTS[this.pocket[0]].aim || (him && a.good) : this.charge >= 1 && him && a.good); }
  give(id) { const g = GIFTS[id]; if (id === 'battery') { this.cool = LIGHT.fresh; this.charge = 1; } else if (!g.now) this.pocket.unshift(id); return g; }
  /** press it. { did } what happens, or { no } why not (nothing is used up) */
  use(a, him = true) {
    const id = this.tool, g = GIFTS[id], held = this.grip > 0;
    if (id === 'light' && this.charge < 1) return { no: `LIGHT'S STILL CHARGING. ${this.label}` };
    if ((id === 'light' || g.aim) && !held && !(him && a.good)) return { no: him && a.d < LIGHT.reach ? 'TURN AND FACE HIM.' : 'SAVE IT FOR WHEN HE\'S IN FRONT OF YOU.' };
    if (id === 'light') { this.charge = 0; this.beam = LIGHT.beam; } else this.pocket.shift();
    if (id === 'prayer') this.safe = g.sec; if (id === 'drink') this.fast = g.sec; this.grip = 0; return { did: id === 'light' ? 'blind' : id, held };
  }
  /** soap on the floor under him? then it is gone and he is down */
  slip(him) { const k = this.puddles.findIndex((p) => Math.hypot(p.x - him.x, p.z - him.z) < 0.75); if (k < 0) return false; this.puddles.splice(k, 1); return true; }
}

// ---- secrets: kept on this device. how: what the list says once you have it; until then only its name is a hint ----
export const SECRETS = [
  ['paid', 'PAID IN FULL', 'BOUGHT THE WHOLE LIST'], ['beams', 'HIGH BEAMS', 'BLINDED HIM WITH THE LIGHT'], ['nottoday', 'NOT TODAY', 'BROKE LOOSE WHEN HE HAD YOU'], ['stocked', 'STOCKED UP', 'GRABBED THREE IN A ROW'],
  ['spicy', 'TOO SPICY', 'UNC\'S HOT SAUCE, IN HIS EYES'], ['fowl', 'FOWL PLAY', 'KNOCKED HIM OUT WITH MARCUS\'S CHICKEN'], ['wet', 'WET FLOOR', 'HE SLIPPED ON SAM\'S SOAP'], ['covered', 'COVERED', 'HE COULDN\'T TOUCH YOU. THANK MS. JOY'],
  ['speaker', 'CLEAN UP, AISLE FIVE', 'TREY GOT ON THE SPEAKER'], ['regular', 'REGULAR', 'TALKED TO ALL EIGHT IN ONE RUN'], ['ghost', 'NEVER SAW ME', 'PAID AND HE NEVER CHASED YOU'], ['inout', 'IN AND OUT', 'DONE IN UNDER 45 SECONDS'],
];
export class Secrets {
  constructor(box) { this.box = box; this.have = new Set(); this.fresh = []; try { for (const k of JSON.parse(box?.getItem('csd3d-secrets') || '[]')) if (SECRETS.some((s) => s[0] === k)) this.have.add(k); } catch { /* private mode */ } }
  /** gives the secret the first time, else null */
  unlock(id) { const s = SECRETS.find((q) => q[0] === id); if (!s || this.have.has(id)) return null; this.have.add(id); this.fresh.push(id); try { this.box?.setItem('csd3d-secrets', JSON.stringify([...this.have])); } catch { /* private mode */ } return s; }
  get count() { return `${this.have.size} OF ${SECRETS.length}`; }
}

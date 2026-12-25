// The store of the first-person game: map B, the owner's pick (Dec 22 2026). Every section sits where the overhead game has it
// (public/store3d/layout.json: the left column of six shelves, registers top right, meat / household / frozen bottom right, carts by the
// doors); the shelves are about twice as long, the slanted painted walls are straight, and a stock room fills the width behind the registers.
// Metres. x runs east, z runs south (the doors are at the bottom, z = D). Pure data and maths, no three.js: tests/dash3d.test.mjs runs it in node.
export const W = 31, D = 29.5, H = 3.0;          // the room
export const DOOR = { x: 16, z: D };
export const SPAWN = { x: 16, z: 26.2 };
export const BULLY_SPAWN = { x: 16, z: 30.2 };   // outside. He chased you here (the drive), so he comes in through the front doors after you, as in the first game. Until then he is
                                                 // nowhere to be seen (owner: "he was just standing behind me... like an animatronic"); INSIDE is where he starts to look for you
export const INSIDE = 28.2;
export const EYE = 1.62;
export const L0 = 2.4, L1 = 14.8, R0 = 17.2, R1 = 29.0;
// faces: which sides carry stock. style: which shelf system. header: the band along the top
const G = (id, name, x0, z0, x1, z1, o = {}) => ({ id, name, x0, z0, x1, z1, faces: 'ns', style: 'shelf', ...o });
export const FIXTURES = [
  G('dairy', 'DAIRY', L0, 0, L1, 1.3, { faces: 's', style: 'cooler', header: 'blue', stock: 'dairy' }),
  G('rice', 'RICE & BEANS', R0, 0, R1, 1.3, { faces: 's', header: 'maroon', stock: 'rice' }),
  G('bread', 'BREAD', L0, 3.3, L1, 5.3, { header: 'orange', stock: 'bread' }),
  G('juice', 'JUICE', L0, 7.1, L1, 9.1, { header: 'yellow', stock: 'juice' }),
  G('snack', 'SNACKS', L0, 10.9, L1, 12.9, { header: 'orange', stock: 'snack' }),
  G('fruit', 'PRODUCE', L0, 14.7, L1, 16.7, { header: 'green', stock: 'fruit', style: 'produce' }),
  G('veg', 'PRODUCE', L0, 18.5, L1, 20.5, { header: 'green', stock: 'veg', style: 'produce' }),
  G('bev', 'BEVERAGES', L0, 22.3, L1, 24.3, { header: 'yellow', stock: 'bev' }),
  G('meat', 'MEAT', R0, 14.7, R1, 16.7, { header: 'maroon', stock: 'meat', style: 'cooler' }),
  G('house', 'HOUSEHOLD', R0, 18.5, R1, 20.5, { header: 'orange', stock: 'house' }),
  G('frozen', 'FROZEN FOODS', R0, 22.3, R1, 24.3, { header: 'blue', stock: 'frozen', style: 'freezer' }),
];
export const REGISTERS = [3.7, 7.5, 11.3].map((z, i) => ({ id: 'reg' + (i + 1), x0: 18.0, z0: z, x1: 22.0, z1: z + 1.5 }));
export const PADS = REGISTERS.map((r) => ({ x: r.x0 - 0.75, z: (r.z0 + r.z1) / 2, r: 1.0 }));
export const STOCK = { x0: 24.2, z0: 3.4, x1: R1, z1: 12.9 };
export const CARTS = [{ x0: 9.2, z0: 27.3, x1: 13.0, z1: D }, { x0: 19.0, z0: 27.3, x1: 22.8, z1: D }];
export const PILLARS = [[1.1, 13.8], [29.95, 13.8]].map(([x, z]) => ({ x0: x - 0.28, z0: z - 0.28, x1: x + 0.28, z1: z + 0.28 }));
export const PROPS = { wet: { x: 7.6, z: 6.2 }, bucket: { x: 8.68, z: 5.72, r: 0.2 }, tv: { x0: 23.0, z0: 25.9, x1: 23.9, z1: 26.6 } };
/** everything you cannot walk through */
/** cardboard boxes left along the walls: [x, z, size, y] */
export const BOXES = [[0.42, 9.2, 0.5, 0], [0.4, 9.25, 0.42, 0.5], [0.45, 19.6, 0.55, 0], [30.55, 8.3, 0.52, 0], [30.55, 8.95, 0.45, 0], [30.6, 20.6, 0.5, 0], [30.6, 20.6, 0.4, 0.5]];
export const SOLIDS = [...FIXTURES, ...REGISTERS, STOCK, ...CARTS, ...PILLARS, { x0: 8.49, z0: 5.3, x1: 8.87, z1: 5.92 }, PROPS.tv, ...BOXES.filter((b) => !b[3]).map(([x, z, s]) => ({ x0: x - s / 2, z0: z - s / 2, x1: x + s / 2, z1: z + s / 2 }))];
/** what blocks light and sight (over eye height) */
export const TALL = [...FIXTURES, STOCK, ...PILLARS];

// ---- the list: one spot per item, on the same shelves as the overhead game; where along the shelf changes every run ----
export const ITEMS = [
  { id: 'MILK', fix: 'dairy', pts: 100, code: 'MLK-001', sec: 'DAIRY', size: '1 GAL', note: 'WHOLE, VITAMIN D' },
  { id: 'BREAD', fix: 'bread', pts: 100, code: 'BRD-014', sec: 'BREAD', size: '20 OZ', note: 'SLICED WHITE LOAF' },
  { id: 'LEMONADE', fix: 'juice', pts: 100, code: 'LMN-203', sec: 'JUICE', size: '64 FL OZ', note: 'NOT FROM THE STAND' },
  { id: 'CHIPS', fix: 'snack', pts: 100, code: 'CHP-077', sec: 'SNACKS', size: '9 OZ', note: 'HOT. MOSTLY AIR.' },
  { id: 'APPLE', fix: 'fruit', pts: 100, code: 'APL-409', sec: 'PRODUCE', size: 'EACH', note: 'RED, ONE BRUISE' },
  { id: 'CHICKEN', fix: 'meat', pts: 100, code: 'CKN-055', sec: 'MEAT', size: '2.5 LB', note: 'WHOLE ROASTED' },
  { id: 'RICE & BEANS', fix: 'rice', pts: 200, code: 'RNB-200', sec: 'RICE & BEANS', size: '5 LB', note: 'WORTH DOUBLE' },
];
export const SHELF_Y = [0.14, 0.56, 0.97, 1.38, 1.78];   // the decks, bottom to top
export const DEPTH = 0.42;                                // how deep a shelf is
export const HERO_TIER = 2;
/** the open slots on an item's shelf (metres along it); the item is in one of them, the others are sold out. The stock leaves these gaps */
export const SLOTS = [0.17, 0.39, 0.62, 0.84]; export const SLOT_W = 0.52;
/** every item's place this run: on its shelf's south face (the face the overhead game has it on), eye-level deck */
export function placeItems(rand) {
  return ITEMS.map((it) => { const f = FIXTURES.find((q) => q.id === it.fix), x = f.x0 + (f.x1 - f.x0) * SLOTS[Math.min(SLOTS.length - 1, Math.floor(rand() * SLOTS.length))]; return { ...it, x, y: f.style === 'produce' ? 1.24 : SHELF_Y[HERO_TIER], z: f.z1 - 0.17 }; });
}
export const heroGap = (f, tier, dir, s) => dir === 's' && tier === HERO_TIER && ITEMS.some((i) => i.fix === f.id) && SLOTS.some((q) => Math.abs(q * (f.x1 - f.x0) - s) < SLOT_W / 2);

// ---- ceiling lights: one line of panels down every aisle and walkway ----
// Tracked in the reel frame by frame: a lit panel holds steady; the light and dark patches come from panels that are dead. DEAD is that
// pattern here. FLICKER is the one bad tube the owner asked for.
const DEAD = new Set(['fruit:2', 'east:3']);
const FLICK = 'juice:3';
export const PANELS = (() => {
  const out = [], row = (tag, z, x0, x1, n) => { for (let i = 0; i < n; i++) add(tag + ':' + i, x0 + (x1 - x0) * i / (n - 1), z); }, col = (tag, x, z0, z1, n) => { for (let i = 0; i < n; i++) add(tag + ':' + i, x, z0 + (z1 - z0) * i / (n - 1)); };
  const add = (tag, x, z) => out.push({ tag, x, z, state: tag === FLICK ? 'flicker' : DEAD.has(tag) ? 'dead' : 'on' });
  row('back', 2.3, 3.8, 27.6, 9);
  row('bread', 6.2, 3.8, 13.4, 5); row('juice', 10.0, 3.8, 13.4, 5); row('snack', 13.8, 3.8, 27.6, 9);
  row('fruit', 17.6, 3.8, 27.6, 9); row('veg', 21.4, 3.8, 27.6, 9); row('front', 25.7, 3.8, 27.6, 7);
  col('main', 16.0, 4.3, 23.4, 7); col('west', 1.2, 4.3, 23.4, 7); col('east', 30.0, 4.3, 23.4, 7); col('cross', 23.1, 4.6, 11.6, 3);
  return out;
})();
/** the bad tube's brightness, 0..1, at time t (seconds). At most ONE soft dip in every 2.4 s window: 0.42 s down, a short hold, 0.6 s back up,
 *  all eased. So it can never change faster than 1 cycle a second (CLAUDE.md "No flashing"; the test measures it). */
export const FLICKER = { every: 2.4, down: 0.42, up: 0.6, low: 0.12 };
const smooth = (t) => { t = Math.max(0, Math.min(1, t)); return t * t * t * (t * (t * 6 - 15) + 10); };
const h1 = (n) => { const s = Math.sin(n * 127.1 + 11.7) * 43758.5453; return s - Math.floor(s); };
export function flickerLevel(t) {
  const F = FLICKER, k = Math.floor(t / F.every), u = t - k * F.every; if (h1(k) < 0.22) return 1;   // some windows it just holds
  const s = 0.1 + h1(k + 40) * 0.25, hold = 0.1 + h1(k + 80) * 0.75, low = F.low + h1(k + 120) * 0.45;
  return 1 - (1 - low) * (smooth((u - s) / F.down) - smooth((u - s - F.down - hold) / F.up));
}

// ---- walking: a circle against boxes, slides along walls ----
export function collide(p, r) {
  p.x = Math.max(r, Math.min(W - r, p.x)); p.z = Math.max(r, Math.min(D - r, p.z));
  for (let k = 0; k < 3; k++) for (const b of SOLIDS) {
    const cx = Math.max(b.x0, Math.min(b.x1, p.x)), cz = Math.max(b.z0, Math.min(b.z1, p.z)), dx = p.x - cx, dz = p.z - cz, d2 = dx * dx + dz * dz;
    if (d2 >= r * r) continue;
    if (d2 > 1e-9) { const d = Math.sqrt(d2), q = (r - d) / d; p.x += dx * q; p.z += dz * q; } else {
      const l = p.x - b.x0, rr = b.x1 - p.x, t = p.z - b.z0, bt = b.z1 - p.z, m = Math.min(l, rr, t, bt);
      if (m === l) p.x = b.x0 - r; else if (m === rr) p.x = b.x1 + r; else if (m === t) p.z = b.z0 - r; else p.z = b.z1 + r;
    }
  }
  return p;
}
const open = (x, z, r) => { if (x < r || z < r || x > W - r || z > D - r) return false; for (const b of SOLIDS) { const cx = Math.max(b.x0, Math.min(b.x1, x)), cz = Math.max(b.z0, Math.min(b.z1, z)); if ((x - cx) ** 2 + (z - cz) ** 2 < r * r - 1e-6) return false; } return true; };
/** after a step was stopped by a shelf: slide along it without losing most of your speed, and when only a corner is in the way, step round it.
 *  p has already moved and been pushed out; (ox, oz) is where it was, (vx, vz) the speed you asked for. So a push is never a dead stop at an aisle's mouth */
export function easeBy(p, ox, oz, vx, vz, dt, r = YOU.r) {
  const sp = Math.hypot(vx, vz), want = sp * dt; if (sp < 0.8 || dt <= 0) return p; const mx = p.x - ox, mz = p.z - oz, got = Math.hypot(mx, mz), ux = vx / sp, uz = vz / sp;
  if (got > want * 0.93 || open(ox + ux * 0.12, oz + uz * 0.12, r)) return p;   // nothing in the way
  if (got > want * 0.3) { const k = want * (0.35 + 0.65 * Math.sqrt(got / want)) / got; p.x = ox + mx * k; p.z = oz + mz * k; return collide(p, r); }
  // only a shoulder on a corner slips round it (0.55 = your half width and a hand and a half): 0.72 read as drift, 0.4 stopped you dead on a shelf end when you took a corner a touch late
  let best = 0; for (let d = 0.08; d <= 0.56 && !best; d += 0.08) for (const s of [1, -1]) { const sx = ox - uz * d * s, sz = oz + ux * d * s; if (open(sx, sz, r) && open(sx + ux * 0.4, sz + uz * 0.4, r)) { best = s; break; } }
  if (best) { p.x = ox - uz * best * want * 0.85; p.z = oz + ux * best * want * 0.85; collide(p, r); } return p;
}
/** A hard turn at a run, taken a step early or a step late: how far along the way you were going (+ on, - back) the opening is that you meant, so a
 *  turn goes into an aisle and not into the end of a shelf. (dx, dz): the way you were running, (nx, nz): the way you turned. 0: your way is clear
 *  already, or there is no opening near (you turned to face a shelf), or a register is in front of you (you came to pay) */
export const CORNER = { on: 1.6, back: 1.1, room: 2.4, side: 0.22 };
export function cornerAt(x, z, dx, dz, nx, nz, r = YOU.r) {
  const C = CORNER, clear = (s) => { const X = x + dx * s, Z = z + dz * s; for (let k = 0; k <= C.room; k += 0.1) if (!open(X + nx * k, Z + nz * k, r)) return k - 0.1; return C.room; };
  const reach = (way, max) => { for (let s = 0.05; s <= max + 1e-9; s += 0.05) { if (!open(x + dx * s * way, z + dz * s * way, r)) return 0; if (clear(s * way) >= C.room) return s; } return 0; };
  // a little further, so you are not scraping along the shelf's edge
  const more = (s, way) => { let q = s; while (q < s + C.side - 1e-9 && open(x + dx * (q + 0.05) * way, z + dz * (q + 0.05) * way, r) && clear((q + 0.05) * way) >= C.room) q += 0.05; return q; };
  const here = clear(0); if (here >= C.room) { let b = 0; while (b < C.side - 1e-9 && clear(-b - 0.05) >= C.room) b += 0.05; return b < C.side - 1e-9 ? Math.max(0, more(0, 1) - b) : 0; }
  const fx = x + nx * (here + r + 0.15), fz = z + nz * (here + r + 0.15); if (REGISTERS.some((q) => fx > q.x0 - r && fx < q.x1 + r && fz > q.z0 - r && fz < q.z1 + r)) return 0;
  const on = reach(1, C.on), back = reach(-1, C.back); return on && (!back || on <= back * 1.3) ? more(on, 1) : back ? -more(back, -1) : 0;
}
/** does the straight line a -> b clear every box in list (grown by pad)? */
export function clearLine(ax, az, bx, bz, list = TALL, pad = 0) {
  const dx = bx - ax, dz = bz - az;
  for (const b of list) {
    let t0 = 0, t1 = 1, ok = true;
    for (const [o, d, lo, hi] of [[ax, dx, b.x0 - pad, b.x1 + pad], [az, dz, b.z0 - pad, b.z1 + pad]]) {
      if (Math.abs(d) < 1e-9) { if (o <= lo || o >= hi) { ok = false; break; } continue; }
      let a = (lo - o) / d, c = (hi - o) / d; if (a > c) [a, c] = [c, a]; t0 = Math.max(t0, a); t1 = Math.min(t1, c); if (t0 >= t1) { ok = false; break; }
    }
    if (ok) return false;
  }
  return true;
}

// ---- the bully's way through the store: A* on a half-metre grid, then straight lines wherever nothing is in between ----
const C = 0.5, NX = Math.round(W / C), NZ = Math.round(D / C), BR = 0.36;
export const NAV = (() => { const g = new Uint8Array(NX * NZ); for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) { const x = (i + 0.5) * C, z = (j + 0.5) * C; let ok = x > BR && z > BR && x < W - BR && z < D - BR; if (ok) for (const b of SOLIDS) if (x > b.x0 - BR && x < b.x1 + BR && z > b.z0 - BR && z < b.z1 + BR) { ok = false; break; } g[j * NX + i] = ok ? 1 : 0; } return g; })();
export const free = (x, z) => { const i = Math.floor(x / C), j = Math.floor(z / C); return i >= 0 && j >= 0 && i < NX && j < NZ && NAV[j * NX + i] === 1; };
function nearest(x, z) { const ci = Math.floor(x / C), cj = Math.floor(z / C); let best = -1, bd = 1e9; for (let r = 0; r < 5 && best < 0; r++) for (let j = cj - r; j <= cj + r; j++) for (let i = ci - r; i <= ci + r; i++) { if (i < 0 || j < 0 || i >= NX || j >= NZ || !NAV[j * NX + i]) continue; const d = ((i + 0.5) * C - x) ** 2 + ((j + 0.5) * C - z) ** 2; if (d < bd) { bd = d; best = j * NX + i; } } return best; }
const gs = new Float32Array(NX * NZ), from = new Int32Array(NX * NZ), stamp = new Int32Array(NX * NZ); let run = 0;
export function findPath(ax, az, bx, bz) {
  const s = nearest(ax, az), e = nearest(bx, bz); if (s < 0 || e < 0) return [];
  run++; const heap = [[0, s]], ei = e % NX, ej = (e / NX) | 0; gs[s] = 0; from[s] = -1; stamp[s] = run; const closed = new Set();
  const push = (v) => { heap.push(v); let i = heap.length - 1; while (i) { const q = (i - 1) >> 1; if (heap[q][0] <= heap[i][0]) break; [heap[q], heap[i]] = [heap[i], heap[q]]; i = q; } };
  const pop = () => { const t = heap[0], l = heap.pop(); if (heap.length) { heap[0] = l; let i = 0; for (;;) { let c = 2 * i + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[i][0] <= heap[c][0]) break; [heap[i], heap[c]] = [heap[c], heap[i]]; i = c; } } return t; };
  while (heap.length) {
    const [, n] = pop(); if (n === e) break; if (closed.has(n)) continue; closed.add(n); const i = n % NX, j = (n / NX) | 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      if (!di && !dj) continue; const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= NX || b >= NZ) continue; const m = b * NX + a; if (!NAV[m]) continue;
      if (di && dj && (!NAV[j * NX + a] || !NAV[b * NX + i])) continue;
      const g = gs[n] + (di && dj ? 1.414 : 1); if (stamp[m] === run && gs[m] <= g) continue; stamp[m] = run; gs[m] = g; from[m] = n; push([g + Math.hypot(a - ei, b - ej), m]);
    }
  }
  if (stamp[e] !== run) return [];
  const cells = []; for (let n = e; n !== -1; n = from[n]) cells.push([(n % NX + 0.5) * C, (((n / NX) | 0) + 0.5) * C]); cells.reverse();
  const out = []; let px = ax, pz = az, k = 0;
  while (k < cells.length) { let q = k; for (let t = cells.length - 1; t > k; t--) if (clearLine(px, pz, cells[t][0], cells[t][1], SOLIDS, BR - 0.04)) { q = t; break; } [px, pz] = cells[q]; out.push([px, pz]); k = q + 1; }
  return out;
}
// ---- the bully ----
// circle: he only comes after you inside it (he sees you, or hears you run). lose: get this far away and he gives up. Outside, he walks the store.
// circle: how near he has to be to notice you (the ring on the map); talk: the same while you stand talking to somebody, just two people shopping;
// lose: how far away he gives up. 8 / 8 / 11 until Dec 25 2026, and every third walk was aimed at you: "I can't stop and interact with people"
export const BULLY = { wait: 7, hunt: 2.2, chase: 2.8, perItem: 0.12, cap: 3.6, circle: 4.5, talk: 2.2, lose: 7, hearWalk: 2.8, door: 1.9, dazed: 1, lunge: 4.7, lungeAt: 2.5, tell: 0.5, lungeT: 0.55, rest: 2.6, catch: 0.78 };
export const YOU = { walk: 2.3, run: 4.25, r: 0.3 };
export class Bully {
  constructor(rand = Math.random) { this.rand = rand; this.reset(); }
  reset() { Object.assign(this, { x: BULLY_SPAWN.x, z: BULLY_SPAWN.z, yaw: Math.PI, v: 0, stun: 0, mode: 'wait', t: 0, path: [], replan: 0, last: null, lung: 0, tellT: 0, cool: 0, sees: false, quit: false, ring: BULLY.circle, hurt: null, blank: 0 }); }
  /** something you did to him: 'blind', 'down' (flat on his back) or 'push'. He can't see or catch you for sec seconds, and then has to find you again */
  hit(kind, sec) { this.hurt = kind; this.stun = sec; this.lung = this.tellT = 0; this.path = []; this.v = 0; }
  /** called to somewhere: he goes there and notices only what he walks into */
  page(x, z, sec) { if (this.mode === 'wait' || this.mode === 'enter') return; this.mode = 'hunt'; this.last = null; this.blank = sec; this.stun = 0; this.hurt = null; this.path = findPath(this.x, this.z, x, z); }
  /** one step. you: { x, z, speed, talking }, items: how many you have. scale: slower in a headset. Returns 'caught' or null */
  step(dt, you, items, scale = 1) {
    const B = BULLY, dx = you.x - this.x, dz = you.z - this.z, d = Math.hypot(dx, dz); this.t += dt; this.cool -= dt; this.replan -= dt;
    if (this.mode === 'wait') { if (this.t < B.wait || (d < 8 && this.t < B.wait + 9)) return null; this.mode = 'enter'; this.last = null; this.entered = true; }   // (not in your face: if you hang about by the doors he gives you a little longer)
    if (this.mode === 'enter') { this.z -= B.door * scale * dt; this.v = B.door * scale; this.yaw = Math.PI; if (this.z > INSIDE) return null; this.mode = 'hunt'; this.path = []; this.replan = 0; }   // through the doors
    if (this.stun > 0) { this.stun -= dt; this.v *= Math.exp(-dt * 10); if (this.hurt) { this.ring += (0.4 - this.ring) * Math.min(1, dt * 6); if (this.stun <= 0) { this.hurt = null; this.mode = 'hunt'; this.last = null; this.path = []; this.replan = 0; this.sees = false; this.blank = Math.max(this.blank, 1.6); } return null; } this.yaw += (((Math.atan2(dx, dz) - this.yaw + Math.PI) % 6.2832 + 6.2832) % 6.2832 - Math.PI) * Math.min(1, dt * 3); this.lung = this.tellT = 0; return null; }   // told to stand still
    if (this.blank > 0) this.blank -= dt; this.ring += ((this.blank > 0 ? B.dazed : you.talking && this.mode !== 'chase' ? B.talk : B.circle) - this.ring) * Math.min(1, dt * 6);
    this.sees = d < (this.mode === 'chase' ? B.lose : this.ring) && clearLine(this.x, this.z, you.x, you.z);
    const hears = d < Math.min(this.ring, you.speed > 3 * scale ? B.circle : you.speed > 0.4 ? B.hearWalk : 0);
    if (this.sees || hears) { this.last = { x: you.x, z: you.z }; if (this.mode !== 'chase') { this.mode = 'chase'; this.replan = 0; this.spotted = true; } this.lost = 0; } else if (this.mode === 'chase') { this.lost = (this.lost || 0) + dt; }
    if (this.mode === 'chase' && d > B.lose) { this.mode = 'hunt'; this.path = []; this.replan = 0; this.last = null; this.quit = true; }
    let sp = (this.mode === 'chase' ? Math.min(B.cap, B.chase + B.perItem * items) : B.hunt) * scale;
    if (this.tellT > 0) { this.tellT -= dt; sp *= 0.35; if (this.tellT <= 0) this.lung = B.lungeT; } else if (this.lung > 0) { this.lung -= dt; sp = B.lunge * scale; if (this.lung <= 0) this.cool = B.rest; } else if (this.sees && d < B.lungeAt * Math.max(scale, 0.7) && d > 1 && this.cool <= 0) this.tellT = B.tell;
    if (this.replan <= 0 || !this.path.length) {
      this.replan = this.mode === 'chase' ? 0.3 : 1.2;
      if (this.mode === 'chase' && this.last) {
        if (!this.sees && Math.hypot(this.last.x - this.x, this.last.z - this.z) < 0.7 && this.lost > 0.6) { this.mode = 'hunt'; this.path = []; this.quit = true; } else this.path = findPath(this.x, this.z, this.last.x, this.last.z);
      }
      if (this.mode === 'hunt' && !this.path.length) {   // walks the store. He does not know where you are: what is outside his circle is news to him
        for (let k = 0; k < 40; k++) { const x = 1 + this.rand() * (W - 2), z = 1.8 + this.rand() * (D - 4); if (free(x, z) && Math.hypot(x - this.x, z - this.z) > 7) { this.path = findPath(this.x, this.z, x, z); break; } }
      }
    }
    let left = sp * dt, ox = this.x, oz = this.z;
    if (this.sees && d < 1.6 && clearLine(this.x, this.z, you.x, you.z, SOLIDS, 0.3)) this.path = [[you.x, you.z]];
    while (left > 1e-6 && this.path.length) { const [tx, tz] = this.path[0], ex = tx - this.x, ez = tz - this.z, e = Math.hypot(ex, ez); if (e <= left) { this.x = tx; this.z = tz; left -= e; this.path.shift(); } else { this.x += ex / e * left; this.z += ez / e * left; left = 0; } }
    collide(this, 0.33);
    const mx = this.x - ox, mz = this.z - oz, mv = Math.hypot(mx, mz); this.v += (mv / Math.max(dt, 1e-4) - this.v) * Math.min(1, dt * 8);
    const face = this.tellT > 0 || mv < 1e-4 ? Math.atan2(dx, dz) : Math.atan2(mx, mz); let q = ((face - this.yaw + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI; this.yaw += q * Math.min(1, dt * 9);
    return Math.hypot(you.x - this.x, you.z - this.z) < B.catch ? 'caught' : null;
  }
}
// ---- score: the overhead game's own numbers (items, a combo for quick grabs, checkout, speed, not getting caught) ----
export const SCORE = { combo: 12, comboMax: 3, checkout: 500, speedMax: 3000, perSec: 25 };
export const finalScore = (itemPts, secs) => ({ items: itemPts, checkout: SCORE.checkout, speed: Math.max(0, Math.round(SCORE.speedMax - secs * SCORE.perSec)) });

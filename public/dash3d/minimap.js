// The store map: straight down, the front doors at the bottom, the way the overhead game shows it. The floor plan is drawn once per size
// (from map.js, so it can never disagree with the store); you, him and the food are drawn over it. Nothing on it blinks.
import { W, D, FIXTURES, REGISTERS, PADS, STOCK, CARTS, DOOR } from './map.js';
const COL = { blue: '#4f86e0', maroon: '#b8405f', orange: '#ee7a35', yellow: '#e8bf2c', green: '#52ad4a' }, FONT = 'VT323, monospace', base = new Map();
function plan(w, h, names) {
  const key = w + 'x' + h + names; if (base.has(key)) return base.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), k = Math.min(w / (W + 1), h / (D + 1)), ox = (w - W * k) / 2, oz = (h - D * k) / 2, X = (x) => ox + x * k, Z = (z) => oz + z * k;
  g.fillStyle = 'rgba(10,8,18,.86)'; g.fillRect(0, 0, w, h); g.fillStyle = '#4a4757'; g.fillRect(X(0), Z(0), W * k, D * k);
  const box = (b, col) => { g.fillStyle = col; g.fillRect(X(b.x0), Z(b.z0), (b.x1 - b.x0) * k, (b.z1 - b.z0) * k); }, say = (t, b, size, col) => { const bw = (b.x1 - b.x0) * k, bh = (b.z1 - b.z0) * k; let s = Math.min(size, bh * 0.95); g.font = `${s}px ${FONT}`; const tw = g.measureText(t).width; if (tw > bw * 0.94) { s *= bw * 0.94 / tw; g.font = `${s}px ${FONT}`; } g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(t, X((b.x0 + b.x1) / 2), Z((b.z0 + b.z1) / 2)); };
  for (const f of FIXTURES) { box(f, COL[f.header]); if (names) say(f.name, f, 34 * w / 700, '#0d0a14'); }
  box(STOCK, '#25222f'); if (names) say('EMPLOYEES ONLY', STOCK, 26 * w / 700, '#a7a2b8'); for (const q of CARTS) box(q, '#77738a'); for (const r of REGISTERS) { box(r, '#d9d6e4'); if (names) say('REGISTER', r, 26 * w / 700, '#0d0a14'); }
  g.fillStyle = '#ece8f6'; g.fillRect(X(DOOR.x - 1.7), Z(D) - 0.35 * k, 3.4 * k, 0.7 * k);
  const out = { c, k, X, Z }; base.set(key, out); return out;
}
/** v: { x, z, yaw, him: { x, z } or null, items, show: the item someone pointed out, all: everything is in the bag } */
export function drawMap(canvas, v, names = false) {
  const g = canvas.getContext('2d'), w = canvas.width, h = canvas.height, { c, X, Z } = plan(w, h, names), u = w / (names ? 520 : 200);
  g.clearRect(0, 0, w, h); g.drawImage(c, 0, 0); const dot = (x, z, r, col, rim = '#0d0a14') => { g.beginPath(); g.arc(X(x), Z(z), r * u, 0, 7); g.fillStyle = col; g.fill(); g.lineWidth = 1.6 * u; g.strokeStyle = rim; g.stroke(); };
  if (v.all) for (const p of PADS) dot(p.x, p.z, 7, '#3dff8f');
  for (const i of v.items) if (!i.got) { const on = v.show === i; dot(i.x, i.z + 0.62, on ? 7.5 : 5, on ? '#3dff8f' : '#ffe14a'); if (names) { g.font = `${15 * u}px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle'; g.lineWidth = 4 * u; g.strokeStyle = '#0d0a14'; const t = i.id, x = X(i.x) + 9 * u, z = Z(i.z + 0.67); g.strokeText(t, x, z); g.fillStyle = '#ffe14a'; g.fillText(t, x, z); } }
  if (v.him) { const k = plan(w, h, names).k, on = v.him.mode === 'chase'; g.beginPath(); g.arc(X(v.him.x), Z(v.him.z), v.him.ring * k, 0, 7); g.fillStyle = on ? 'rgba(255,60,60,.24)' : 'rgba(255,60,60,.1)'; g.fill(); g.lineWidth = 1.6 * u; g.strokeStyle = on ? 'rgba(255,90,90,.95)' : 'rgba(255,110,110,.55)'; g.stroke(); }   // his circle: outside it he leaves you alone. It draws in while you talk to somebody
  for (const p of v.soap || []) dot(p.x, p.z, 4.5, '#79d3ee');
  if (v.him) dot(v.him.x, v.him.z, 6.5, '#ff4d4d', '#fff');
  g.save(); g.translate(X(v.x), Z(v.z)); g.rotate(-v.yaw); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 19 * u, -2.12, -1.02); g.closePath(); g.fillStyle = 'rgba(255,255,255,.55)'; g.fill(); g.beginPath(); g.arc(0, 0, 5.5 * u, 0, 7); g.fillStyle = '#fff'; g.fill(); g.lineWidth = 1.8 * u; g.strokeStyle = '#0d0a14'; g.stroke();   // you, and what you can see from there
  g.restore();
}

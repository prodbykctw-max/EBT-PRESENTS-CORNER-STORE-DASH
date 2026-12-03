// Writes public/store3d/lampvis.json: the ceiling lamps' floor shadows (lampbake.js lampShadowBytes) for the live layout, so the 3D store's build
// does not work them out on the player's phone (store3d.js bakeLampShadows reads them; it falls back to working them out when the key is stale).
//   node tools-store3d/bake_lampvis.mjs          write it
//   node tools-store3d/bake_lampvis.mjs --check  exit 1 if it is missing or stale (tests/worker.test.mjs runs this check)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { lampShadowBytes, lampKey } from '../public/store3d/lampbake.js';
const dir = new URL('../public/store3d/', import.meta.url);
export function lampInputs() {
  const layout = JSON.parse(readFileSync(new URL('layout.json', dir)));
  const src = readFileSync(new URL('store3d.js', dir), 'utf8'), st = readFileSync(new URL('structure.js', dir), 'utf8');
  const LAMP = Function('return ' + src.match(/export const LAMP = (\{[^}]*\});/)[1])();      // (read, not imported: store3d.js needs a browser)
  const PX = +st.match(/export const PX = ([\d.]+);/)[1], m = (b) => b / PX;
  const { board, field } = layout;
  return { field, mw: board.mw, mh: board.mh, bw: m(board.w), bh: m(board.h), LAMP };
}
export function expected() {
  const { field, mw, mh, bw, bh, LAMP } = lampInputs();
  return { key: lampKey(field, mw, mh, bw, bh, LAMP), w: mw * 2, h: mh * 2, field, mw, mh, bw, bh, LAMP };
}
const out = new URL('lampvis.json', dir);
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  const e = expected();
  if (process.argv.includes('--check')) {
    const ok = existsSync(out) && JSON.parse(readFileSync(out)).key === e.key;
    console.log(ok ? 'lampvis.json is current' : 'lampvis.json is missing or stale: run node tools-store3d/bake_lampvis.mjs'); process.exit(ok ? 0 : 1);
  }
  const q = lampShadowBytes(e.field, e.mw, e.mh, e.bw, e.bh, e.LAMP);
  writeFileSync(out, JSON.stringify({ about: 'the 3D store floor\'s lamp shadows, made by tools-store3d/bake_lampvis.mjs from lampbake.js; do not edit', key: e.key, w: e.w, h: e.h, b64: Buffer.from(q.buffer, q.byteOffset, q.byteLength).toString('base64') }));
  console.log('wrote lampvis.json', e.w + 'x' + e.h, 'key', e.key);
}

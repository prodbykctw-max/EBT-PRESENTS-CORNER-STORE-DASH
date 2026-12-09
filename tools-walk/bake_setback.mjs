// Writes public/drive/setback.json: the wide sidewalks' set-back (setback.js widenSidewalksSteps) worked out ahead of time for the live world.json, so the drive's
// city build skips it on the player's phone (setback.js bakedSetback; a stale file is never used, the build works it out as before).
//   node tools-walk/bake_setback.mjs          write it
//   node tools-walk/bake_setback.mjs --check  exit 1 if it is missing or differs from what the code works out now (tests/worker.test.mjs runs this)
import fs from 'fs';
import { loadCityNode } from '../tools-roam/node-world.mjs';
const out = new URL('../public/drive/setback.json', import.meta.url);
const pristine = JSON.parse(fs.readFileSync(new URL('../public/drive/world.json', import.meta.url)));
const { setbackKey, useBakedSetback } = await import('../public/drive/setback.js');
const { SETBACK_EXTRA } = await import('../public/drive/city.js');
useBakedSetback(null);   // (work it out: never read the file being made)
const N = await loadCityNode();   // world.json -> ground -> route -> setBackHero -> buildCity, the order drive.js uses
const key = setbackKey(pristine, SETBACK_EXTRA);
const data = { about: 'the wide sidewalks\' set-back of world.json, made by tools-walk/bake_setback.mjs from setback.js; do not edit', key, stats: N.city.sidewalks, buildings: N.W.buildings };
// (the build must see the world exactly as it is in the file: nothing before buildCity may change W)
const again = JSON.parse(fs.readFileSync(new URL('../public/drive/world.json', import.meta.url)));
const text = JSON.stringify(data);
if (process.argv.includes('--check')) {
  const ok = fs.existsSync(out) && fs.readFileSync(out, 'utf8') === text && setbackKey(again, SETBACK_EXTRA) === key;
  console.log(ok ? 'setback.json is current' : 'setback.json is missing or stale: run node tools-walk/bake_setback.mjs'); process.exit(ok ? 0 : 1);
}
fs.writeFileSync(out, text); console.log('wrote setback.json', text.length, 'bytes, key', key, JSON.stringify(N.city.sidewalks));

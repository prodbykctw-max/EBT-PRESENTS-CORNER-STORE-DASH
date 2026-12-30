/**
 * Assemble the standalone game: shell2.html + csd.js + board.b64 + player.b64 -> index.html.
 * Node port of the recipe in corner-store-dash-handoff.md ("Rebuilding index.html").
 *
 *   node standalone/build.mjs
 *
 * Also copies the result to public/standalone.html so the Worker / dev server
 * serves the v2.1 game (same-origin /api/* lights up the global leaderboard).
 */

import { readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const here = (p) => fileURLToPath(new URL(p, import.meta.url));

const shell = readFileSync(here('shell2.html'), 'utf8');
const game = readFileSync(here('csd.js'), 'utf8');
const b64 = readFileSync(here('board.b64'), 'utf8').trim();
const playerB64 = readFileSync(here('player.b64'), 'utf8').trim();
const bullyB64 = readFileSync(here('bully.b64'), 'utf8').trim();
const itemsB64 = readFileSync(here('items.b64'), 'utf8').trim();
const cartPB64 = readFileSync(here('cartp.b64'), 'utf8').trim();   // the ending: you in the shopping cart (portrait frames, side-view wheel frames)
const cartSB64 = readFileSync(here('carts.b64'), 'utf8').trim();
const bars = readFileSync(here('../public/dash3d/fullscreen.js'), 'utf8');   // the swipe-up-for-full-screen screen and the long-press guard: one copy, shared with the 3D game
// GSAP (motion): one vendored copy, shared with the drive (public/drive/vendor/gsap.min.js)
const titleScene = readFileSync(here('titlescene.js'), 'utf8');   // the title screen's painted street (its own script, before the game)
const titleArt = Object.fromEntries(['sky', 'clouds', 'skyline', 'sides', 'store', 'street', 'signtap'].map((k) => [k, readFileSync(here(`title_${k}.b64`), 'utf8').trim()]));   // the title's painted layers (WebP, alpha)
const fontSedgwick = readFileSync(here('font_sedgwick.b64'), 'utf8').trim();   // the painted title's font (Sedgwick Ave Display, SIL OFL 1.1; licence in font_sedgwick_OFL.txt)
const gsapSrc = readFileSync(here('../public/drive/vendor/gsap.min.js'), 'utf8');

// shell2.html carries literal \u escapes for a few glyphs; unescape after substitution.
const out = shell
  .replace('%%B64%%', b64)
  .replace('%%PLAYER%%', playerB64)
  .replace('%%BULLY%%', bullyB64)
  .replace('%%ITEMS%%', itemsB64)
  .replace('%%CARTP%%', cartPB64)
  .replace('%%CARTS%%', cartSB64)
  .replace('%%TITLESCENE%%', () => titleScene)
  .replace('%%TA_SKY%%', titleArt.sky).replace('%%TA_CLOUDS%%', titleArt.clouds).replace('%%TA_SKYLINE%%', titleArt.skyline).replace('%%TA_SIDES%%', titleArt.sides)
  .replace('%%TA_SIGNTAP%%', titleArt.signtap).replace('%%TA_STORE%%', titleArt.store).replace('%%TA_STREET%%', titleArt.street)
  .replace('%%FONT_SEDGWICK%%', fontSedgwick)
  .replace('%%GAME%%', game)
  .replaceAll('\\u2026', '…')
  .replaceAll('\\uD83D\\uDD0A', '🔊')
  .replaceAll('\\u25B2', '▲')
  .replaceAll('\\u25BC', '▼')
  .replaceAll('\\u25C0', '◀')
  .replaceAll('\\u25B6', '▶')
  .replaceAll('\\u23F8', '⏸')
  .replaceAll('\\u00b7', '·')
  .replaceAll('\\u00a9', '©')
  .replaceAll('\\u2014', '—')
  // last and verbatim: the glyph unescaping above is for shell2.html / csd.js, never library code
  .replace('%%BARS%%', () => bars)
  .replace('%%GSAP%%', () => gsapSrc);

writeFileSync(here('index.html'), out);
copyFileSync(here('index.html'), here('../public/standalone.html'));
// repo root -> GitHub Pages serves the game at /. There the drive lives at public/drive/ (the repo's own
// drive/ folder is the Blender/OSM toolchain), so this copy loads it from there.
const DRIVE = 'var DRIVE_URL="./drive/drive.js";';
if (!out.includes(DRIVE)) throw new Error('DRIVE_URL not found in the assembled game');
let pagesCopy = out.replace(DRIVE, 'var DRIVE_URL="./public/drive/drive.js";');
// ...and so do the tab icons (public/favicon.ico, public/icons/)
for (const [from, to] of [['href="favicon.ico"', 'href="public/favicon.ico"'], ['href="icons/', 'href="public/icons/']]) {
  if (!pagesCopy.includes(from)) throw new Error(`${from} not found in the assembled game`);
  pagesCopy = pagesCopy.replaceAll(from, to);
}
// The web app manifest (home-screen install) belongs to the main link: its start_url is the site root, which on the
// Pages copy would be the repo's public/ folder (the old modular build). The Pages copy goes without it; iPhones still
// open it full-screen from the home screen through the apple-mobile-web-app tags.
const MANIFEST = '<link rel="manifest" href="game.webmanifest">\n';
if (!pagesCopy.includes(MANIFEST)) throw new Error('manifest link not found in the assembled game');
pagesCopy = pagesCopy.replace(MANIFEST, '');
writeFileSync(here('../index.html'), pagesCopy);
// the files AI assistants read: edit them in public/ (the main link serves them); the GitHub Pages copy gets the same
for (const f of ['llms.txt', 'llms-full.txt']) copyFileSync(here(`../public/${f}`), here(`../${f}`));
console.log(`standalone/index.html assembled (${out.length} chars) -> also copied to public/standalone.html and ./index.html (+ llms.txt, llms-full.txt)`);
// the drive's big binary files get a brotli copy next to them (`props.glb.br`), which the Worker serves to browsers that accept it (docs/DRIVE.md "Loading");
// a copy that still decodes to its source is kept, so this takes a moment only when a binary has changed
execFileSync(process.execPath, [here('../scripts/compress-drive.mjs')], { stdio: 'inherit' });

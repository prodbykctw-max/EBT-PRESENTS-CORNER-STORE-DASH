// Writes public/asset-manifest.json: every file the site serves with a hash of its content. public/sw.js keeps each file the game has loaded
// under "path + hash" and serves it from there while the hash is the same, so a phone that has played once downloads (and re-checks) nothing
// again until a file really changes. Run by wrangler before every deploy (wrangler.toml [build]); not in git (.gitignore): it is made from the
// files that are about to go live, so it can never be stale. Without it (the dev server) the service worker passes every request through.
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative } from 'node:path';
const root = new URL('../public/', import.meta.url).pathname;
const SKIP = /(^|\/)(asset-manifest\.json|sw\.js)$|\.br$/;
const files = {};
(function walk(d) {
  for (const n of readdirSync(d)) {
    const p = join(d, n), s = statSync(p);
    if (s.isDirectory()) { walk(p); continue; }
    const rel = relative(root, p).split('\\').join('/');
    if (SKIP.test(rel)) continue;
    files[rel] = createHash('sha1').update(readFileSync(p)).digest('hex').slice(0, 16);
  }
})(root);
writeFileSync(join(root, 'asset-manifest.json'), JSON.stringify({ v: 1, files }));
console.log('asset-manifest.json:', Object.keys(files).length, 'files');

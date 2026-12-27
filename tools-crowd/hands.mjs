// Startled people keep their hands down (Dec 27 2026, owner: "why does everybody have their hands up... put their hands down").
// Boots the drive, startles everyone near the start, then reads the pose each person is drawn with and saves a picture.
// node tools-crowd/hands.mjs [outdir]   (npm run dev)
import { chromium } from 'playwright-core'; import { mkdirSync, writeFileSync } from 'node:fs';
const out = process.argv[2] || '/tmp/hands', url = process.env.URL || 'http://localhost:5173'; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 393, height: 700 } }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await p.route(/open-meteo/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
await p.goto(url + '/drive/index.html?qa'); await p.waitForFunction(() => window.__drive?.world?.crowd && window.__drive.state, null, { timeout: 900000 });
await p.waitForTimeout(3000);
const r = await p.evaluate(async () => {
  const c = __drive.world.crowd; const all = c.people || c.ms || c.members || [];
  let n = 0; for (const m of all) { m.startle = 1; m.fl = 1; n++; }
  await new Promise((res) => setTimeout(res, 400));
  let maxY = 0, seen = 0; const look = (A) => { if (!A?.iPose) return; const a = A.iPose.array, s = A.iPose.itemSize; for (let i = 1; i < a.length; i += s) { seen++; maxY = Math.max(maxY, a[i]); } };
  look(c.attr); if (c.alt?.lods) for (const l of c.alt.lods) look(l.attr); if (c.alt?.kinds) for (const k of c.alt.kinds) for (const l of [].concat(k.lods || k)) look(l.attr);
  for (const m of all) { m.startle = 1; m.fl = 1; }
  return { people: n, keys: Object.keys(c).slice(0, 30), seen, maxHandsUp: maxY, shot: __drive.snapshot() };
});
writeFileSync(out + '/startled.jpg', Buffer.from(r.shot.split(',')[1], 'base64')); delete r.shot;
console.log(JSON.stringify(r)); await b.close();

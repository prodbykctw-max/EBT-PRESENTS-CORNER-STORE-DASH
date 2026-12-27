// The ending cutscene in the live page: win a store run, then capture each panel with its lettering, check it fades into YOU WIN,
// and that a tap skips straight there.   node tools-story/ending.mjs [outdir]   (npm run dev)
import { chromium } from 'playwright-core'; import { mkdirSync } from 'node:fs';
const out = process.argv[2] || '/tmp/ending', url = process.env.URL || 'http://localhost:5173'; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox'] });
const ok = (n, c, v = '') => console.log(c ? 'PASS' : 'FAIL', n, v);
async function win(p) {
  await p.route(/open-meteo|\/api\/scores/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"scores":[]}' }));
  await p.goto(url + '/standalone.html?store=2d&nosw&nostory=0'.replace('&nostory=0', '')); await p.waitForFunction(() => window.__csd?.S?.mode === 'title', null, { timeout: 120000 });
  await p.evaluate(() => { const c = window.__csd, S = () => c.S, H = 1 / 120; c.arrive({ bonus: 0, bully: { lead: 25, caughtUp: false } }); document.getElementById('btnStart').click();
    while (S().intro > 0) c.step(H, 12); c.freeze(true); c.step(H, 120 * 30);
    for (let i = 0; i < c.items.length; i++) { const q = S().curPos; c.tp(q.x, q.y); let n = 0; while (S().nGot === i && n++ < 240) c.step(H, 1); }
    c.tp(476, 408); let n = 0; while (!S().won && n++ < 240) c.step(H, 1); });
}
{ const p = await b.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 2 }); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await win(p);
  ok('the ending shows after the win', await p.waitForFunction(() => !document.getElementById('ovOutro').hidden, null, { timeout: 8000 }).then(() => true, () => false));
  const ms = [3000, 3400, 2800, 2600, 3200]; await p.waitForTimeout(900);
  for (let k = 0; k < 5; k++) { await p.waitForTimeout(k ? ms[k - 1] : 1200); await p.screenshot({ path: `${out}/e${k + 1}.jpg`, quality: 85, type: 'jpeg' }); }
  ok('then YOU WIN', await p.waitForFunction(() => document.getElementById('ovWin').classList.contains('on') && document.getElementById('ovOutro').hidden, null, { timeout: 8000 }).then(() => true, () => false));
  ok('no page errors', !errs.length, errs.join(' | ')); await p.close(); }
{ const p = await b.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true }); await win(p);
  await p.waitForFunction(() => !document.getElementById('ovOutro').hidden && !document.getElementById('ovOutro').classList.contains('out'), null, { timeout: 8000 });
  await p.waitForTimeout(1500); await p.touchscreen.tap(200, 400);
  ok('a tap skips to YOU WIN', await p.waitForFunction(() => document.getElementById('ovWin').classList.contains('on'), null, { timeout: 3000 }).then(() => true, () => false)); await p.close(); }
await b.close();

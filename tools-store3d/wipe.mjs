// The phone wiping a page's graphics memory in the middle of a store run: the 3D context is lost and the board canvas goes blank, both at once.
// The painted store must be there the next frame, and the 3D one again for the next run. node tools-store3d/wipe.mjs <outdir>  (npm run dev)
import { chromium } from 'playwright-core'; import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'wipe', url = process.env.URL || 'http://localhost:5173'; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await b.newPage({ viewport: { width: 393, height: 695 }, hasTouch: true, isMobile: true }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message)); const ok = (n, c, v = '') => console.log(c ? 'PASS' : 'FAIL', n, v);
await p.addInitScript(() => { const cv = window.__all = [], o = document.createElement.bind(document); document.createElement = (t, a) => { const e = o(t, a); if (/^canvas$/i.test(t)) cv.push(e); return e; }; });
await p.route(/open-meteo|\/api\/scores/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"scores":[]}' }));
await p.goto(url + '/standalone.html?nodrive&nosw'); await p.waitForFunction(() => window.__csd?.S?.mode === 'title', null, { timeout: 300000 }); await p.waitForTimeout(4000);
for (let i = 0; i < 60 && !(await p.evaluate(() => __csd.S.mode === 'how')); i++) { await p.evaluate(() => document.getElementById('btnTitle').click()); await p.waitForTimeout(1000); }
await p.waitForFunction(() => /ready|failed/.test(__csd.store3d.state), null, { timeout: 200000 }); await p.evaluate(() => { __csd.store3d.hold = true; document.getElementById('btnStart').click(); }); await p.waitForFunction(() => __csd.S.mode === 'play', null, { timeout: 60000 }); await p.evaluate(() => __csd.freeze(true));
ok('the run starts in 3D', await p.evaluate(() => __csd.store3d.use));
const seen = () => p.evaluate(() => { const v = document.getElementById('view'), c = document.createElement('canvas'); c.width = 40; c.height = 80; const g = c.getContext('2d'); g.drawImage(v, 0, 0, 40, 80); const d = g.getImageData(0, 0, 40, 80).data; let n = 0; for (let i = 3; i < d.length; i += 4) if (d[i] > 250 && d[i - 3] + d[i - 2] + d[i - 1] > 90) n++; return Math.round(n / 32); });
await p.evaluate(() => { for (const c of window.__all) if (c.width === 853 && c.height === 1844 && !c.isConnected) c.getContext('2d').clearRect(0, 0, 853, 1844); __csd.store3d.st.renderer.getContext().getExtension('WEBGL_lose_context').loseContext(); });
await p.waitForTimeout(1500); const s = await seen(); ok('the painted store is there after the wipe', s > 50, s + '% of the store drawn'); await p.screenshot({ path: out + '/after_wipe.png' });
await p.evaluate(() => { for (const c of window.__all) if (c.width === 853 && c.height === 1844 && !c.isConnected) c.getContext('2d').clearRect(0, 0, 853, 1844); }); await p.waitForTimeout(1200); ok('and after another one', (await seen()) > 50);
await p.evaluate(() => { __csd.S.mode = 'how'; }); ok('the 3D store comes back for the next run', await p.waitForFunction(() => __csd.store3d.state === 'ready', null, { timeout: 120000 }).then(() => true, () => false), await p.evaluate(() => __csd.store3d.state + ' ' + __csd.store3d.err));
await b.close();

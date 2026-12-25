// The 2D screens of the first-person store, phone and computer: node tools-dash3d/screens.mjs <outdir>   (needs: npm run dev, playwright-core)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const out = process.argv[2] || 'screens'; mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
for (const [n, w, h, t] of [['phone', 393, 695, 1], ['desk', 1280, 800, 0], ['side', 844, 390, 1], ['small', 375, 560, 1]]) {
  const p = await b.newPage({ viewport: { width: w, height: h }, hasTouch: !!t, isMobile: !!t }); await p.goto((process.env.URL || 'http://localhost:5173') + '/dash3d/index.html?qa&seed=3' + (t ? '&touch' : '')); await p.waitForFunction(() => window.__dash?.ready, null, { timeout: 240000 }); await p.evaluate(() => { __dash.manual = true; }); await p.addStyleTag({ content: '*{transition:none!important}' });   // no fades caught halfway
  const shot = async (s) => { await p.waitForTimeout(350); await p.screenshot({ path: `${out}/${n}-${s}.png`, timeout: 120000 }); }, draw = (f) => p.evaluate((f) => { const S = __dash, A = S.api; (0, eval)('(' + f + ')')(S, A); A.drawBully(0.016); A.drawFlat(); A.drawFlat(); A.hudFrame(); }, String(f)), click = (q) => p.evaluate((q) => document.querySelector(q).click(), q);
  await draw((S) => { S.t = 3; }); await shot('title'); await click('#start'); await shot('how'); const cut = await p.evaluate(() => [...document.querySelectorAll('#how > *, #rows li')].filter((e) => { const r = e.getBoundingClientRect(); return r.height && (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth); }).map((e) => e.id || e.className || e.textContent.slice(0, 20))); console.log(n, 'cut off:', cut);
  await click('#go'); await draw((S, A) => { S.hold = true; S.you.x = 9; S.you.z = 6.2; S.yaw = -Math.PI / 2; S.near = 0.6; S.bully.x = 6; S.bully.z = 6.2; S.bully.mode = 'chase'; for (let i = 0; i < 30; i++) A.tick(1 / 60); }); await shot('play');
  await draw((S) => { S.near = 0; }); await click('#tpause'); await p.evaluate(() => { document.getElementById('pause').hidden = false; }); await shot('pause'); await p.close();
}
await b.close();

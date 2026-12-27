// The eight-step look, now against then, from the same places. node tools-dash3d/layers.mjs <outdir> [w h] [query] [touch] [only,names]   (needs: npm run dev, playwright-core; CHROME=path)
import { chromium } from 'playwright-core';
import { mkdirSync } from 'node:fs';
const [out = 'layers', w = 1280, h = 800, query = '', touch = '', only = ''] = process.argv.slice(2); mkdirSync(out, { recursive: true });
const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: +w, height: +h }, hasTouch: !!touch, deviceScaleFactor: 1 }), errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errs.push(m.text().slice(0, 1500)); });
await p.goto((process.env.URL || 'http://localhost:5173') + '/dash3d/index.html?qa&seed=3' + (touch ? '&touch' : '') + (query ? '&' + query : '')); await p.waitForFunction(() => window.__dash?.ready, null, { timeout: 240000 });
await p.evaluate(() => { __dash.manual = true; __dash.api.begin(3); __dash.hold = true; });
if (process.env.CLEAN) await p.addStyleTag({ content: 'body > *:not(canvas){visibility:hidden!important} canvas#gl{visibility:visible!important}' });
for (const [n, x, z, yaw, pitch] of [['spawn', 16, 25.5, 0, -0.05], ['main', 16, 21.5, 0, -0.06], ['juice', 14.2, 10, Math.PI / 2, -0.05], ['wet', 10.4, 6.6, 1.5, -0.24], ['puddle', 10.3, 6.35, 1.62, -0.42], ['puddle2', 6.0, 6.2, -1.57, -0.36], ['checkout', 16, 14.2, -0.6, -0.12], ['meat', 17.6, 17.6, -Math.PI / 2, -0.05], ['produce', 13, 17.6, Math.PI / 2, -0.05], ['frozen', 26, 25.9, 0.5, -0.05], ['close', 7.5, 10.1, 0.15, -0.12], ['cashier', 17.3, 8.3, -1, -0.06], ['endcap', 16.6, 11.9, Math.PI / 2, -0.1]]) {
  if (only && !only.split(',').includes(n)) continue;
  const lum = await p.evaluate(([x, z, yaw, pitch]) => { const S = __dash, A = S.api; Object.assign(S.you, { x, z }); S.yaw = yaw; S.pitch = pitch; S.t = 7.05; A.U.uFlick.value = 1; A.U.uTime.value = 7.05; S.bully.x = 1; S.bully.z = 1.5; S.near = 0; document.getElementById('msg').classList.remove('on'); for (let i = 0; i < 20; i++) A.crowd(0.05); A.drawFlat(); A.drawFlat(); A.hudFrame(); const c = document.createElement('canvas'); c.width = 160; c.height = 100; const g = c.getContext('2d'); g.drawImage(A.renderer.domElement, 0, 0, 160, 100); const d = g.getImageData(0, 0, 160, 100).data; let s = 0, hot = 0; for (let k = 0; k < d.length; k += 4) { const l = d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11; s += l; if (l > 250) hot++; } return [+(s / 16000).toFixed(1), +(hot / 160).toFixed(1)]; }, [x, z, yaw, pitch]);
  await p.screenshot({ path: `${out}/${n}.png`, timeout: 120000 }); console.log(n, 'brightness', lum[0], 'burnt out %', lum[1]);
}
console.log('errors', errs.length, errs.slice(0, 4)); await b.close();

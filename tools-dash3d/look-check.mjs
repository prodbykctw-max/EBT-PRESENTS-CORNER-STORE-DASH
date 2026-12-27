// The eight-step look, checked: nothing flashes (whole picture and the puddle, 20 s at 15 pictures a second), and what a picture costs next to the first look.
// node tools-dash3d/look-check.mjs   (needs: npm run dev, playwright-core; CHROME=path)
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: process.env.CHROME || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), cost = {};
for (const q of ['look=first', 'look=real']) {
  const p = await b.newPage({ viewport: { width: 393, height: 852 }, hasTouch: true }), errs = []; p.on('pageerror', (e) => errs.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 600)); });
  await p.goto((process.env.URL || 'http://localhost:5173') + '/dash3d/index.html?qa&seed=3&touch&' + q); await p.waitForFunction(() => window.__dash?.ready, null, { timeout: 200000 });
  cost[q] = await p.evaluate(() => { const S = __dash, A = S.api, gl = A.renderer.getContext(), px = new Uint8Array(4), out = {}; S.manual = true; A.begin(3); S.hold = true; for (const [n, x, z, yaw] of [['main walkway', 16, 21.5, 0], ['juice aisle', 14.2, 10, Math.PI / 2], ['puddle', 10.3, 6.35, 1.62]]) { Object.assign(S.you, { x, z }); S.yaw = yaw; S.pitch = -0.1; const T = []; for (let i = 0; i < 9; i++) { const t = performance.now(); A.drawFlat(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); T.push(performance.now() - t); } T.sort((a, c) => a - c); out[n] = [+T[4].toFixed(0), A.renderer.info.render.calls]; } return out; });
  if (q === 'look=real') {
    const L = await p.evaluate(() => { const S = __dash, A = S.api, c = document.createElement('canvas'); c.width = 80; c.height = 160; const g = c.getContext('2d', { willReadFrequently: true }), out = []; Object.assign(S.you, { x: 9.9, z: 6.3 }); S.yaw = 1.6; S.pitch = -0.5; for (let i = 0; i < 300; i++) { A.U.uTime.value = 40 + i / 15; A.drawFlat(1 / 15); g.drawImage(A.renderer.domElement, 0, 0, 80, 160); const q = (x, y, w, h) => { const d = g.getImageData(x, y, w, h).data; let s = 0; for (let k = 0; k < d.length; k += 4) s += d[k] * 0.3 + d[k + 1] * 0.59 + d[k + 2] * 0.11; return s / (d.length / 4); }; out.push([q(0, 0, 80, 160), q(20, 60, 40, 60)]); } return out; });
    for (const [k, n] of [[0, 'whole picture'], [1, 'the puddle']]) { const v = L.map((q) => q[k]); console.log(n, 'brightness', Math.min(...v).toFixed(1), 'to', Math.max(...v).toFixed(1), 'of 255; biggest change in 1/15 s', Math.max(...v.slice(1).map((q, i) => Math.abs(q - v[i]))).toFixed(2)); }
  }
  console.log(q, 'errors', errs.length, errs.slice(0, 2)); await p.close();
}
console.log('milliseconds a picture on this software renderer (compare the two, not the number) and draw calls', JSON.stringify(cost, null, 1)); await b.close();

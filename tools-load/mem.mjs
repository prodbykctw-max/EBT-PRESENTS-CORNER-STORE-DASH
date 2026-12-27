// Memory at the moment the 3D store goes live (the owner's phone reloaded the page right after START RUN, Dec 27 2026).
// Sums the resident memory of every browser process (software WebGL keeps the graphics memory in them) and reads the JS heap,
// on the store how-to with the store built, then 6 s into the run.   node tools-load/mem.mjs [query]   (npm run dev)
import { chromium } from 'playwright-core'; import { execSync } from 'node:child_process';
const q = process.argv[2] || '', url = process.env.URL || 'http://localhost:5173';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-precise-memory-info', '--js-flags=--expose-gc'] });
const rss = () => Math.round(execSync("ps -eo rss,args | grep '[c]hrome-linux\/chrome' | awk '{s+=$1} END {print s}'").toString() / 1024);
const p = await b.newPage({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
await p.route(/open-meteo|\/api\/scores/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"scores":[]}' }));
await p.goto(url + '/standalone.html?nodrive&nosw&nostory' + (q ? '&' + q : '')); await p.waitForFunction(() => window.__csd?.S?.mode === 'title', null, { timeout: 300000 }); await p.waitForTimeout(3000);
for (let i = 0; i < 60 && !(await p.evaluate(() => __csd.S.mode === 'how')); i++) { await p.evaluate(() => document.getElementById('btnTitle').click()); await p.waitForTimeout(1000); }
await p.waitForFunction(() => /ready|failed/.test(__csd.store3d.state), null, { timeout: 300000 });
const heap = () => p.evaluate(() => { try { gc(); } catch {} return Math.round(performance.memory.usedJSHeapSize / 1048576); });
const gpu = () => p.evaluate(() => { const r = __csd.store3d.st?.renderer; if (!r) return null; const m = r.info.memory, set = new Set(); let bytes = 0;
  __csd.store3d.st.scene.traverse((o) => { for (const mt of [].concat(o.material || [])) for (const k in mt) { const t = mt[k]; if (t && t.isTexture && !set.has(t)) { set.add(t); const im = t.image; if (im && im.width) bytes += im.width * im.height * 4 * (t.generateMipmaps !== false ? 1.33 : 1); } } if (o.material?.uniforms) for (const u of Object.values(o.material.uniforms)) { const t = u.value; if (t && t.isTexture && !set.has(t)) { set.add(t); const im = t.image; if (im && im.width) bytes += im.width * im.height * 4 * 1.33; } } });
  const big = []; for (const t of set) { const im = t.image; if (im && im.width * im.height >= 1048576) big.push((t.name || t.uuid.slice(0, 4)) + " " + im.width + "x" + im.height); } const c = r.domElement; return { big, tex: m.textures, geo: m.geometries, texMB: Math.round(bytes / 1048576), canvas: c.width + 'x' + c.height }; });
const a = { rss: rss(), heap: await heap() };
await p.evaluate(() => document.getElementById('btnStart').click()); await p.waitForFunction(() => __csd.S.mode === 'play', null, { timeout: 60000 }); await p.waitForTimeout(6000);
const z = { rss: rss(), heap: await heap(), use3d: await p.evaluate(() => __csd.store3d.use), gpu: await gpu() };
console.log(JSON.stringify({ q, how: a, play: z, rssJump: z.rss - a.rss }));
await b.close();

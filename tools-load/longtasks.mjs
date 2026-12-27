// Long tasks while the drive builds behind the drive how-to (the owner tapped START DRIVE and nothing happened for 12 s, Dec 27 2026).
// A phone at 4x slower CPU: every main-thread block over 200 ms, and how late a tap on START DRIVE is answered.  node tools-load/longtasks.mjs   (npm run dev)
import { chromium } from 'playwright-core';
const b = await chromium.launch({ executablePath: '/opt/pw-browsers/chromium-1194/chrome-linux/chrome', args: ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const p = await b.newPage({ viewport: { width: 393, height: 660 }, hasTouch: true, isMobile: true }); p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
const cdp = await p.context().newCDPSession(p); await cdp.send('Emulation.setCPUThrottlingRate', { rate: +(process.env.SLOW || 4) });
await p.route(/open-meteo|\/api\/scores/, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{"scores":[]}' }));
await p.addInitScript(() => { window.__lt = []; new PerformanceObserver((l) => { for (const e of l.getEntries()) if (e.duration > 200) window.__lt.push([Math.round(e.startTime), Math.round(e.duration)]); }).observe({ entryTypes: ['longtask'] }); });
await p.goto('http://localhost:5173/standalone.html?nosw&nostory' + (process.env.Q || '')); await p.waitForFunction(() => window.__csd?.S?.mode === 'title', null, { timeout: 600000 });
const t0 = await p.evaluate(() => performance.now());
await p.waitForTimeout(+(process.env.WAIT || 4000));
// tap through the title to the drive how-to, then START DRIVE
for (let i = 0; i < 30 && !(await p.evaluate(() => document.getElementById('ovDriveHow').classList.contains('on'))); i++) { await p.evaluate(() => document.getElementById('btnTitle').click()); await p.waitForTimeout(700); }
await p.waitForTimeout(1500);
await p.evaluate(() => { window.__btn0 = document.getElementById('btnDrive').textContent; }); const tap = await p.evaluate(() => performance.now()); { const q = await p.evaluate(() => { const r = document.getElementById('btnDrive').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }); await p.touchscreen.tap(q[0], q[1]); }
const seen = await p.waitForFunction(() => !document.getElementById('ovDriveHow').classList.contains('on') || document.getElementById('btnDrive').textContent !== window.__btn0, null, { timeout: 600000, polling: 50 }).then(() => p.evaluate(() => performance.now()));
const shown = await p.waitForFunction(() => performance.getEntriesByName('drive:flyover-or-chase-start').length, null, { timeout: 900000, polling: 100 }).then(() => p.evaluate(() => performance.getEntriesByName('drive:flyover-or-chase-start')[0].startTime));
const lt = await p.evaluate(() => window.__lt); const marks = await p.evaluate(() => performance.getEntriesByType('mark').map((m) => m.name + '@' + Math.round(m.startTime)).join(' '));
console.log(marks);
console.log(JSON.stringify({ tapAt: Math.round(tap - t0), answeredAfterMs: Math.round(seen - tap), driveStartsAfterMs: Math.round(shown - tap), longTasks: lt.length, worst: lt.sort((a, b) => b[1] - a[1]).slice(0, 8) }));
await b.close();

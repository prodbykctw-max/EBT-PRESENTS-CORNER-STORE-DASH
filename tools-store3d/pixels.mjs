// node tools-store3d/pixels.mjs <checkout root> <outDir> [extra query, e.g. &fx=new]   (SPOTS=A,B env: only those)
// Lossless PNGs of the 3D store preview at fixed spots (390 x 844, dpr 2) + triangles and frame time, for pixel-exact before/after checks:
// run it on two checkouts and compare the PNGs (any changed pixel is a change). Used for trimHidden (Dec 27 2026).
import { chromium } from 'playwright-core'; import { spawn } from 'child_process'; import fs from 'fs';
const [ROOT, out, extra=''] = process.argv.slice(2); fs.mkdirSync(out,{recursive:true});
const ALL = { A:'px=330&py=330&bx=560&by=360&items=MILK', B:'px=430&py=610&bx=330&by=760&pay=1', C:'px=300&py=1318&bx=470&by=1180&items=APPLE',
 D:'px=60&py=200&bx=120&by=300', E:'px=800&py=200&bx=700&by=250', F:'px=60&py=1750&bx=200&by=1700', G:'px=800&py=1750&bx=650&by=1650&items=all', H:'px=430&py=1000&bx=430&by=900&items=all', I:'px=200&py=900&bx=600&by=700', J:'px=650&py=1450&bx=300&by=1500', K:'px=430&py=1560&bx=250&by=1500' };
const ONLY=(process.env.SPOTS||Object.keys(ALL).join(',')).split(','); const SPOTS=Object.fromEntries(ONLY.map(k=>[k,ALL[k]]));
const PORT=5600+Math.floor(Math.random()*300), srv=spawn('node',[ROOT+'/scripts/serve.mjs',String(PORT)],{stdio:'ignore'}); await new Promise(r=>setTimeout(r,1000));
const b=await chromium.launch({executablePath:'/opt/pw-browsers/chromium-1194/chrome-linux/chrome',args:['--no-sandbox','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']});
const res={};
try { for (const [n,q] of Object.entries(SPOTS)) {
  const p=await b.newPage({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true}); const errs=[]; p.on('pageerror',e=>errs.push(e.message));
  await p.goto(`http://localhost:${PORT}/store3d/index.html?loop=0&${q}${extra}`); await p.waitForFunction(()=>window.__s3dReady||window.__s3dError,null,{timeout:600000});
  const r=await p.evaluate(()=>{ const s=window.__s3d, gl=s.renderer.getContext(), px=new Uint8Array(4); let st; const t=[];
    for(let i=0;i<5;i++){const a=performance.now(); st=window.__renderOnce(0); gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,px); t.push(performance.now()-a);} t.sort((x,y)=>x-y);
    return {st, ms:+t[2].toFixed(0), trim:s.timings.trim||null, url:s.canvas.toDataURL('image/png')}; });
  fs.writeFileSync(`${out}/${n}.png`, Buffer.from(r.url.split(',')[1],'base64')); delete r.url; res[n]={...r, errs}; await p.close(); } }
finally { await b.close(); srv.kill(); }
console.log(JSON.stringify(res));

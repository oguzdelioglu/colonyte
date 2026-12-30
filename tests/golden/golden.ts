// "Birebir aynı arı" kanıtı: orijinal dosya ile yeni motoru aynı tarayıcıda çizip piksel farkını ölçer.
import { createServer } from 'vite';
import { mkdirSync } from 'node:fs';
import { launch, collectErrors } from '../../scripts/browser.ts';

const TIMES = [0, 0.6, 1.2, 1.8], N = 8, SHUTTER = 0.016, MIN_PSNR = 45;
const vite = await createServer({ configFile: 'vite.config.ts', server: { port: 5199, strictPort: true, host: '127.0.0.1' }, logLevel: 'error' }); await vite.listen();
const b = await launch(); mkdirSync('.shots', { recursive: true }); let ok = true;
try {
  const orig = await b.newPage({ viewport: { width: 1920, height: 1080 } }), mine = await b.newPage({ viewport: { width: 1920, height: 1080 } }), errs = collectErrors(mine);
  await orig.goto('file://' + process.cwd() + '/ari-saf-webgl.html#capture'); await orig.waitForFunction('window.ready===true', undefined, { timeout: 60000 });
  await mine.goto('http://127.0.0.1:5199/studio.html?golden');
  await mine.waitForFunction('window.ready===true', undefined, { timeout: 60000 }).catch(() => { throw new Error('stüdyo açılmadı:\n' + errs.join('\n')); });
  console.log(await mine.evaluate('window.goldenInfo'));
  const grab = (fn: string) => `(()=>{window.${fn}(T,${N},${SHUTTER});const c=document.getElementById('c'),g=c.getContext('webgl2'),p=new Uint8Array(1920*1080*4);g.bindFramebuffer(g.FRAMEBUFFER,null);g.readPixels(0,0,1920,1080,g.RGBA,g.UNSIGNED_BYTE,p);let s='';for(let i=0;i<p.length;i+=32768)s+=String.fromCharCode.apply(null,p.subarray(i,i+32768));return btoa(s);})()`;
  for (const t of TIMES) {
    const [A, B] = (await Promise.all([orig.evaluate(grab('beeDraw').replace('T', String(t))), mine.evaluate(grab('goldenDraw').replace('T', String(t)))])).map((s) => Buffer.from(s as string, 'base64')) as [Buffer, Buffer];
    let se = 0, max = 0, diff = 0; for (let i = 0; i < A.length; i++) { if ((i & 3) === 3) continue; const d = Math.abs(A[i]! - B[i]!); se += d * d; if (d > max) max = d; if (d > 8) diff++; }
    const mse = se / (A.length * 0.75), psnr = mse ? 10 * Math.log10((255 * 255) / mse) : Infinity; if (psnr < MIN_PSNR) ok = false;
    console.log(`t=${t.toFixed(1)}  PSNR ${psnr.toFixed(2)} dB  en büyük fark ${max}  8 seviyeden farklı kanal: ${diff}`);
  }
  await mine.evaluate(`window.goldenDraw(0,32,${SHUTTER})`); await mine.screenshot({ path: '.shots/yeni-motor.png' }); await orig.evaluate(`window.beeDraw(0,32,${SHUTTER})`); await orig.screenshot({ path: '.shots/orijinal.png' });
  if (errs.length) { console.log('konsol:', errs.join('\n')); ok = false; }
} finally { await b.close(); await vite.close(); }
console.log(ok ? `GEÇTİ (eşik ${MIN_PSNR} dB)` : 'KALDI'); process.exit(ok ? 0 : 1);

// Oyunu gerçek sunucuyla başsız Chrome'da açar, senaryoyu yürütür ve ekran görüntüsü alır.
// node scripts/play-shots.ts isim '<js>' kare_sayısı [isim js kare ...]   (URLQ ek sorgu, W/H boyut)
// MENU=1: açılış ekranında başlar. SEASON (0..4) ve DAY (0..1): sunucu saati. Kareler elle ilerletilir (sınırsız kare hızı GPU'yu boğmasın diye). Kapılar otomatik seçilir.
import { mkdirSync } from 'node:fs';
import { collectErrors, launch } from './browser.ts';
import { offsetFor, stage } from './stage.ts';

const [, , ...args] = process.argv;
const W = Number(process.env.W ?? 1280);
const H = Number(process.env.H ?? 720);
mkdirSync('.shots', { recursive: true });
setTimeout(
  () => {
    console.log('SÜRE AŞILDI');
    process.exit(2);
  },
  Number(process.env.LIMIT ?? 55) * 1000,
).unref(); // takılırsa kendini ve sunucusunu kapatır
const [S, b] = await Promise.all([
  stage({
    ...(process.env.DB ? { DB: process.env.DB } : {}),
    TIME_OFFSET: String(offsetFor(Number(process.env.SEASON ?? 1.3), Number(process.env.DAY ?? 0.42))),
  }),
  launch(),
]);
try {
  const p = await b.newPage({
    viewport: { width: W, height: H },
    hasTouch: !!process.env.TOUCH,
    isMobile: !!process.env.TOUCH,
  });
  const errs = collectErrors(p);
  await p.goto(
    `${S.url}/?${process.env.MENU ? '' : 'auto=Deneme&'}manual&q=${process.env.Q ?? 'high'}${process.env.URLQ ? `&${process.env.URLQ}` : ''}`,
  );
  await p
    .waitForFunction(
      process.env.MENU ? 'window.ready===true' : 'window.ready===true&&game.joined&&game.net.self',
      undefined,
      { timeout: 30000 },
    )
    .catch(() => {
      throw new Error(`açılmadı:\n${errs.join('\n')}`);
    });
  const bad = (await p.evaluate('checkPrograms()')) as string[];
  if (bad.length) {
    throw new Error(`SHADER HATASI:\n${bad.join('\n---\n')}`);
  }
  console.log('açılış', Math.round((await p.evaluate('bootMs')) as number), 'ms');
  await p.evaluate(
    `window.run=async(ms)=>{const t0=performance.now();let l=t0;do{const n=performance.now();step(Math.min(.1,Math.max(.008,(n-l)/1000)));l=n;await new Promise(r=>setTimeout(r,10));}while(performance.now()-t0<ms)};window.tp=(x,y,z,yaw,pitch)=>{game.net.send({t:'dev',tp:[x,y,z]});if(yaw!==undefined)game.input.yaw=yaw;if(pitch!==undefined)game.input.pitch=pitch;setTimeout(()=>game.cam.snap(),60)};window.avg=(x0,y0,x1,y1)=>{const g=document.getElementById('c').getContext('webgl2');game.frame(.016);g.bindFramebuffer(g.FRAMEBUFFER,null);const W=g.drawingBufferWidth,H=g.drawingBufferHeight,w=Math.round((x1-x0)*W),h=Math.round((y1-y0)*H),b=new Uint8Array(w*h*4);g.readPixels(Math.round(x0*W),Math.round((1-y1)*H),w,h,g.RGBA,g.UNSIGNED_BYTE,b);const s=[0,0,0];let v=0;for(let i=0;i<b.length;i+=4){s[0]+=b[i];s[1]+=b[i+1];s[2]+=b[i+2];v+=b[i+1]*b[i+1];}const n=w*h,m=s.map(q=>+(q/n).toFixed(1));return [...m,+Math.sqrt(Math.max(0,v/n-(s[1]/n)**2)).toFixed(1)]};window.near=(sp,dx,dy,dz,yaw,pitch,season=1.3,k=7)=>{const f=game.world.flowers.filter(f=>f.sp===sp)[k];game.scene.force={day:0.42,season};tp(f.x+dx,f.y+dy,f.z+dz,yaw,pitch);return [f.x,f.y,f.z,f.r].map(v=>+v.toFixed(1))}`,
  );
  for (let i = 0; i < args.length; i += 3) {
    const js = args[i + 1] || 'void 0';
    const r = await p.evaluate(js.startsWith('{') ? `(()=>${js})()` : js);
    await p.evaluate(`run(${Number(args[i + 2] ?? 350)})`);
    if (args[i] !== '-') await p.screenshot({ path: `.shots/${args[i]}.png` });
    if (r !== undefined) console.log(args[i], JSON.stringify(r));
  }
  if (errs.length) console.log('KONSOL:', [...new Set(errs)].slice(0, 8).join('\n'));
} catch (e) {
  console.log(String((e as Error).message).slice(0, 3000));
  process.exitCode = 1;
} finally {
  await b.close();
  await S.close();
}
process.exit();

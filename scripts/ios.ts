// Oyunu iOS simülatörünün Safari'sinde açar: WebKit'e özgü gölgelendirici ve düzen sorunlarını yakalar. Ses açılmaz (geliştirme adresi sessizdir, dokunma da yok).
// UDID=… node scripts/ios.ts isim '<js>' ms [isim js ms ...]   (URLQ ek sorgu, MENU=1 açılış ekranı, isim '-' ise görüntü alınmaz)
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import type { Plugin } from 'vite';
import { offsetFor, stage } from './stage.ts';

const args = process.argv.slice(2);
const dev = process.env.UDID ?? 'booted';
const sim = (...a: string[]) =>
  execFileSync('xcrun', ['simctl', ...a], { stdio: ['ignore', 'pipe', 'ignore'] }).toString();
mkdirSync('.shots', { recursive: true });
setTimeout(
  () => {
    console.log('SÜRE AŞILDI');
    process.exit(2);
  },
  Number(process.env.LIMIT ?? 70) * 1000,
).unref();
const cmds: { js: string; done: (r: string) => void }[] = [];
const wait: ((c: string) => void)[] = [];
const open = new Map<number, (r: string) => void>();
let id = 0;
const send = () => {
  while (cmds.length && wait.length) {
    const c = cmds.shift()!;
    open.set(++id, c.done);
    wait.shift()!(JSON.stringify({ id, js: c.js }));
  }
};
const ev = (js: string) =>
  new Promise<string>((done) => {
    cmds.push({ js, done });
    send();
  });
const AGENT = `const P=(u,o)=>fetch(u,{method:'POST',body:JSON.stringify(o)}).catch(()=>{});addEventListener('error',e=>P('/__log',['hata',e.message,e.filename,e.lineno]));addEventListener('unhandledrejection',e=>P('/__log',['reddedildi',String(e.reason&&e.reason.stack||e.reason)]));for(const k of ['error','warn']){const o=console[k];console[k]=(...a)=>{P('/__log',[k,...a.map(String)]);o.apply(console,a)}}(async()=>{for(;;){try{const c=await(await fetch('/__cmd')).json();let r;try{r=await(0,eval)(c.js)}catch(e){r='HATA '+e}await P('/__done',{id:c.id,r:r===undefined?null:r})}catch{await new Promise(r=>setTimeout(r,300))}}})()`;
const agent: Plugin = {
  name: 'ios-agent',
  transformIndexHtml: () => [{ tag: 'script', children: AGENT, injectTo: 'head-prepend' }],
  configureServer(s) {
    s.middlewares.use((req, res, next) => {
      const u = req.url ?? '';
      if (!u.startsWith('/__')) {
        next();
        return;
      }
      if (u === '/__cmd') {
        wait.push((c) => res.end(c));
        send();
        return;
      }
      let b = '';
      req.on('data', (d) => {
        b += d;
      });
      req.on('end', () => {
        res.end('{}');
        const o = JSON.parse(b);
        if (u === '/__log') console.log('  [safari]', o.join(' ').slice(0, 1500));
        else {
          open.get(o.id)?.(JSON.stringify(o.r));
          open.delete(o.id);
        }
      });
    });
  },
};
const S = await stage(
  { TIME_OFFSET: String(offsetFor(Number(process.env.SEASON ?? 1.35), Number(process.env.DAY ?? 0.42))) },
  [agent],
);
sim('openurl', dev, `${S.url}/?${process.env.MENU ? '' : 'auto=iPhone&'}${process.env.URLQ ?? ''}`);
console.log(
  'hazır',
  await ev(
    `new Promise(r=>{const t=setInterval(()=>{if(window.ready===true&&(${process.env.MENU ? 'true' : 'window.game&&game.joined&&game.pred.ready'})){clearInterval(t);const g=document.getElementById('c').getContext('webgl2'),x=g.getExtension('WEBGL_debug_renderer_info');r({acilis:Math.round(bootMs),gpu:x&&g.getParameter(x.UNMASKED_RENDERER_WEBGL),float:!!g.getExtension('EXT_color_buffer_float'),half:!!g.getExtension('EXT_color_buffer_half_float'),blend:!!g.getExtension('EXT_float_blend'),shader:window.checkPrograms?checkPrograms():[],ekran:[innerWidth,innerHeight,devicePixelRatio]})}},150)})`,
  ),
);
await ev(
  `(()=>{window.tp=(x,y,z,yaw,pitch)=>{game.net.send({t:'dev',tp:[x,y,z]});if(yaw!==undefined)game.input.yaw=yaw;if(pitch!==undefined)game.input.pitch=pitch;setTimeout(()=>game.cam.snap(),60)}})()`,
);
for (let i = 0; i < args.length; i += 3) {
  const r = await ev(args[i + 1] || 'null');
  await new Promise((q) => setTimeout(q, Number(args[i + 2] ?? 500)));
  if (args[i] !== '-') sim('io', dev, 'screenshot', `.shots/${args[i]}.png`);
  if (r !== 'null') console.log(args[i], r);
}
await S.close();
process.exit(0);

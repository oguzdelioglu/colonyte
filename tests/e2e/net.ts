// Faz 2 kabulü: iki tarayıcı birbirini görür; 120 ms yapay gecikmede kendi arında sıçrama olmaz.
import { collectErrors, launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';

const S = await stage({ TIME_OFFSET: String(offsetFor(1.35, 0.42)) });
const b = await launch();
let bad = 0;
const check = (n: string, ok: boolean, d: unknown = '') => {
  console.log(ok ? '✔' : '✖', n, d);
  if (!ok) bad++;
};
try {
  const open = async (name: string, lag: number) => {
    const p = await b.newPage({ viewport: { width: 640, height: 360 } });
    const errs = collectErrors(p);
    await p.goto(`${S.url}/?auto=${name}&q=low&lag=${lag}`);
    await p.waitForFunction('window.ready===true&&game.joined&&game.pred.ready', undefined, { timeout: 30000 });
    return { p, errs };
  };
  const [A, B] = await Promise.all([open('Ayse', 120), open('Banu', 0)]);
  const tp = (o: { p: typeof A.p }, at: number[]) =>
    o.p.evaluate(`game.net.send(${JSON.stringify({ t: 'dev', tp: at, set: { heat: 36, energy: 100 } })})`);
  await tp(A, [0, 60, -560]);
  await tp(B, [14, 60, -556]);
  await A.p.waitForTimeout(1200);
  const idA = (await A.p.evaluate('game.net.self.id')) as number;
  const idB = (await B.p.evaluate('game.net.self.id')) as number;
  check('A, B arısını görüyor', (await A.p.evaluate(`game.net.remotes.has(${idB})`)) as boolean);
  check('B, A arısını görüyor', (await B.p.evaluate(`game.net.remotes.has(${idA})`)) as boolean);
  // A karışık bir uçuş yapar: ileri, sprint, dönüş, yükselme, fren, konma
  await A.p.evaluate(
    'game.input.yaw=Math.PI;game.input.pitch=0;game.pred.worst=0;game.jumps=0;game.pred.corrections=0',
  );
  const key = (k: string, d: boolean) => A.p.keyboard[d ? 'down' : 'up'](k);
  await key('w', true);
  await A.p.waitForTimeout(900);
  await key('Shift', true);
  await A.p.evaluate('game.input.yaw=2.4');
  await A.p.waitForTimeout(900);
  await key('Space', true);
  await A.p.waitForTimeout(400);
  await key('Space', false);
  await key('Shift', false);
  await key('w', false);
  await key('a', true);
  await A.p.waitForTimeout(500);
  await key('a', false);
  await A.p.evaluate('game.input.pitch=-1.2');
  await key('w', true);
  await A.p.waitForFunction('game.pred.body.mode===1', undefined, { timeout: 9000 }).catch(() => {});
  await key('w', false);
  await A.p.waitForTimeout(900);
  const r = (await A.p.evaluate(
    '({worst:game.pred.worst,jumps:game.jumps,cor:game.pred.corrections,mode:game.pred.body.mode,rtt:game.net.rtt,pend:game.pred.pending.length,pos:[game.pred.body.x,game.pred.body.y,game.pred.body.z],kbs:game.net.rate/1024})',
  )) as any;
  check(
    '120 ms gecikmede öngörü sapması yok',
    r.worst < 0.05,
    `en büyük düzeltme ${r.worst.toFixed(4)} birim, ${r.cor} düzeltme, rtt ${r.rtt.toFixed(0)} ms, bekleyen girdi ${r.pend}`,
  );
  check('görünür sıçrama yok', r.jumps === 0, `${r.jumps}`);
  check('arı kondu ve yürüyor', r.mode === 1, `kip ${r.mode}`);
  const seen = (await B.p.evaluate(`game.positions()[${idA}]`)) as number[] | undefined;
  check(
    'B, A arısını doğru yerde görüyor',
    !!seen && Math.hypot(seen[0]! - r.pos[0], seen[1]! - r.pos[1], seen[2]! - r.pos[2]) < 1.5,
    seen?.map((v) => v.toFixed(1)),
  );
  // yürüyüşte de sapma olmasın
  await A.p.evaluate('game.pred.worst=0;game.input.pitch=-0.4');
  await key('w', true);
  await A.p.waitForTimeout(1500);
  await key('w', false);
  const w = (await A.p.evaluate('game.pred.worst')) as number;
  check('yürüyüşte sapma yok', w < 0.05, w.toFixed(4));
  const smooth = (await B.p.evaluate(
    `(async()=>{const id=${idA};let last=null,lv=null,worst=0;for(let i=0;i<120;i++){await new Promise(requestAnimationFrame);const p=game.positions()[id];if(!p)continue;if(last){const v=p.map((x,k)=>x-last[k]);if(lv)worst=Math.max(worst,Math.hypot(...v.map((x,k)=>x-lv[k])));lv=v;}last=p;}return worst})()`,
  )) as number;
  check('öteki arının hareketi pürüzsüz', smooth < 1.2, smooth.toFixed(3));
  console.log(`  bant genişliği ${r.kbs.toFixed(1)} KB/sn`);
  const errs = [...A.errs, ...B.errs].filter((e) => !/GPU stall|ReadPixels/.test(e));
  check('konsol temiz', errs.length === 0, errs.slice(0, 3).join('\n'));
} finally {
  await b.close();
  await S.close();
}
console.log(bad ? `${bad} BAŞARISIZ` : 'HEPSİ GEÇTİ');
process.exit(bad ? 1 : 0);

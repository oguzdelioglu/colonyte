// Kamera kumandası: fare, tekerlek, dokunmatik ve ayarlar gerçek tarayıcı olaylarıyla denenir. Sessizdir.
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import type { CDPSession, Page } from 'playwright-core';
import { collectErrors, launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';
import { Mode } from '../../shared/actions.ts';

setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 90000).unref();
mkdirSync('.shots', { recursive: true });
const [S, b] = await Promise.all([stage({ TIME_OFFSET: String(offsetFor(1.35, 0.4)) }), launch(true)]);
const all: string[][] = [];
let failed = 0;
let last = Date.now();
const step = async (name: string, f: () => Promise<void>) => {
  try {
    await f();
    console.log(`✔ ${name} (${((Date.now() - last) / 1000).toFixed(1)} sn)`);
  } catch (e) {
    failed++;
    console.log(
      `✖ ${name}: ${String((e as Error).message)
        .split('\n')
        .slice(0, 4)
        .join(' | ')}`,
    );
  }
  last = Date.now();
};
const ev = <T>(p: Page, js: string) => p.evaluate(js) as Promise<T>;
const until = (p: Page, js: string, ms = 9000) => p.waitForFunction(js, undefined, { timeout: ms, polling: 30 });
const dev = (p: Page, o: object) => ev(p, `game.net.send(${JSON.stringify({ t: 'dev', ...o })})`);
const gap = '(()=>{const c=game.cam.cam.pos,v=game.pred.view;return Math.hypot(c.x-v.x,c.y-v.y,c.z-v.z)})()';
const hover = async (p: Page) => {
  const y = await ev<number>(p, 'game.world.height(300,100)+45');
  await dev(p, { set: { heat: 37, energy: 95, hp: 100 }, tp: [300, y, 100] });
  await until(p, `game.self.mode===${Mode.fly}&&Math.abs(game.self.x-300)<20`);
  await p.waitForTimeout(700);
};
const open = async (o: { width: number; height: number; touch?: boolean }) => {
  const c = await b.newContext({
    viewport: { width: o.width, height: o.height },
    locale: 'tr-TR',
    hasTouch: !!o.touch,
    isMobile: !!o.touch,
  });
  const p = await c.newPage();
  all.push(collectErrors(p));
  await p.goto(`${S.url}/?auto=Deneme&q=low`);
  await until(p, 'window.ready===true&&game.joined&&game.self', 30000);
  await hover(p);
  return p;
};
const [D, T] = await Promise.all([open({ width: 960, height: 540 }), open({ width: 390, height: 844, touch: true })]);

await step('tekerlek: uzaklaşır, yakınlaşır, sınırda durur, hatırlanır', async () => {
  await D.mouse.move(480, 200);
  const d0 = await ev<number>(D, gap);
  await D.mouse.wheel(0, 120);
  await D.mouse.wheel(0, 120);
  await until(D, 'game.cam.reach>1.3');
  await D.waitForTimeout(900);
  const d1 = await ev<number>(D, gap);
  assert.ok(d1 > d0 * 1.15, `${d0.toFixed(2)} → ${d1.toFixed(2)}`);
  for (let i = 0; i < 8; i++) await D.mouse.wheel(0, -240);
  await until(D, 'game.cam.reach<=0.5501');
  for (let i = 0; i < 11; i++) await D.mouse.wheel(0, 240);
  await until(D, 'game.cam.reach>=1.8999');
  assert.equal(
    await ev(D, `JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.includes('settings')))).dist`),
    1.9,
  );
});
await step('kilit yokken basılı tutup sürükleyerek bakılır', async () => {
  await ev(D, `game.canvas.requestPointerLock=()=>Promise.reject(new Error('izin yok'))`);
  const y0 = await ev<number>(D, 'game.input.yaw');
  await D.mouse.move(400, 300);
  await D.mouse.down();
  await D.mouse.move(500, 300, { steps: 5 });
  await D.mouse.up();
  const y1 = await ev<number>(D, 'game.input.yaw');
  assert.ok(Math.abs(y0 - y1 - 0.23) < 0.03, `dönüş ${(y0 - y1).toFixed(3)}`);
  await D.mouse.move(600, 300, { steps: 3 });
  assert.equal(await ev<number>(D, 'game.input.yaw'), y1);
  await ev(D, 'delete game.canvas.requestPointerLock');
});
await step('kilide hiç izin verilmezse fare serbestken de bakılır, kenarda dönüş sürer, tıklama saldırır', async () => {
  await ev(D, `game.canvas.requestPointerLock=()=>Promise.reject(new Error('izin yok'))`);
  await D.mouse.move(480, 300);
  for (let i = 0; i < 2; i++) {
    await D.mouse.down();
    await D.mouse.up();
  }
  await until(D, 'game.input.free', 5000);
  const y0 = await ev<number>(D, 'game.input.yaw');
  await D.mouse.move(580, 300, { steps: 5 });
  const y1 = await ev<number>(D, 'game.input.yaw');
  assert.ok(Math.abs(y0 - y1 - 0.23) < 0.03, `dönüş ${(y0 - y1).toFixed(3)}`);
  await D.mouse.move(955, 300, { steps: 6 });
  const y2 = await ev<number>(D, 'game.input.yaw');
  await D.waitForTimeout(500);
  const y3 = await ev<number>(D, 'game.input.yaw');
  const turned = Math.atan2(Math.sin(y2 - y3), Math.cos(y2 - y3));
  assert.ok(turned > 0.3, `kenarda ${turned.toFixed(3)}`);
  await D.mouse.move(480, 300);
  await D.mouse.down();
  await D.waitForTimeout(80);
  assert.ok((await ev<number>(D, 'game.input.btn')) & 16, 'tıklama saldırmadı');
  await D.mouse.up();
  await ev(D, 'delete game.canvas.requestPointerLock;game.input.free=false');
});
await step('bakarken kazara kayan parmak uzaklığı değiştirmez', async () => {
  const r0 = await ev<number>(D, 'game.cam.reach');
  for (let i = 0; i < 12; i++)
    await ev(
      D,
      `(()=>{game.input.lookT=0;game.canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:-6,cancelable:true}))})()`,
    );
  assert.equal(await ev<number>(D, 'game.cam.reach'), r0);
  await ev(D, 'game.input.lookT=9');
  for (let i = 0; i < 12; i++)
    await ev(D, `game.canvas.dispatchEvent(new WheelEvent('wheel',{deltaY:-6,cancelable:true}))`);
  assert.ok((await ev<number>(D, 'game.cam.reach')) < r0, 'bilerek kaydırınca yakınlaşmadı');
});
await step('imleç kilidinde sahte büyük sıçrama bakışı savurmaz', async () => {
  await D.mouse.click(480, 270);
  await until(D, 'game.input.locked', 3000);
  await D.waitForTimeout(80);
  const r = await ev<number[]>(
    D,
    `(()=>{const I=game.input,m=(x,y)=>document.dispatchEvent(new MouseEvent('mousemove',{movementX:x,movementY:y,bubbles:true}));for(let i=0;i<8;i++)m(6,0);const a=I.yaw;m(1400,-900);const b=I.yaw,c=I.pitch;for(let i=0;i<4;i++)m(40+i*40,0);return [a-b,c,b-I.yaw]})()`,
  );
  assert.ok(Math.abs(r[0]!) < 1e-9, `sıçrama ${r[0]}`);
  assert.ok(r[2]! > 0.8, `hızlı hareket de süzüldü ${r[2]}`);
});
await step('ayarlar: uzaklık ve görüş açısı anında uygulanır', async () => {
  await D.keyboard.press('KeyP');
  await D.getByText('Ayarlar', { exact: true }).first().click();
  const set = async (label: string, v: number) => {
    const i = D.getByLabel(label).first();
    await i.evaluate((e, v) => {
      (e as HTMLInputElement).value = String(v);
      e.dispatchEvent(new Event('input', { bubbles: true }));
      e.dispatchEvent(new Event('change', { bubbles: true }));
    }, v);
  };
  assert.ok(await D.getByRole('tab', { name: 'Kamera' }).isVisible());
  await set('Kamera uzaklığı', 1);
  await set('Görüş açısı', 1.2);
  await until(D, 'Math.abs(game.cam.reach-1)<.03&&Math.abs(game.cam.wide-1.2)<.03');
  await D.screenshot({ path: '.shots/kamera-ayar.png' });
  await set('Görüş açısı', 1);
  await D.keyboard.press('Escape');
  await D.keyboard.press('Escape');
  await until(D, 'game.input.enabled', 4000);
});
await step('dolaşırken bakış nereye dönerse dönsün arı kadrajda', async () => {
  await dev(D, { cell: 17130 });
  await until(D, `game.self.mode===${Mode.walk}`);
  await D.waitForTimeout(500);
  await ev(
    D,
    `(()=>{const G=game,I=G.input;window.kadraj=[];I.enabled=true;let t=0;G.onFrame=dt=>{t+=dt;I.yaw+=1.6*dt;I.pitch+=1.5*Math.cos(t*1.3)*dt;const v=G.pred.view,c=G.cam.cam,q=c.project(v.x,v.y,v.z,2,2);window.kadraj.push(G.cam.hide?0:q?Math.max(Math.abs(q[0]-1),Math.abs(q[1]-1)):9)}})()`,
  );
  await D.keyboard.down('KeyW');
  await D.waitForTimeout(4000);
  await D.keyboard.up('KeyW');
  const k = await ev<number[]>(D, '(game.onFrame=()=>{},window.kadraj)');
  const out = k.filter((v) => v > 0.97).length;
  assert.ok(k.length > 60, `yalnız ${k.length} kare`);
  assert.ok(out <= k.length * 0.02, `${out}/${k.length} karede kadraj dışı`);
});

const C: CDPSession = await T.context().newCDPSession(T);
const touch = (type: string, pts: [number, number, number][]) =>
  C.send('Input.dispatchTouchEvent', {
    type: type as 'touchStart',
    touchPoints: pts.map(([id, x, y]) => ({ id, x, y })),
  });
await step('iki parmak: açınca yakınlaşır, bırakınca bakış savrulmaz', async () => {
  const r0 = await ev<number>(T, 'game.cam.reach');
  await touch('touchStart', [[1, 280, 380]]);
  await touch('touchStart', [
    [1, 280, 380],
    [2, 320, 420],
  ]);
  for (let i = 1; i <= 6; i++)
    await touch('touchMove', [
      [1, 280 - i * 5, 380 - i * 5],
      [2, 320 + i * 5, 420 + i * 5],
    ]);
  const r1 = await ev<number>(T, 'game.cam.reach');
  assert.ok(r1 < r0 * 0.75, `${r0} → ${r1}`);
  const y = await ev<number>(T, 'game.input.yaw');
  await touch('touchEnd', [[2, 350, 450]]);
  await touch('touchMove', [[2, 351, 450]]);
  const y1 = await ev<number>(T, 'game.input.yaw');
  assert.ok(Math.abs(y - y1) < 0.05, `savrulma ${Math.abs(y - y1).toFixed(3)}`);
  await touch('touchEnd', []);
});
await step('tek parmak bakar; yalnız çubukla da dönülür', async () => {
  const y0 = await ev<number>(T, 'game.input.yaw');
  await touch('touchStart', [[1, 250, 300]]);
  for (let i = 1; i <= 5; i++) await touch('touchMove', [[1, 250 + i * 10, 300]]);
  await touch('touchEnd', []);
  const y1 = await ev<number>(T, 'game.input.yaw');
  assert.ok(Math.abs(y0 - y1 - 0.31) < 0.04, `dönüş ${(y0 - y1).toFixed(3)}`);
  await touch('touchStart', [[1, 80, 600]]);
  await touch('touchMove', [[1, 130, 600]]);
  await T.waitForTimeout(1500);
  const y2 = await ev<number>(T, 'game.input.yaw');
  await touch('touchEnd', []);
  assert.ok(y1 - y2 > 0.4, `çubukla dönüş ${(y1 - y2).toFixed(3)}`);
  await T.screenshot({ path: '.shots/kamera-telefon.png' });
});
const bad = [...new Set(all.flat())];
if (bad.length) {
  failed++;
  console.log('KONSOL', bad.slice(0, 5).join('\n'));
}
await b.close();
await S.close();
console.log(failed ? `KALDI: ${failed}` : 'GEÇTİ');
process.exit(failed ? 1 : 0);

// Rehber ve açılış ekranının bağlantıları: derlenmiş paketi sunucunun kendi dosya koduyla açar. Sessizdir, pencere açmaz. Önce: npm run build
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Page } from 'playwright-core';
import { collectErrors, launch } from '../../scripts/browser.ts';
import { serveStatic } from '../../server/static.ts';

setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 60000).unref();
const files = serveStatic(process.env.DIST ?? 'dist');
const web = createServer((a, b) => void files(a, b));
await new Promise<void>((r) => web.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${(web.address() as AddressInfo).port}`;
const b = await launch(true);
let bad = 0;
const ok = (n: string, v: boolean, x: unknown = '') => {
  if (!v) bad++;
  console.log(v ? '✔' : '✖', n, v ? '' : JSON.stringify(x));
};
async function open(path: string, w: number, h: number, locale: string, touch = false) {
  const p = await (
    await b.newContext({ viewport: { width: w, height: h }, hasTouch: touch, isMobile: touch, locale })
  ).newPage();
  const errs = collectErrors(p);
  p.setDefaultTimeout(8000);
  await p.goto(url + path);
  return { p, errs };
}
/** Taşma, çift kimlik, boşa giden iç bağlantı, dolmamış yer tutucu, açılmayan resim. */
const audit = (p: Page) =>
  p.evaluate(async () => {
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    const pics = [...document.images];
    for (const i of pics) i.loading = 'eager';
    await Promise.all(pics.map((i) => i.decode().catch(() => {})));
    return {
      wide: document.documentElement.scrollWidth - innerWidth,
      twice: ids.filter((x, i) => ids.indexOf(x) !== i),
      dead: [...document.querySelectorAll('a[href^="#"]')]
        .map((a) => a.getAttribute('href')!.slice(1))
        .filter((x) => !ids.includes(x)),
      holes: document.body.textContent!.match(/\{[a-z]+\}|undefined|NaN|<!--/g) ?? [],
      pics: pics.filter((i) => !i.naturalWidth).map((i) => i.src),
      n: pics.length,
    };
  });
await Promise.all(
  [
    ['/rehber/', 'tr', 1366, 800, false, 'kraliçe', 'KRALICE'],
    ['/guide/', 'en', 390, 844, true, 'mantis', 'MANTIS'],
  ].map(async ([path, l, w, h, touch, word, typed]) => {
    const { p, errs } = await open(
      path as string,
      w as number,
      h as number,
      l === 'tr' ? 'tr-TR' : 'en-US',
      touch as boolean,
    );
    const a = await audit(p);
    const clean = { ...a, wide: a.wide > 0 };
    ok(
      `${path} düzen temiz, ${a.n} resim`,
      !clean.wide && !a.twice.length && !a.dead.length && !a.holes.length && !a.pics.length && a.n > 20,
      a,
    );
    ok(`${path} dili ${l}`, (await p.locator('html').getAttribute('lang')) === l);
    await p.locator('#q').fill(typed as string);
    const first = (await p.locator('#hits li').first().textContent()) ?? '';
    ok(`${path} arama`, first.toLocaleLowerCase(l as string).includes(word as string), first);
    await p.locator('#q').press('Enter');
    await p.waitForTimeout(900);
    const y = await p.evaluate(() => scrollY);
    ok(`${path} sonuca gider`, y > 500, y);
    if (!touch) {
      // every section in the list marks itself, by click and by scrolling
      const wrong = await p.evaluate(async () => {
        const f = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
        const cur = () => document.querySelector('#toc [aria-current]')?.getAttribute('href');
        const bad: string[] = [];
        const L = [...document.querySelectorAll<HTMLAnchorElement>('#toc a')];
        document.documentElement.style.scrollBehavior = 'auto';
        for (const a of L) {
          a.click();
          await f();
          if (cur() !== a.getAttribute('href')) bad.push(`click ${a.hash} → ${cur()}`);
        }
        for (const a of L) {
          const s = document.querySelector(a.hash)!;
          dispatchEvent(new WheelEvent('wheel'));
          s.scrollIntoView();
          await f();
          const end = innerHeight + scrollY > document.documentElement.scrollHeight - 4;
          if (!end && cur() !== a.getAttribute('href')) bad.push(`scroll ${a.hash} → ${cur()}`);
        }
        document.documentElement.style.scrollBehavior = '';
        return bad;
      });
      ok(`${path} içindekiler doğru bölümü gösterir`, !wrong.length, wrong);
    }
    if (touch) {
      await p.locator('.toc-b').click();
      await p.locator('#toc a[href="#combat"]').click();
      const there = await p
        .waitForFunction(
          () => Math.abs(document.querySelector('#combat')!.getBoundingClientRect().top) < 200,
          undefined,
          { timeout: 5000 },
        )
        .then(
          () => true,
          () => false,
        );
      ok(`${path} bölüm listesi`, there && !(await p.locator('#toc').isVisible()));
    }
    await p.locator('.lang').click();
    await p.waitForURL((u) => u.pathname === (l === 'tr' ? '/guide/' : '/rehber/'));
    ok(`${path} dil bağlantısı bölümü korur`, new URL(p.url()).hash.length > 1, p.url());
    ok(`${path} konsol temiz`, !errs.length, errs);
  }),
);
for (const [w, h, touch, l] of [
  [1366, 768, false, 'tr'],
  [390, 844, true, 'en'],
  [844, 390, true, 'tr'],
  [360, 640, true, 'tr'],
] as const) {
  const { p } = await open('/', w, h, l === 'tr' ? 'tr-TR' : 'en-US', touch);
  await p.locator('.m-guide').waitFor();
  const m = await p.evaluate(() => {
    const r = (q: string) => {
      const e = document.querySelector(q)!.getBoundingClientRect();
      return [e.left, e.top, e.right, e.bottom];
    };
    const B = ['.m-top', '.m-main', '.m-foot'].map(r);
    const hit = (a: number[], c: number[]) => a[0]! < c[2]! && c[0]! < a[2]! && a[1]! < c[3]! - 1 && c[1]! < a[3]! - 1;
    return {
      guide: document.querySelector('.m-guide')!.getAttribute('href'),
      src: document.querySelector('.m-foot a')!.getAttribute('href'),
      over: hit(B[0]!, B[1]!) || hit(B[1]!, B[2]!),
      out: B.some((x) => x[0]! < 0 || x[2]! > innerWidth + 1 || x[1]! < 0 || x[3]! > innerHeight + 1),
      B,
    };
  });
  ok(
    `açılış ${w}×${h}: rehber ve kaynak kodu bağlantısı`,
    m.guide === (l === 'tr' ? '/rehber/' : '/guide/') && m.src!.startsWith('https://github.com/') && !m.over && !m.out,
    m,
  );
  if (process.env.SHOT) await p.screenshot({ path: `.shots/acilis-${w}.png` });
}
await b.close();
web.close();
console.log(bad ? `${bad} hata` : 'tamam');
process.exit(bad ? 1 : 0);

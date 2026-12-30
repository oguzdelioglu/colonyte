// .shots içindeki görüntüleri tek sayfada birleştirir: node scripts/sheet.ts çıktı sütun a b c ...
import { readFileSync } from 'node:fs';
import { launch } from './browser.ts';

const [, , out, cols, ...names] = process.argv;
const b = await launch();
const p = await b.newPage({ viewport: { width: 1920, height: 400 } });
await p.setContent(
  `<body style="margin:0;display:grid;grid-template-columns:repeat(${cols},1fr);gap:3px;background:#000">${names.map((n) => `<figure style="margin:0;position:relative"><img style="width:100%;display:block" src="data:image/png;base64,${readFileSync(`.shots/${n}.png`).toString('base64')}"><figcaption style="position:absolute;left:6px;top:4px;color:#fff;font:600 15px system-ui;text-shadow:0 1px 3px #000">${n}</figcaption></figure>`).join('')}</body>`,
);
await p.waitForFunction(() => [...document.images].every((i) => i.complete));
await p.screenshot({ path: `.shots/${out}.png`, fullPage: true });
await b.close();

// Puts screenshots from .shots together on one sheet.
// node scripts/sheet.ts <name of the sheet> <columns> <screenshot> …
import { readFileSync } from 'node:fs';
import { launch } from './browser.ts';

const [, , sheetName, columns, ...names] = process.argv;

const STYLE = `
  body { margin: 0; display: grid; grid-template-columns: repeat(${columns}, 1fr); gap: 3px; background: #000 }
  figure { margin: 0; position: relative }
  img { width: 100%; display: block }
  figcaption {
    position: absolute; left: 6px; top: 4px;
    color: #fff; font: 600 15px system-ui; text-shadow: 0 1px 3px #000;
  }`;

function figure(name: string): string {
  const image = readFileSync(`.shots/${name}.png`).toString('base64');
  return `<figure><img src="data:image/png;base64,${image}"><figcaption>${name}</figcaption></figure>`;
}

const browser = await launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 400 } });
await page.setContent(`<style>${STYLE}</style><body>${names.map(figure).join('')}</body>`);
await page.waitForFunction(() => [...document.images].every((image) => image.complete));
await page.screenshot({ path: `.shots/${sheetName}.png`, fullPage: true });
await browser.close();

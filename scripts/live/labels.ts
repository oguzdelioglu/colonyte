// Draws the captions and name plates of the live videos as transparent pictures.
import { readFileSync } from 'node:fs';
import type { Page } from 'playwright-core';

const fontFace = (file: string, range: string) => {
  const data = readFileSync(`client/public/fonts/${file}.woff2`).toString('base64');
  return `@font-face { font-family: Rubik; font-weight: 300 900; unicode-range: ${range};
    src: url(data:font/woff2;base64,${data}) format('woff2'); }`;
};
const STYLE = `
  ${fontFace('rubik-latin', 'U+0000-00FF, U+0131, U+0152-0153, U+2000-206F')}
  ${fontFace('rubik-latin-ext', 'U+0100-0130, U+0132-0151, U+0154-02BA')}
  body { margin: 40px; font-family: Rubik; color: #fff4d9; white-space: pre; }
  div { display: inline-block; }
  b { color: #f5b335; font-weight: inherit; }
  .caption { padding: .36em 1em .4em; font-weight: 800; letter-spacing: -.012em; line-height: 1.1;
    background: rgba(20, 22, 11, .88); clip-path: polygon(.55em 0, calc(100% - .55em) 0, 100% 50%, calc(100% - .55em) 100%,
    .55em 100%, 0 50%); }
  .plate { padding: .3em .8em .34em; font-weight: 700; border-radius: .5em; background: rgba(20, 22, 11, .8); }
  .badge { padding: .2em; font-weight: 600; opacity: .92; text-shadow: 0 0 .5em #000, 0 0 .25em #000; }`;

export interface Label {
  text: string;
  look: 'caption' | 'plate' | 'badge';
  /** Height of the letters in pixels. */
  size: number;
}
export interface Picture {
  file: string;
  width: number;
  height: number;
}

export async function drawLabel(page: Page, { text, look, size }: Label, file: string): Promise<Picture> {
  const html = text.replace(/\*(.+?)\*/g, '<b>$1</b>');
  await page.setContent(`<style>${STYLE}</style><div class="${look}" style="font-size:${size}px">${html}</div>`);
  await page.evaluate(() => document.fonts.ready);
  const element = page.locator('div');
  const { width, height } = (await element.boundingBox())!;
  await element.screenshot({ path: file, omitBackground: true });
  return { file, width: Math.ceil(width), height: Math.ceil(height) };
}

// Makes the app icons and the picture for shared links with the renderer of the game.
// node scripts/make-icons.ts   → client/public/icons, client/public/og.jpg
import { mkdirSync, writeFileSync } from 'node:fs';
import { launch } from './browser.ts';
import { stage } from './stage.ts';
import { exitAfter } from './timeout.ts';

/** Size of the picture for shared links, as the social networks expect it. */
const SHARE_SIZE = { width: 1200, height: 630 };
/** Texts of that picture. */
const SHARE_TITLE = 'Live the life of a bee';
const SHARE_SUBTITLE = 'In your browser, with your friends. No sign-up.';

interface Drawing {
  title: string;
  subtitle: string;
}

/** Runs in the page: draws all pictures and returns them as data URLs, by name. */
async function drawPictures({ title, subtitle }: Drawing): Promise<Record<string, string>> {
  const { back } = window as any;
  const loadModule = (path: string) => import(path);
  const { drawLogo } = await loadModule('/src/ui/dom.ts');
  await document.fonts.load('700 40px Rubik');
  await document.fonts.load('400 40px Rubik');

  const createCanvas = (width: number, height: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return { canvas, context: canvas.getContext('2d')! };
  };

  /** A bee on the right, logo and text on the left. */
  const drawShare = () => {
    const { canvas, context } = createCanvas(1200, 630);
    context.drawImage(back.photo(0, 1200, 630), 200, 0, 1200, 630);
    const shade = context.createLinearGradient(0, 0, 900, 0);
    shade.addColorStop(0, '#171007');
    shade.addColorStop(0.32, 'rgba(23,16,7,.97)');
    shade.addColorStop(1, 'rgba(23,16,7,0)');
    context.fillStyle = shade;
    context.fillRect(0, 0, 1200, 630);
    drawLogo(context, 76, 226, 1.28);
    context.fillStyle = '#fff4d9';
    context.font = '700 44px Rubik';
    context.fillText(title, 72, 372);
    context.fillStyle = 'rgba(255,244,217,.78)';
    context.font = '400 27px Rubik';
    context.fillText(subtitle, 74, 420);
    return canvas.toDataURL('image/jpeg', 0.88);
  };

  const share = drawShare();
  const bee = back.photo(0, 900, 900);

  const traceHexagon = (context: CanvasRenderingContext2D, x: number, y: number, radius: number) => {
    context.beginPath();
    for (let corner = 0; corner < 6; corner++) {
      const angle = (corner / 6) * Math.PI * 2 - Math.PI / 2;
      const cornerX = x + Math.cos(angle) * radius;
      const cornerY = y + Math.sin(angle) * radius;
      if (corner) context.lineTo(cornerX, cornerY);
      else context.moveTo(cornerX, cornerY);
    }
    context.closePath();
  };

  /** The bee in a cell of the comb. `cellShare` is the radius of the cell as a fraction of the size. */
  const drawIcon = (size: number, cellShare: number) => {
    const { canvas, context } = createCanvas(size, size);
    const middle = size / 2;
    const radius = size * cellShare;
    context.fillStyle = '#171007';
    context.fillRect(0, 0, size, size);
    context.save();
    context.lineJoin = 'round';
    traceHexagon(context, middle, middle, radius);
    context.clip();
    const beeSize = size * cellShare * 3.05;
    context.drawImage(bee, middle - beeSize * 0.47, middle - beeSize * 0.5, beeSize, beeSize);
    context.restore();
    traceHexagon(context, middle, middle, radius);
    context.lineWidth = size * 0.052;
    context.lineJoin = 'round';
    context.strokeStyle = '#f5b335';
    context.stroke();
    return canvas.toDataURL('image/png');
  };

  return {
    180: drawIcon(180, 0.43),
    192: drawIcon(192, 0.43),
    512: drawIcon(512, 0.43),
    og: share,
    // Phones cut this one into their own shape, so the cell is smaller.
    maskable: drawIcon(512, 0.35),
  };
}

exitAfter(50_000);
const [game, browser] = await Promise.all([stage(), launch()]);
const page = await browser.newPage({ viewport: SHARE_SIZE });
await page.goto(`${game.url}/?manual&q=high`);
await page.waitForFunction('window.ready===true', undefined, { timeout: 30000 });
const pictures = await page.evaluate(drawPictures, { title: SHARE_TITLE, subtitle: SHARE_SUBTITLE });
mkdirSync('client/public/icons', { recursive: true });
for (const [name, dataUrl] of Object.entries(pictures)) {
  const data = Buffer.from(dataUrl.split(',')[1]!, 'base64');
  const file = name === 'og' ? 'client/public/og.jpg' : `client/public/icons/${name}.png`;
  writeFileSync(file, data);
  console.log(file, `${(data.length / 1024).toFixed(0)} KB`);
}
await browser.close();
await game.close();
process.exit();

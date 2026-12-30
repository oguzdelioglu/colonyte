// Guards the look of the bee: draws it with the game's engine and measures the pixel difference
// against stored frames. The frames in ./reference show the design the bee was modelled on,
// averaged 2x2 down to 960x540.
import { mkdirSync, readFileSync } from 'node:fs';
import { createServer } from 'vite';
import { collectErrors, launch } from '../../scripts/browser.ts';

const TIMES = [0, 0.6, 1.2, 1.8];
const SAMPLES = 8;
const SHUTTER_S = 0.016;
const MIN_PSNR_DB = 45;
const WIDTH = 1920;
const HEIGHT = 1080;
const PORT = 5199;

interface Difference {
  psnr: number;
  max: number;
  /** channels that differ by more than 8 levels */
  visible: number;
}

/** Runs in the page: draws one frame, averages it 2x2 and compares it with the reference image. */
const compareInPage = async ([time, samples, shutter, reference]: [
  number,
  number,
  number,
  string,
]): Promise<Difference> => {
  const draw = (window as unknown as { goldenDraw(t: number, n: number, s: number): void }).goldenDraw;
  draw(time, samples, shutter);
  const gl = (document.getElementById('c') as HTMLCanvasElement).getContext('webgl2')!;
  const { width, height } = gl.canvas;
  const pixels = new Uint8Array(width * height * 4);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);

  const image = new Image();
  image.src = reference;
  await image.decode();
  const canvas = new OffscreenCanvas(image.width, image.height);
  const context = canvas.getContext('2d')!;
  context.drawImage(image, 0, 0);
  const expected = context.getImageData(0, 0, image.width, image.height).data;

  let squared = 0;
  let max = 0;
  let visible = 0;
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      const lower = ((height - 1 - 2 * y) * width + 2 * x) * 4;
      const upper = lower - width * 4;
      for (let channel = 0; channel < 3; channel++) {
        const sum =
          pixels[lower + channel]! +
          pixels[lower + 4 + channel]! +
          pixels[upper + channel]! +
          pixels[upper + 4 + channel]!;
        const difference = Math.abs(Math.round(sum / 4) - expected[(y * image.width + x) * 4 + channel]!);
        squared += difference * difference;
        max = Math.max(max, difference);
        if (difference > 8) visible++;
      }
    }
  }
  const mean = squared / (image.width * image.height * 3);
  return { psnr: mean ? 10 * Math.log10((255 * 255) / mean) : Infinity, max, visible };
};

const vite = await createServer({
  configFile: 'vite.config.ts',
  server: { port: PORT, strictPort: true, host: '127.0.0.1' },
  logLevel: 'error',
});
await vite.listen();
const browser = await launch();
let passed = true;
try {
  const page = await browser.newPage({ viewport: { width: WIDTH, height: HEIGHT } });
  const errors = collectErrors(page);
  await page.goto(`http://127.0.0.1:${PORT}/studio.html?golden`);
  await page.waitForFunction('window.ready===true', undefined, { timeout: 60_000 }).catch(() => {
    throw new Error(`the studio did not open:\n${errors.join('\n')}`);
  });
  for (const time of TIMES) {
    const file = readFileSync(new URL(`./reference/bee-${time.toFixed(1)}.png`, import.meta.url));
    const reference = `data:image/png;base64,${file.toString('base64')}`;
    const { psnr, max, visible } = await page.evaluate(compareInPage, [time, SAMPLES, SHUTTER_S, reference] as [
      number,
      number,
      number,
      string,
    ]);
    if (psnr < MIN_PSNR_DB) passed = false;
    console.log(
      `t=${time.toFixed(1)}  PSNR ${psnr.toFixed(2)} dB  largest difference ${max}  visibly different channels ${visible}`,
    );
  }
  mkdirSync('.shots', { recursive: true });
  await page.screenshot({ path: '.shots/golden.png' });
  if (errors.length) {
    console.log(`console:\n${errors.join('\n')}`);
    passed = false;
  }
} finally {
  await browser.close();
  await vite.close();
}
console.log(passed ? `PASSED (threshold ${MIN_PSNR_DB} dB)` : 'FAILED');
process.exit(passed ? 0 : 1);

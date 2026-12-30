// The mode for tests/golden: draws the bee exactly as the original scene, for a comparison with stored pictures.
import { buildBump, buildModel, buildWing } from '../bee/assets.ts';
import { Portrait } from '../bee/portrait.ts';
import { BeeRenderer } from '../bee/renderer.ts';
import { caps, initGL } from '../engine/gl.ts';
import { canvas, element } from './page.ts';

const WIDTH = 1920;
const HEIGHT = 1080;
const WING_WIDTH = 2048;
const WING_HEIGHT = 1024;
const POLLEN_MATERIAL = 8;

export async function startGolden() {
  element('load').remove();
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  initGL(canvas, { preserveDrawingBuffer: true });
  const startedAt = performance.now();
  const [bee, frontWing, hindWing, bump] = await Promise.all([
    buildModel('bee', { q: 1, hair: 1 }),
    buildWing(false, WING_WIDTH, WING_HEIGHT, true),
    buildWing(true, WING_WIDTH, WING_HEIGHT, true),
    buildBump(),
  ]);
  const renderer = new BeeRenderer(4, bump, true);
  renderer.addSpecies([bee], [frontWing, hindWing], [WING_WIDTH, WING_HEIGHT], POLLEN_MATERIAL, [1, 1, 1]);
  const portrait = new Portrait(renderer, WIDTH, HEIGHT);
  Object.assign(window, {
    goldenDraw: (time: number, samples: number, shutter: number) => portrait.draw(time, samples, shutter),
    goldenInfo: {
      buildMs: performance.now() - startedAt,
      hairs: bee.hair?.count,
      tris: bee.mesh.index.length / 3,
      renderer: caps.renderer,
    },
  });
  portrait.draw(0, 8, 0.016);
}

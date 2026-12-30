import { initGL, caps } from './engine/gl.ts';
import { buildModel, buildWing, buildBump } from './bee/assets.ts';
import { BeeRenderer } from './bee/renderer.ts';
import { Portrait } from './bee/portrait.ts';

const canvas = document.getElementById('c') as HTMLCanvasElement;
const q = new URLSearchParams(location.search);
async function golden() {
  canvas.width = 1920; canvas.height = 1080; initGL(canvas, { preserveDrawingBuffer: true });
  const t0 = performance.now();
  const [bee, fore, hind, bump] = await Promise.all([buildModel('bee', { q: 1, hair: 1 }), buildWing(false, 2048, 1024, true), buildWing(true, 2048, 1024, true), buildBump()]);
  const r = new BeeRenderer(4, bump, true); r.addSpecies([bee], [fore, hind], [2048, 1024], 8, [1, 1, 1]);
  const p = new Portrait(r, 1920, 1080);
  Object.assign(window, { goldenDraw: (t: number, N: number, s: number) => p.draw(t, N, s), goldenInfo: { buildMs: performance.now() - t0, hairs: bee.hair?.count, tris: bee.mesh.index.length / 3, renderer: caps.renderer } });
  p.draw(0, 8, 0.016);
}
golden().then(() => { (window as any).ready = true; }, (e) => { console.error(e); });

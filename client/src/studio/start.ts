// Opens the studio: loads the bees, builds the page and draws until it is closed.
import { Crew } from '../bee/crew.ts';
import { canvas as drawing, gl, initGL, stats } from '../engine/gl.ts';
import { detectQuality } from '../engine/quality.ts';
import { canvas, element, parameters } from './page.ts';
import { controlCamera, createPanel } from './panel.ts';
import { Scene } from './scene.ts';

const FRAME_SECONDS = 1 / 60;
const MAX_FRAME_SECONDS = 0.05;
/** Milliseconds between two updates of the measured values. */
const STATUS_INTERVAL = 500;

const largestSlip = (scene: Scene) => Math.max(...scene.cells.map((cell) => cell.a.anim.slip));

/** Waits until the graphics card has finished. */
function finishDrawing(pixel: Uint8Array) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
}

/** Average times per frame in milliseconds: in all, and of the script alone. */
function measure(scene: Scene, frames: number) {
  const pixel = new Uint8Array(4);
  finishDrawing(pixel);
  const startedAt = performance.now();
  let scriptTime = 0;
  for (let i = 0; i < frames; i++) {
    const frameStart = performance.now();
    scene.render(FRAME_SECONDS);
    scriptTime += performance.now() - frameStart;
    finishDrawing(pixel);
  }
  return {
    ms: (performance.now() - startedAt) / frames,
    cpu: scriptTime / frames,
    calls: stats.calls,
    tris: stats.tris,
  };
}

/** The access for scripts and the console: `window.studio`. */
const remoteControl = (scene: Scene) => ({
  S: scene.settings,
  rebuild: () => scene.rebuild(),
  render: (dt: number) => scene.render(dt),
  bench: (frames: number) => measure(scene, frames),
  step: (frames: number, dt = FRAME_SECONDS) => {
    for (let i = 0; i < frames; i++) scene.render(dt);
  },
  reset: () => scene.restart(),
  /** Largest slip of the feet since the last call. */
  slip: () => {
    const slip = largestSlip(scene);
    for (const cell of scene.cells) cell.a.anim.slip = 0;
    return slip;
  },
  cells: () => scene.cells,
});

/** Draws in every frame of the browser and shows the measured values. */
function runLoop(scene: Scene, qualityName: string) {
  const status = element('s');
  let last = performance.now();
  let countingSince = last;
  let frames = 0;
  let scriptTime = 0;
  const loop = (now: number) => {
    if (scene.settings.auto) {
      const startedAt = performance.now();
      scene.render(Math.min(MAX_FRAME_SECONDS, (now - last) / 1000));
      scriptTime += performance.now() - startedAt;
    }
    last = now;
    frames++;
    if (now - countingSince > STATUS_INTERVAL) {
      const framesPerSecond = (frames * 1000) / (now - countingSince);
      status.textContent = [
        `${framesPerSecond.toFixed(0)} FPS   CPU ${(scriptTime / frames).toFixed(1)} ms`,
        `${drawing.width}×${drawing.height}  quality: ${qualityName}`,
        `${(stats.tris / 1e6).toFixed(2)} M triangles  ${stats.calls} calls`,
        `slip of the feet ${largestSlip(scene).toFixed(4)}`,
      ].join('\n');
      frames = 0;
      scriptTime = 0;
      countingSince = now;
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

export async function startStudio() {
  initGL(canvas);
  const quality = detectQuality(parameters.get('q'));
  const loading = element('load');
  const crew = await Crew.load(quality, (done, total) => {
    loading.textContent = `Preparing the bee… ${Math.round((done / total) * 100)}%`;
  });
  const scene = new Scene(quality, crew);
  const markChosen = createPanel(scene);
  controlCamera(scene.settings);
  scene.rebuild();
  markChosen();
  loading.remove();
  if (!parameters.has('bare')) {
    element('p').hidden = false;
    element('s').hidden = false;
  }
  Object.assign(window, { studio: remoteControl(scene) });
  runLoop(scene, quality.name);
}

// Measures how long the frames of the game take.

import { gl, stats } from '../engine/gl.ts';
import type { GameClient } from './game.ts';

/** Draws `frameCount` frames. Reading a pixel after each one waits until the GPU has finished. */
export function measureFrames(game: GameClient, frameCount: number) {
  const pixel = new Uint8Array(4);
  const waitForGpu = () => {
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
  };
  waitForGpu();
  const startedAt = performance.now();
  let cpuMs = 0;
  for (let i = 0; i < frameCount; i++) {
    const frameStartedAt = performance.now();
    game.frame(1 / 60);
    cpuMs += performance.now() - frameStartedAt;
    waitForGpu();
  }
  return {
    ms: +((performance.now() - startedAt) / frameCount).toFixed(2),
    cpu: +(cpuMs / frameCount).toFixed(2),
    calls: stats.calls,
    mtris: +(stats.tris / 1e6).toFixed(2),
    size: `${game.canvas.width}×${game.canvas.height}`,
  };
}

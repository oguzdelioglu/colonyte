// Optional display of frame rate, frame time, network latency and resolution.

import type { GameClient } from '../game/game.ts';
import { t } from '../i18n/index.ts';
import { setText } from '../ui/dom.ts';
import { settings } from '../ui/store.ts';

const REFRESH_INTERVAL_MS = 500;

export class FrameMeter {
  private readonly element: HTMLElement;
  private readonly game: GameClient;
  private frameCount = 0;
  private totalMs = 0;

  constructor(element: HTMLElement, game: GameClient) {
    this.element = element;
    this.game = game;
  }

  add(frameMs: number) {
    if (!settings.meter || !frameMs) return;
    this.frameCount++;
    this.totalMs += frameMs;
    if (this.totalMs < REFRESH_INTERVAL_MS) return;
    const averageMs = this.totalMs / this.frameCount;
    const { canvas, net } = this.game;
    const parts = [
      `${Math.round(1000 / averageMs)} fps`,
      `${averageMs.toFixed(1)} ms`,
      `${Math.round(net.rtt)} ms ${t('settings.latency')}`,
      `${canvas.width}×${canvas.height}`,
    ];
    setText(this.element, parts.join(' · '));
    this.frameCount = 0;
    this.totalMs = 0;
  }
}

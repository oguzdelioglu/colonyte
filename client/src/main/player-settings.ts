// Hands the settings of the player to camera, picture and engine.

import { type Quality, tune } from '../engine/quality.ts';
import type { ChaseCam } from '../game/camera.ts';
import type { GameClient } from '../game/game.ts';
import { setVisible } from '../ui/dom.ts';
import { change, DIST, settings } from '../ui/store.ts';
import { palette } from '../world/effects.ts';
import { meterElement } from './page.ts';

/** Frame time at 60 fps in ms. */
const DEFAULT_FRAME_MS = 16.7;
/** The camera key goes through these distances. */
const DISTANCE_STEPS = [0.7, 1, 1.35, 1.8];

/** baseQuality: level that fits the device. quality: the one in use, which is changed in place. */
export function applySettings(game: GameClient, baseQuality: Quality, quality: Quality) {
  const isShaking = settings.shake && !settings.calm;
  game.shakeOn = isShaking;
  applyCameraSettings(game.cam, isShaking);
  game.res = settings.res;
  game.fx.bloom = settings.bloom;
  game.fx.light = settings.light;
  palette(settings.cb);
  if (!settings.auto) game.resolutionGovernor.scale = 1;
  game.resolutionGovernor.target = settings.fps ? Math.max(DEFAULT_FRAME_MS, 1000 / settings.fps) : DEFAULT_FRAME_MS;
  setVisible(meterElement, settings.meter);
  applyQuality(game, tune(baseQuality, settings), quality);
}

function applyCameraSettings(camera: ChaseCam, isShaking: boolean) {
  camera.force = settings.shakeK;
  camera.reach = settings.dist;
  camera.wide = settings.fov;
  camera.high = settings.height;
  camera.aside = settings.side;
  camera.soft = settings.soft;
  camera.rush = settings.calm ? 0 : settings.rush;
  camera.bank = isShaking ? settings.bank : 0;
}

function applyQuality(game: GameClient, wanted: Quality, current: Quality) {
  const isSame = wanted.dof === current.dof && wanted.cascades === current.cascades && wanted.shadow === current.shadow;
  if (isSame) return;
  current.dof = wanted.dof;
  current.cascades = wanted.cascades;
  current.shadow = wanted.shadow;
  game.pipeline.setQuality(current);
}

/** factor 0: goes to the next step, after the last one back to the first. */
export function zoomCamera(factor: number) {
  const nextStep = () => DISTANCE_STEPS.find((distance) => distance > settings.dist + 0.05) ?? DISTANCE_STEPS[0]!;
  change({ dist: factor ? Math.min(DIST[1], Math.max(DIST[0], settings.dist * factor)) : nextStep() });
}

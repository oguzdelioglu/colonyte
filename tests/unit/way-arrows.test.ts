// The arrows to the goal appear at a new stage of the way and then only now and then.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { WayArrows, WayArrowsMode } from '../../client/src/game/way-arrows.ts';

const FRAME = 1 / 60;

/** Share of the time in which the arrows are visible. */
function visibleShare(
  arrows: WayArrows,
  seconds: number,
  stage: (time: number) => string,
  mode: number,
  asked = false,
) {
  let visible = 0;
  for (let time = 0; time < seconds; time += FRAME) {
    arrows.update(FRAME, stage(time), mode, asked);
    if (arrows.strength > 0.3) visible += FRAME;
  }
  return visible / seconds;
}

test('the arrows show at the start of a task and then only from time to time', () => {
  const arrows = new WayArrows();
  assert.ok(visibleShare(arrows, 3, () => 'nectar', WayArrowsMode.sometimes) > 0.8);
  const share = visibleShare(arrows, 120, () => 'nectar', WayArrowsMode.sometimes);
  assert.ok(share > 0.08 && share < 0.2, `visible ${(share * 100).toFixed(0)} % of the time`);
});

test('stages that change all the time do not bring the arrows back all the time', () => {
  const share = visibleShare(new WayArrows(), 120, (time) => `${Math.floor(time)}`, WayArrowsMode.sometimes);
  assert.ok(share < 0.4, `visible ${(share * 100).toFixed(0)} % of the time`);
});

test('the setting and bee vision decide about the arrows', () => {
  const stage = () => 'nectar';
  assert.equal(visibleShare(new WayArrows(), 60, stage, WayArrowsMode.off, true), 0);
  assert.ok(visibleShare(new WayArrows(), 60, stage, WayArrowsMode.always) > 0.98);
  assert.ok(visibleShare(new WayArrows(), 60, stage, WayArrowsMode.sometimes, true) > 0.98);
  assert.equal(
    visibleShare(new WayArrows(), 60, () => '', WayArrowsMode.always),
    0,
  );
});

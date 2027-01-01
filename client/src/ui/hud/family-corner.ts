// The corners of the families on the comb: says what hangs there, and who sleeps in the one of the own family. The comb
// draws the seals, see world/comb/seals.ts, and `game/sleepers.ts` the members who are not here.
import { BED_RADIUS, cornerCell } from '../../../../shared/family.ts';
import { toLinear } from '../../bee/looks.ts';
import { clamp } from '../../engine/math.ts';
import type { CornerMark } from '../../world/comb/seals.ts';
import { createElement, setText } from '../dom.ts';
import { drawEmblems } from '../family/emblem-picture.ts';
import { sealColor } from '../family/looks.ts';
import { icon } from '../icons.ts';
import { type Box, hidesName } from '../place.ts';
import { settings } from '../store.ts';
import type { HudContext } from './context.ts';

/** The name of the family is read up to this distance (cm), and begins to fade here. */
const NAME_RANGE = 60;
const NAME_FADES = 40;
/** The names of the sleepers only from near: from far away they would lie over each other. */
const SLEEPER_RANGE = 20;
const SLEEPER_FADES = 13;
/** How far a name is above what it belongs to (cm). */
const ABOVE_SLEEPER = 0.75;
const ABOVE_BEDS = BED_RADIUS + 1.5;

interface Label {
  text: string;
  x: number;
  y: number;
  z: number;
  /** 0..1 */
  strength: number;
}

const strengthAt = (distance: number, fades: number, range: number) => clamp((range - distance) / (range - fades));

export class FamilyCorner {
  readonly root = createElement('div');
  private readonly context: HudContext;
  private readonly tags: HTMLElement[] = [];
  /** What the comb was told last. */
  private shown: readonly unknown[] = [];

  constructor(context: HudContext) {
    this.context = context;
    context.game.scene.comb.corners.setEmblems(drawEmblems());
  }

  /** covered: where the interface is. Names do not lie over it. */
  update(hide: boolean, covered: Box[]) {
    this.hangSeals();
    const labels = hide || !settings.names ? [] : this.labels();
    labels.forEach((label, index) => {
      this.showLabel(this.tagOf(index), label, covered);
    });
    for (const tag of this.tags.splice(labels.length)) tag.remove();
  }

  /** One seal for each corner. When there are more families than corners, the own one comes first. */
  private hangSeals() {
    const { family, scene } = this.context.game;
    const { here, now } = family;
    if (this.shown[0] === here && this.shown[1] === now) return;
    this.shown = [here, now];
    const marks = new Map<number, CornerMark>();
    for (const [corner, emblem, color, level] of here)
      if (!marks.has(corner)) marks.set(corner, { corner, emblem, level, color: toLinear(sealColor(color)) });
    if (now) {
      const { corner, emblem, color, level } = now;
      marks.set(corner, { corner, emblem, level, color: toLinear(sealColor(color)) });
    }
    scene.comb.corners.marks = [...marks.values()];
  }

  /** The name of the own family and those of its sleepers, if the camera is in front of their comb. */
  private labels(): Label[] {
    const { family, scene, sleepers, world, cam } = this.context.game;
    if (!family.now || scene.inside < 0.3) return [];
    const [x, y, z, facing] = world.cell(cornerCell(family.now.corner)) as [number, number, number, number];
    const { pos } = cam.cam;
    if ((pos.x - x) * facing <= 0) return [];
    const distanceTo = (point: { x: number; y: number; z: number }) =>
      Math.hypot(point.x - pos.x, point.y - pos.y, point.z - pos.z);
    const top = { x, y: y + ABOVE_BEDS, z };
    return [
      { ...top, text: family.now.name, strength: strengthAt(distanceTo({ x, y, z }), NAME_FADES, NAME_RANGE) },
      ...sleepers.list.map((sleeper) => ({
        x: sleeper.x,
        y: sleeper.y + ABOVE_SLEEPER,
        z: sleeper.z,
        text: sleeper.name,
        strength: strengthAt(distanceTo(sleeper), SLEEPER_FADES, SLEEPER_RANGE),
      })),
    ];
  }

  private showLabel(tag: HTMLElement, { text, x, y, z, strength }: Label, covered: Box[]) {
    const { game } = this.context;
    const { w: width, h: height } = game.view;
    const point = strength > 0 ? game.project(x, y, z) : null;
    const isSeen =
      point &&
      point[0] > 0 &&
      point[0] < width &&
      point[1] > 0 &&
      point[1] < height &&
      !hidesName(covered, point[0], point[1]);
    setText(tag.querySelector<HTMLElement>('.nn')!, text);
    tag.style.opacity = isSeen ? strength.toFixed(2) : '0';
    if (point) tag.style.transform = `translate(${point[0].toFixed(1)}px,${point[1].toFixed(1)}px)`;
  }

  /** The first one is that of the family, all others sleep. */
  private tagOf(index: number): HTMLElement {
    const existing = this.tags[index];
    if (existing) return existing;
    const label = createElement('span', 'sh', {}, createElement('span', 'nn'));
    if (index) label.append(icon('moon', 'ic zz'));
    const tag = createElement('div', index ? 'nm kin-bed' : 'nm kin-home', {}, label);
    this.tags.push(tag);
    this.root.append(tag);
    return tag;
  }
}

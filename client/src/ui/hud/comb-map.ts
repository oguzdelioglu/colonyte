// The map of the hive: the hollow with its three combs, seen from above, and the entrance at the lower edge. It takes the
// place of the small map while the player is in the hive.
import { Mode } from '../../../../shared/actions.ts';
import { Kind } from '../../../../shared/constants.ts';
import type { Body } from '../../../../shared/move.ts';
import { MateState } from '../../../../shared/party.ts';
import { COMB, COMB_BOTTOM, HIVE } from '../../../../shared/world.ts';
import { combX, faceAt } from '../../game/comb-way.ts';
import { latestSample, type Vec3 } from '../../game/guide-finder.ts';
import { FOE_LOOKS } from '../foes.ts';
import type { HudContext } from './context.ts';
import { drawPin, drawPlayer } from './map-picture.ts';
import { markColor } from './symbols.ts';

/** Size of the hollow on the map, as shares of the picture. The hexagon around it cuts its corners. */
const WIDTH = 0.82;
const DEPTH = 0.74;
/** Share of the width that a comb takes. It is drawn thicker than it is, so that its two sides can be told apart. */
const COMB_SHARE = 0.115;
/** The wood around the hollow: size of the hexagon inside it. */
const INNER_HEXAGON = 0.9;
/** The target is above or below the player when the heights differ by more than this (cm). */
const SAME_HEIGHT = 5;
const PULSE_SPEED = 3.4;
/** Pictures wider than this have room for larger symbols (px). */
const LARGE = 120;

const WOOD = '#2a1a0c';
const HOLLOW = ['#77542a', '#4a3215'] as const;
const WAX = '#a8742a';
const WAX_LINE = 'rgb(42 26 12 / .75)';
const DAYLIGHT = '#dcefff';
const GOAL = '#ffcf5a';
const DANGER = '#ff5a3c';
const QUEEN = '#f5b335';
const INK = 'rgb(28 19 6 / .9)';

type Spot = [x: number, y: number];

/** The measures of one picture. */
class Plan {
  readonly size: number;
  readonly isLarge: boolean;
  /** Radius of a dot. */
  readonly dot: number;
  /** Half the thickness of a comb, and half the length of it. */
  readonly halfWax: number;
  readonly halfLength: number;
  private readonly laneScale: number;
  private readonly depthScale: number;
  private readonly hiveY: number;

  constructor(size: number, hiveY: number) {
    this.size = size;
    this.hiveY = hiveY;
    this.isLarge = size > LARGE;
    this.dot = this.isLarge ? 4.6 : Math.max(2.6, size * 0.036);
    this.halfWax = (size * WIDTH * COMB_SHARE) / 2;
    const freeWidth = 2 * HIVE.hx - 2 * COMB.halfT * COMB.count;
    this.laneScale = (size * WIDTH * (1 - COMB_SHARE * COMB.count)) / freeWidth;
    this.depthScale = (size * DEPTH) / (2 * HIVE.hz);
    this.halfLength = COMB.halfZ * this.depthScale;
  }

  /** Middle of a comb. */
  combX(comb: number): number {
    return this.size / 2 + (comb - 1) * (this.laneScale * (COMB.gap - 2 * COMB.halfT) + 2 * this.halfWax);
  }

  y(z: number): number {
    return this.size / 2 + (z - HIVE.z) * this.depthScale;
  }

  private x(x: number): number {
    // from the middle comb outwards: wax and room have different scales
    const aside = Math.abs(x - HIVE.x);
    let drawn = 0;
    let left = aside;
    const take = (length: number, scale: number) => {
      const part = Math.min(left, length);
      drawn += part * scale;
      left -= part;
    };
    const waxScale = this.halfWax / COMB.halfT;
    take(COMB.halfT, waxScale);
    take(COMB.gap - 2 * COMB.halfT, this.laneScale);
    take(2 * COMB.halfT, waxScale);
    take(Infinity, this.laneScale);
    return this.size / 2 + Math.sign(x - HIVE.x) * drawn;
  }

  /** Place on the picture. Beside a comb a symbol with this radius does not cover the wax. */
  spot([x, y, z]: Vec3, radius: number): Spot {
    const isBeside = Math.abs(z - HIVE.z) < COMB.halfZ && y > this.hiveY + COMB_BOTTOM;
    let px = this.x(x);
    for (let comb = 0; isBeside && comb < COMB.count; comb++) {
      const middle = this.combX(comb);
      const side = x < combX(comb) ? -1 : 1;
      const nearest = this.halfWax + radius;
      if (Math.abs(px - middle) < nearest) px = middle + side * nearest;
    }
    return [px, this.y(z)];
  }
}

export function drawCombMap(painter: CanvasRenderingContext2D, size: number, { game, time }: HudContext) {
  const { guide, world, party, threats, input, net } = game;
  const body = game.predictor.view;
  const plan = new Plan(size, world.hiveY);
  drawHollow(painter, plan);
  const goal = guide.marks.get('goal');
  const target: Vec3 | null = goal ? [goal.x, goal.y, goal.z] : null;
  const face = target && faceAt(target, world.hiveY);
  for (let comb = 0; comb < COMB.count; comb++) drawComb(painter, plan, comb, face?.comb === comb ? face.facing : 0);
  if (target) drawWay(painter, plan, body, guide.way?.corners ?? [], target);

  for (const remote of net.remotes.values()) {
    const place = remote.net.kind === Kind.queen && latestSample(remote);
    if (!place || place.mode === Mode.dead || !(world.inHive(place.x, place.y, place.z) > 0.5)) continue;
    const pinSize = plan.isLarge ? 10 : plan.dot * 2.5;
    drawPin(painter, ...plan.spot([place.x, place.y, place.z], pinSize * 0.78), 'queen', QUEEN, pinSize);
  }
  for (const mate of party.mates) {
    const isHere = mate.id > 0 && mate.isPlaced && world.inHive(mate.x, mate.y, mate.z) > 0.5;
    if (!isHere || mate.state === MateState.dead) continue;
    drawDot(painter, plan.spot([mate.x, mate.y, mate.z], plan.dot), plan.dot, mate.color);
  }
  for (const mark of guide.marks.values()) {
    const isWorthIt = mark.kind === 'food' || mark.kind === 'sos' || mark.kind === 'corner';
    if (!isWorthIt || !(world.inHive(mark.x, mark.y, mark.z) > 0.5)) continue;
    drawDot(painter, plan.spot([mark.x, mark.y, mark.z], plan.dot * 0.8), plan.dot * 0.8, markColor(mark));
  }
  for (const { isHunting, kind, x, y, z } of threats.list) {
    if (!isHunting || !(world.inHive(x, y, z) > 0.5)) continue;
    const pinSize = plan.isLarge ? 12 : plan.dot * 2.8;
    drawPin(painter, ...plan.spot([x, y, z], pinSize * 0.78), FOE_LOOKS[kind].icon, DANGER, pinSize);
  }
  if (target) drawTarget(painter, plan, target, target[1] - body.y, time);
  const arrow = plan.isLarge ? 7.5 : Math.max(4.4, plan.dot * 1.55);
  drawPlayer(painter, ...plan.spot([body.x, body.y, body.z], arrow * 0.72), input.yaw, arrow);
}

/** The hollow in the wood, and the tunnel through which the daylight comes in. */
function drawHollow(painter: CanvasRenderingContext2D, plan: Plan) {
  const { size } = plan;
  const middle = size / 2;
  painter.fillStyle = WOOD;
  painter.fillRect(0, 0, size, size);
  const light = painter.createRadialGradient(middle, middle, 0, middle, middle, middle);
  light.addColorStop(0, HOLLOW[0]);
  light.addColorStop(1, HOLLOW[1]);
  painter.fillStyle = light;
  painter.beginPath();
  for (let corner = 0; corner < 6; corner++) {
    const angle = (corner * Math.PI) / 3 + Math.PI / 6;
    const radius = middle * INNER_HEXAGON;
    painter.lineTo(middle + Math.cos(angle) * radius, middle + Math.sin(angle) * radius);
  }
  painter.closePath();
  painter.fill();

  const inside = size * 0.74;
  const halfTunnel = size * 0.07;
  const day = painter.createLinearGradient(0, inside, 0, size);
  day.addColorStop(0, 'rgb(220 239 255 / 0)');
  day.addColorStop(0.6, 'rgb(220 239 255 / .55)');
  day.addColorStop(1, DAYLIGHT);
  painter.fillStyle = day;
  painter.beginPath();
  painter.moveTo(middle - halfTunnel * 2.2, inside);
  painter.lineTo(middle + halfTunnel * 2.2, inside);
  painter.lineTo(middle + halfTunnel, size);
  painter.lineTo(middle - halfTunnel, size);
  painter.closePath();
  painter.fill();
  drawPin(painter, middle, size * 0.9, 'exit', DAYLIGHT, plan.isLarge ? 13 : size * 0.13);
}

/** facing: the side with the target shines, 0: none. */
function drawComb(painter: CanvasRenderingContext2D, plan: Plan, comb: number, facing: number) {
  const { halfWax, halfLength } = plan;
  const x = plan.combX(comb);
  const top = plan.y(HIVE.z) - halfLength;
  const length = halfLength * 2;
  painter.fillStyle = WAX;
  painter.beginPath();
  painter.roundRect(x - halfWax, top, halfWax * 2, length, halfWax * 0.7);
  painter.fill();
  if (facing) {
    painter.save();
    painter.clip();
    painter.fillStyle = GOAL;
    painter.fillRect(facing < 0 ? x - halfWax : x, top, halfWax, length);
    painter.restore();
  }
  painter.strokeStyle = WAX_LINE;
  painter.lineWidth = 1;
  painter.beginPath();
  painter.moveTo(x, top);
  painter.lineTo(x, top + length);
  painter.stroke();
}

function drawWay(painter: CanvasRenderingContext2D, plan: Plan, body: Body, corners: readonly Vec3[], target: Vec3) {
  const points: Vec3[] = [[body.x, body.y, body.z], ...corners, target];
  painter.beginPath();
  for (const point of points) painter.lineTo(...plan.spot(point, plan.dot));
  painter.setLineDash(plan.isLarge ? [4, 4] : [2.5, 2.5]);
  painter.lineJoin = 'round';
  painter.strokeStyle = 'rgb(255 223 140 / .9)';
  painter.lineWidth = plan.isLarge ? 1.7 : 1.2;
  painter.stroke();
  painter.setLineDash([]);
}

function drawDot(painter: CanvasRenderingContext2D, [x, y]: Spot, radius: number, color: string) {
  painter.beginPath();
  painter.arc(x, y, radius, 0, Math.PI * 2);
  painter.fillStyle = color;
  painter.fill();
  painter.strokeStyle = INK;
  painter.lineWidth = 1.2;
  painter.stroke();
}

/** A dot on its side of the comb that pulses, and a triangle when it is higher up or further down. */
function drawTarget(painter: CanvasRenderingContext2D, plan: Plan, target: Vec3, higher: number, time: number) {
  const { dot } = plan;
  const [x, y] = plan.spot(target, dot);
  const pulse = 0.5 + 0.5 * Math.sin(time * PULSE_SPEED);
  painter.beginPath();
  painter.arc(x, y, dot * (1.5 + 0.8 * pulse), 0, Math.PI * 2);
  painter.fillStyle = `rgb(255 207 90 / ${(0.3 - 0.15 * pulse).toFixed(2)})`;
  painter.fill();
  drawDot(painter, [x, y], dot, GOAL);
  if (Math.abs(higher) < SAME_HEIGHT) return;
  const up = higher > 0 ? -1 : 1;
  const tip = y + up * dot * 3;
  const foot = y + up * dot * 1.7;
  painter.beginPath();
  painter.moveTo(x, tip);
  painter.lineTo(x + dot * 0.95, foot);
  painter.lineTo(x - dot * 0.95, foot);
  painter.closePath();
  painter.fillStyle = '#fff4d9';
  painter.fill();
  painter.strokeStyle = INK;
  painter.lineWidth = 1;
  painter.stroke();
}

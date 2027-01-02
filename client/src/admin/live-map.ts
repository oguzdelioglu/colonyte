// The meadow from above with everyone in it. Players have a large dot with their name, bots a small one. Lines connect the
// members of a party with whoever leads it.
import type { AdminDot, AdminPerson } from '../../../shared/admin.ts';
import { Kind } from '../../../shared/constants.ts';
import { World } from '../../../shared/world.ts';
import { createElement, ICON_PATHS, icon } from '../ui/dom.ts';
import { MAP_SIZE, mapPicture, toMap } from '../ui/hud/map-picture.ts';
import { createCard } from './card.ts';
import type { Company } from './company.ts';
import { placeNames } from './map-names.ts';
import { text } from './texts.ts';

const BEE_COLOR = '#ffd76a';
const HORNET_COLOR = '#ff8a66';
const LINE_COLOR = '#fff4d9';
const LEADER_COLOR = '#f5b335';
const OUTLINE = '#171007';
const PLAYER_RADIUS = 6;
const BOT_RADIUS = 2.6;
/** The ground is darker than in the game, so that the dots stand out. */
const GROUND_ALPHA = 0.6;
/** Size of the sign of a leader, and its distance from the name, in pixels. */
const SIGN = 13;
const SIGN_GAP = 4;
/** The symbols are drawn in a square with this side. */
const ICON_SIZE = 24;

type Point = readonly [x: number, y: number];

export class LiveMap {
  readonly root: HTMLElement;
  private readonly canvas = createElement('canvas', 'map', { role: 'img', 'aria-label': text('map.title') });
  private readonly world = new World();
  private readonly crown = new Path2D(ICON_PATHS.queen);

  constructor() {
    const entry = (className: string, sign: HTMLElement, label: string) =>
      createElement('span', className, {}, sign, label);
    const legend = createElement(
      'p',
      'legend',
      {},
      entry('k-bee', createElement('i'), text('map.bee')),
      entry('k-hornet', createElement('i'), text('map.hornet')),
      entry('k-bot', createElement('i'), text('map.bot')),
      entry('k-party', createElement('i'), text('map.party')),
      entry('k-leader', icon('queen'), text('company.leader')),
    );
    this.root = createCard('c-map', text('map.title'), this.canvas, legend);
  }

  update(people: readonly AdminPerson[], dots: readonly AdminDot[], company: Company) {
    const { canvas } = this;
    const side = canvas.clientWidth;
    if (!side) return;
    const density = Math.min(2, devicePixelRatio || 1);
    if (canvas.width !== Math.round(side * density)) {
      canvas.width = Math.round(side * density);
      canvas.height = canvas.width;
    }
    const painter = canvas.getContext('2d')!;
    painter.setTransform(density, 0, 0, density, 0, 0);
    painter.fillStyle = '#0b1207';
    painter.fillRect(0, 0, side, side);
    painter.globalAlpha = GROUND_ALPHA;
    painter.drawImage(mapPicture(this.world), 0, 0, side, side);
    painter.globalAlpha = 1;
    painter.lineJoin = 'round';
    painter.lineCap = 'round';
    const scale = side / MAP_SIZE;
    const pointOf = ({ x, z }: { x: number; z: number }): Point => [toMap(x) * scale, toMap(z) * scale];
    const playing = people.filter(({ state }) => state === 'playing');
    for (const { members } of company.parties) {
      const points = members.flatMap(({ key }) => playing.filter((person) => person.key === key).map(pointOf));
      for (const point of points.slice(1)) drawLine(painter, points[0]!, point);
    }
    painter.globalAlpha = 0.75;
    for (const [kind, x, z] of dots) drawDot(painter, pointOf({ x, z }), BOT_RADIUS, kind);
    painter.globalAlpha = 1;
    for (const person of playing) drawDot(painter, pointOf(person), PLAYER_RADIUS, person.kind);
    this.drawNames(painter, playing, side, pointOf, company);
  }

  private drawNames(
    painter: CanvasRenderingContext2D,
    people: readonly AdminPerson[],
    side: number,
    pointOf: (person: AdminPerson) => Point,
    company: Company,
  ) {
    painter.font = '600 12px Rubik, system-ui, sans-serif';
    painter.textBaseline = 'middle';
    painter.strokeStyle = OUTLINE;
    painter.lineWidth = 3;
    const names = people.map((person) => {
      const [x, y] = pointOf(person);
      const sign = company.isLeader(person) ? SIGN + SIGN_GAP : 0;
      return { x, y, width: painter.measureText(person.name).width + sign, sign, name: person.name };
    });
    for (const [index, { x, y }] of placeNames(names, side).entries()) {
      const { width, sign, name } = names[index]!;
      const left = x - width / 2;
      if (sign) this.drawCrown(painter, left, y - SIGN / 2);
      painter.strokeText(name, left + sign, y);
      painter.fillStyle = LINE_COLOR;
      painter.fillText(name, left + sign, y);
    }
  }

  private drawCrown(painter: CanvasRenderingContext2D, x: number, y: number) {
    painter.save();
    painter.translate(x, y);
    painter.scale(SIGN / ICON_SIZE, SIGN / ICON_SIZE);
    painter.lineWidth *= ICON_SIZE / SIGN;
    painter.stroke(this.crown);
    painter.fillStyle = LEADER_COLOR;
    painter.fill(this.crown);
    painter.restore();
  }
}

function drawDot(painter: CanvasRenderingContext2D, [x, y]: Point, radius: number, kind: number) {
  painter.beginPath();
  painter.arc(x, y, radius, 0, Math.PI * 2);
  painter.fillStyle = kind === Kind.hornet ? HORNET_COLOR : BEE_COLOR;
  painter.strokeStyle = OUTLINE;
  painter.lineWidth = 2;
  painter.stroke();
  painter.fill();
}

function drawLine(painter: CanvasRenderingContext2D, from: Point, to: Point) {
  painter.beginPath();
  painter.moveTo(...from);
  painter.lineTo(...to);
  for (const [color, width] of [
    [OUTLINE, 5],
    [LINE_COLOR, 2],
  ] as const) {
    painter.strokeStyle = color;
    painter.lineWidth = width;
    painter.stroke();
  }
}

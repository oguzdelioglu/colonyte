// The meadow from above with everyone in it. Players have a large dot with their name, bots a small one.
import type { AdminDot, AdminPerson } from '../../../shared/admin.ts';
import { Kind } from '../../../shared/constants.ts';
import { World } from '../../../shared/world.ts';
import { createElement } from '../ui/dom.ts';
import { MAP_SIZE, mapPicture, toMap } from '../ui/hud/map-picture.ts';
import { createCard } from './card.ts';
import { text } from './texts.ts';

const BEE_COLOR = '#ffd76a';
const HORNET_COLOR = '#ff8a66';
const OUTLINE = '#171007';
const PLAYER_RADIUS = 6;
const BOT_RADIUS = 2.6;
/** The ground is darker than in the game, so that the dots stand out. */
const GROUND_ALPHA = 0.6;

export class LiveMap {
  readonly root: HTMLElement;
  private readonly canvas = createElement('canvas', 'map', { role: 'img', 'aria-label': text('map.title') });
  private readonly world = new World();

  constructor() {
    const entry = (className: string, label: string) => createElement('span', className, {}, createElement('i'), label);
    const legend = createElement(
      'p',
      'legend',
      {},
      entry('k-bee', text('map.bee')),
      entry('k-hornet', text('map.hornet')),
      entry('k-bot', text('map.bot')),
    );
    this.root = createCard('c-map', text('map.title'), this.canvas, legend);
  }

  update(people: AdminPerson[], dots: AdminDot[]) {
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
    const scale = side / MAP_SIZE;
    const drawDot = (x: number, z: number, radius: number, isHornet: boolean) => {
      painter.beginPath();
      painter.arc(toMap(x) * scale, toMap(z) * scale, radius, 0, Math.PI * 2);
      painter.fillStyle = isHornet ? HORNET_COLOR : BEE_COLOR;
      painter.strokeStyle = OUTLINE;
      painter.lineWidth = 2;
      painter.stroke();
      painter.fill();
    };
    painter.globalAlpha = 0.75;
    for (const [kind, x, z] of dots) drawDot(x, z, BOT_RADIUS, kind === Kind.hornet);
    painter.globalAlpha = 1;
    painter.font = '600 12px Rubik, system-ui, sans-serif';
    painter.textAlign = 'center';
    painter.lineJoin = 'round';
    for (const { state, x, z, kind, name } of people) {
      if (state !== 'playing') continue;
      drawDot(x, z, PLAYER_RADIUS, kind === Kind.hornet);
      const labelX = Math.max(30, Math.min(side - 30, toMap(x) * scale));
      const labelY = Math.max(14, toMap(z) * scale - PLAYER_RADIUS - 5);
      painter.lineWidth = 3;
      painter.strokeStyle = OUTLINE;
      painter.strokeText(name, labelX, labelY);
      painter.fillStyle = '#fff4d9';
      painter.fillText(name, labelX, labelY);
    }
  }
}

// The map: a small one in the corner that shows the surroundings, and a large one with the whole meadow. Both show the
// player, the goal of the task, the nests, the marks of other bees, and whoever is after the player. In the hive the small
// one shows the combs, see comb-map.ts.
import { WORLD_HALF } from '../../../../shared/constants.ts';
import type { SelfState } from '../../../../shared/protocol.ts';
import { AREAS, GROUNDS } from '../../../../shared/wild.ts';
import { HIVE, NEST } from '../../../../shared/world.ts';
import type { Mark, MarkKind } from '../../game/guide.ts';
import { pixelRatio } from '../../game/seat.ts';
import { distance, t, zoneName } from '../../i18n/index.ts';
import { createElement, type IconName, keycap, letterSize, rich, setMarkup, setText, setVisible } from '../dom.ts';
import { FOE_LOOKS } from '../foes.ts';
import { settings } from '../store.ts';
import { drawCombMap } from './comb-map.ts';
import type { HudContext } from './context.ts';
import { drawPin, drawPlayer, MAP_SCALE, MAP_SIZE, mapPicture, toMap } from './map-picture.ts';
import { DUTY_ICON, isPlaced, markColor, markIcon } from './symbols.ts';

/** Half the width of the ground that the small map shows (cm). */
const SMALL_MAP_REACH = 430;
/** Share of the half width up to which symbols are drawn: outside of it are the corners of the hexagon. */
const EDGE = 0.8;
/** The nests are always drawn, and whoever waits for the player is beside them. What is in the hive is no place on a map. */
const HIDDEN_MARKS = new Set<MarkKind>(['hive', 'nest', 'exit', 'corner', 'guest']);
/** These are worth a symbol at the edge of the small map. */
const KEPT_AT_EDGE = new Set<MarkKind>(['goal', 'sos', 'event', 'mate']);
const RISK_COLORS = { 1: '#cfe38a', 2: '#ffd76a', 3: '#ff9d80' } as const;
const RISK_NAMES = { 1: 'play.riskCalm', 2: 'play.riskRisky', 3: 'play.riskDeadly' } as const;
/** Zones with a name on the large map: all but the open meadow. */
const NAMED_ZONES = 9;
/** Moves the names of crowded zones away from the pins, in cm. */
const NAME_OFFSET: Readonly<Record<number, number>> = { 0: 170, 7: 240, 8: -130 };
const GOAL_COLOR = '#ffcf5a';
const DANGER_COLOR = '#ff5a3c';
const HOME_COLOR = '#f5b335';
const PULSE_SPEED = 3.4;

/** Where the ground is on a canvas. */
interface View {
  painter: CanvasRenderingContext2D;
  /** Side of the canvas in CSS pixels. */
  size: number;
  /** CSS pixels per centimetre. */
  scale: number;
  /** The point of the world in the middle. */
  x: number;
  z: number;
  pinSize: number;
  /** Symbols outside of the picture move to its edge. */
  isSmall: boolean;
}

export class WorldMap {
  /** The small map is a button that opens the large one. */
  small!: HTMLElement;
  large!: HTMLElement;
  isOpen = false;
  /** The tour of the screen shows the small map also in the nest. */
  isOnTour = false;
  private readonly context: HudContext;
  private smallCanvas!: HTMLCanvasElement;
  private largeCanvas!: HTMLCanvasElement;
  private zoneLabel!: HTMLElement;
  private goalLabel!: HTMLElement;

  constructor(context: HudContext) {
    this.context = context;
  }

  build() {
    this.smallCanvas = createElement('canvas');
    this.small = createElement(
      'button',
      'minimap',
      { type: 'button', tabindex: -1, 'aria-label': t('controls.map'), onclick: () => this.toggle() },
      this.smallCanvas,
    );
    const hint = createElement('span', 'mh');
    setMarkup(hint, keycap('map'));
    this.small.append(hint);

    this.largeCanvas = createElement('canvas');
    this.zoneLabel = createElement('b');
    this.goalLabel = createElement('span');
    const closeHint = createElement('span', 'close');
    setMarkup(closeHint, rich(t('actions.closeMap')));
    const legend = createElement(
      'div',
      'legend',
      {},
      ...([1, 2, 3] as const).map((risk) =>
        createElement('span', '', { style: `--k:${RISK_COLORS[risk]}` }, t(RISK_NAMES[risk])),
      ),
      closeHint,
    );
    this.large = createElement(
      'div',
      'bigmap',
      { role: 'img', 'aria-label': t('controls.map'), onclick: () => this.toggle(false) },
      createElement('header', '', {}, this.zoneLabel, this.goalLabel),
      this.largeCanvas,
      legend,
    );
    setVisible(this.large, this.isOpen);
  }

  toggle(open = !this.isOpen) {
    this.isOpen = open;
    setVisible(this.large, open);
    this.context.root.classList.toggle('map-open', open);
  }

  /** The nest of the hornets has no map: it is a single room. */
  update(self: SelfState, isInside: boolean) {
    const isInHive = isInside && this.context.game.world.inHive(self.x, self.y, self.z) > 0;
    const hasMap = !isInside || isInHive || this.isOnTour;
    const showSmall = settings.minimap && hasMap && !this.isOpen;
    setVisible(this.small, showSmall);
    if (showSmall && isInHive) this.drawHive();
    else if (showSmall) this.drawSmall(self);
    if (this.isOpen) this.drawLarge(self);
  }

  private drawHive() {
    const size = this.smallCanvas.clientWidth;
    const painter = prepare(this.smallCanvas, size);
    if (painter) drawCombMap(painter, size, this.context);
  }

  private drawSmall(self: SelfState) {
    const { smallCanvas: canvas } = this;
    const size = canvas.clientWidth;
    const painter = prepare(canvas, size);
    if (!painter) return;
    const scale = size / (2 * SMALL_MAP_REACH);
    const view: View = { painter, size, scale, x: self.x, z: self.z, pinSize: size > 120 ? 15 : 11, isSmall: true };
    painter.fillStyle = '#22300f';
    painter.fillRect(0, 0, size, size);
    this.drawGround(view);
    this.drawSymbols(view, self);
    drawPlayer(painter, size / 2, size / 2, this.context.game.input.yaw, size > 120 ? 8.5 : 6.5);
  }

  private drawLarge(self: SelfState) {
    const { largeCanvas: canvas } = this;
    const { guide, world, input } = this.context.game;
    const size = canvas.clientWidth;
    const painter = prepare(canvas, size);
    if (!painter) return;
    const scale = size / (2 * WORLD_HALF);
    const view: View = { painter, size, scale, x: 0, z: 0, pinSize: size > 460 ? 19 : 14, isSmall: false };
    this.drawGround(view);
    this.drawZoneNames(view);
    this.drawSymbols(view, self);
    drawPlayer(painter, ...placeOn(view, self.x, self.z), input.yaw, size > 460 ? 12 : 9);
    setText(this.zoneLabel, zoneName(world.zone(self.x, self.z)));
    setText(this.goalLabel, guide.step?.target ? `${t('markers.task')}: ${distance(guide.far)}` : '');
  }

  private drawGround({ painter, size, scale, x, z }: View) {
    const sourceSize = (size / scale) * MAP_SCALE;
    const left = toMap(x) - sourceSize / 2;
    const top = toMap(z) - sourceSize / 2;
    // only the part of the picture that exists may be copied
    const x0 = Math.max(0, left);
    const y0 = Math.max(0, top);
    const width = Math.min(MAP_SIZE, left + sourceSize) - x0;
    const height = Math.min(MAP_SIZE, top + sourceSize) - y0;
    if (width <= 0 || height <= 0) return;
    const zoom = size / sourceSize;
    const picture = mapPicture(this.context.game.world);
    painter.drawImage(
      picture,
      x0,
      y0,
      width,
      height,
      (x0 - left) * zoom,
      (y0 - top) * zoom,
      width * zoom,
      height * zoom,
    );
  }

  private drawZoneNames(view: View) {
    const { painter, size } = view;
    painter.font = `600 ${letterSize(size > 460 ? 14 : 10.5)}px Rubik,sans-serif`;
    painter.textAlign = 'center';
    painter.textBaseline = 'middle';
    painter.lineJoin = 'round';
    painter.lineWidth = 3.5;
    painter.strokeStyle = 'rgb(20 14 4 / .8)';
    for (let zone = 0; zone < NAMED_ZONES; zone++) {
      const area = AREAS[zone]!;
      const [x, y] = placeOn(view, area.x, area.z + (NAME_OFFSET[zone] ?? 0));
      const name = zoneName(zone);
      painter.strokeText(name, x, y);
      painter.fillStyle = RISK_COLORS[GROUNDS[zone]!.risk];
      painter.fillText(name, x, y);
    }
  }

  /** The storm front: everything outside of the circle around the hive is dark. */
  private drawStorm(view: View) {
    const { painter, size, scale } = view;
    const { storm } = this.context.game;
    if (!storm.isOn) return;
    const [x, y] = placeOn(view, HIVE.x, HIVE.z);
    painter.beginPath();
    painter.rect(0, 0, size, size);
    painter.arc(x, y, storm.radius * scale, 0, Math.PI * 2, true);
    painter.fillStyle = 'rgb(24 30 44 / .62)';
    painter.fill();
    painter.beginPath();
    painter.arc(x, y, storm.radius * scale, 0, Math.PI * 2);
    painter.strokeStyle = '#b8c8e8';
    painter.lineWidth = 2;
    painter.stroke();
  }

  private drawSymbols(view: View, self: SelfState) {
    const { game } = this.context;
    this.drawStorm(view);
    this.drawSymbol(view, HIVE.x, HIVE.z, 'home', HOME_COLOR, true);
    this.drawSymbol(view, NEST.x, NEST.z, 'hornet', '#ff9d80', false);
    let goal: Mark | null = null;
    for (const mark of game.guide.marks.values()) {
      if (!isPlaced(mark) || HIDDEN_MARKS.has(mark.kind)) continue;
      if (mark.kind === 'goal') goal = mark;
      else {
        const isKept = KEPT_AT_EDGE.has(mark.kind);
        this.drawSymbol(view, mark.x, mark.z, markIcon(mark, 'come'), markColor(mark), isKept);
      }
    }
    for (const threat of game.threats.list) {
      if (!threat.isHunting) continue;
      this.drawSymbol(view, threat.x, threat.z, FOE_LOOKS[threat.kind].icon, DANGER_COLOR, true);
    }
    if (goal) this.drawGoal(view, goal, self);
  }

  /** The area of the task pulses, so that the eye finds it at once. */
  private drawGoal(view: View, { x, z }: Mark, self: SelfState) {
    const { painter, scale, pinSize } = view;
    const { step, duty } = this.context.game.guide;
    const [px, py] = placeOn(view, x, z);
    const pulse = 0.5 + 0.5 * Math.sin(this.context.time * PULSE_SPEED);
    if (!view.isSmall) {
      painter.beginPath();
      painter.moveTo(...placeOn(view, self.x, self.z));
      painter.lineTo(px, py);
      painter.setLineDash([5, 6]);
      painter.strokeStyle = 'rgb(255 207 90 / .75)';
      painter.lineWidth = 2;
      painter.stroke();
      painter.setLineDash([]);
    }
    painter.beginPath();
    painter.arc(px, py, Math.max((step?.radius ?? 0) * scale, pinSize * (1 + 0.45 * pulse)), 0, Math.PI * 2);
    painter.fillStyle = `rgb(255 207 90 / ${(0.12 + 0.16 * pulse).toFixed(2)})`;
    painter.fill();
    painter.strokeStyle = 'rgb(255 207 90 / .8)';
    painter.lineWidth = 1.5;
    painter.stroke();
    this.drawSymbol(view, x, z, DUTY_ICON[duty?.k ?? ''] ?? 'come', GOAL_COLOR, true);
  }

  private drawSymbol(view: View, x: number, z: number, name: IconName, color: string, keepAtEdge: boolean) {
    const { painter, size, pinSize, isSmall } = view;
    let [px, py] = placeOn(view, x, z);
    if (isSmall) {
      const half = size / 2;
      const fromMiddle = Math.hypot(px - half, py - half);
      const reach = half * EDGE;
      if (fromMiddle > reach) {
        if (!keepAtEdge) return;
        px = half + ((px - half) / fromMiddle) * reach;
        py = half + ((py - half) / fromMiddle) * reach;
      }
    }
    drawPin(painter, px, py, name, color, pinSize);
  }
}

/** Position of a point of the world in CSS pixels. */
const placeOn = ({ size, scale, x: middleX, z: middleZ }: View, x: number, z: number): [number, number] => [
  size / 2 + (x - middleX) * scale,
  size / 2 + (z - middleZ) * scale,
];

/** Adapts the canvas to its size on the screen. Null while it is not visible. */
function prepare(canvas: HTMLCanvasElement, size: number): CanvasRenderingContext2D | null {
  if (!size) return null;
  const scale = pixelRatio(2);
  const pixels = Math.round(size * scale);
  if (canvas.width !== pixels) {
    canvas.width = pixels;
    canvas.height = pixels;
  }
  const painter = canvas.getContext('2d')!;
  painter.setTransform(scale, 0, 0, scale, 0, 0);
  painter.imageSmoothingQuality = 'high';
  return painter;
}

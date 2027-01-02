// The compass: directions of the sky, the sun, markers, enemies and the goal, drawn on a canvas.
import type { SelfState } from '../../../../shared/protocol.ts';
import { bearing } from '../../../../shared/seasons.ts';
import { clamp, wrapPi } from '../../engine/math.ts';
import type { Mark, MarkKind } from '../../game/guide.ts';
import { pixelRatio } from '../../game/seat.ts';
import type { Threat } from '../../game/threat.ts';
import { compassDirections } from '../../i18n/index.ts';
import { createElement, ICON_PATHS, type IconName, letterSize } from '../dom.ts';
import { FOE_LOOKS } from '../foes.ts';
import type { HudContext } from './context.ts';
import { DUTY_ICON, isPlaced, markColor, markIcon } from './symbols.ts';

/** Angle from the left to the right end, in radians. */
const VISIBLE_ANGLE = 2.5;
/** Around the whole circle there is a tick every 15°, and every third one is a direction with a name. */
const TICKS = 24;
const TICKS_PER_DIRECTION = 3;
/** Every sixth tick is one of the four main directions. */
const TICKS_PER_MAIN_DIRECTION = 6;
/** Middle of the row of symbols, in pixels from the top. */
const SYMBOL_ROW_Y = 31;
/** Distance to the edge for symbols whose direction is outside the compass. */
const EDGE_MARGIN = 13;
const MIN_DISTANCE = 3;
const HORNET_DISTANCE = 420;
const ENEMY_DISTANCE = 110;
/** Side of the square in which the symbols are drawn. */
const ICON_SIZE = 24;

/** These markers move to the edge instead of disappearing. */
const KEPT_AT_EDGE = new Set<MarkKind>(['event', 'gold', 'hive', 'alarm', 'sos', 'corner']);
/** These are no danger to run from, or not worth a symbol. */
const HIDDEN_ENEMIES = new Set<Threat['kind']>(['web', 'bee', 'grub']);

const symbolPaths = new Map<IconName, Path2D>();
function symbolPath(name: IconName): Path2D {
  let path = symbolPaths.get(name);
  if (!path) {
    path = new Path2D(ICON_PATHS[name]);
    symbolPaths.set(name, path);
  }
  return path;
}

const isWorthShowing = (threat: Threat) =>
  !HIDDEN_ENEMIES.has(threat.kind) &&
  (threat.isHunting || threat.distance < (threat.kind === 'hornet' ? HORNET_DISTANCE : ENEMY_DISTANCE));

export class Compass {
  readonly canvas = createElement('canvas');
  private readonly context: HudContext;
  private readonly painter = this.canvas.getContext('2d')!;
  /** Size in CSS pixels. */
  private width = 0;
  private height = 0;
  /** The direction in the middle, in radians. */
  private heading = 0;

  constructor(context: HudContext) {
    this.context = context;
  }

  update(self: SelfState, isInside: boolean) {
    if (!this.prepareCanvas()) return;
    const { game } = this.context;
    this.heading = -game.input.yaw;
    this.drawTicks();
    const { light, night } = game.scene.atmosphere;
    if (!isInside && light && night < 0.5) this.drawSymbol(bearing(light.x, light.z), 'sun', '#ffe9a8', 15);
    const goal = this.drawMarks(self);
    this.drawEnemies(self);
    if (goal) {
      const dutyIcon = DUTY_ICON[game.guide.duty?.k ?? ''] ?? 'come';
      this.drawSymbol(bearing(goal.x - self.x, goal.z - self.z), dutyIcon, '#ffcf5a', 21, true);
    }
    this.drawPointer();
  }

  /** Adapts the canvas to its size on the screen and clears it. False while the compass is not visible. */
  private prepareCanvas(): boolean {
    const { canvas, painter } = this;
    this.width = canvas.clientWidth;
    this.height = canvas.clientHeight;
    if (!this.width) return false;
    const scale = pixelRatio(2);
    const pixelWidth = Math.round(this.width * scale);
    if (canvas.width !== pixelWidth) {
      canvas.width = pixelWidth;
      canvas.height = Math.round(this.height * scale);
    }
    painter.setTransform(scale, 0, 0, scale, 0, 0);
    painter.clearRect(0, 0, this.width, this.height);
    painter.textAlign = 'center';
    painter.textBaseline = 'middle';
    painter.shadowColor = 'rgba(0,0,0,.75)';
    painter.shadowBlur = 4;
    return true;
  }

  /** Where a direction is on the compass, or null when it is outside. */
  private xOf(angle: number): number | null {
    const offset = wrapPi(angle - this.heading);
    if (Math.abs(offset) > VISIBLE_ANGLE / 2) return null;
    return this.width / 2 + (offset / VISIBLE_ANGLE) * this.width;
  }

  /** Opacity that decreases toward both ends. */
  private fadeAt(x: number): number {
    return clamp((Math.min(x, this.width - x) / this.width) * 7);
  }

  private drawTicks() {
    const { painter } = this;
    const directions = compassDirections();
    for (let tick = 0; tick < TICKS; tick++) {
      const x = this.xOf((tick * Math.PI) / (TICKS / 2));
      if (x === null) continue;
      const hasName = tick % TICKS_PER_DIRECTION === 0;
      painter.globalAlpha = this.fadeAt(x) * (hasName ? 0.92 : 0.4);
      painter.fillStyle = '#fff4d9';
      if (hasName) {
        painter.font = `600 ${letterSize(tick % TICKS_PER_MAIN_DIRECTION ? 11 : 13)}px Rubik,sans-serif`;
        painter.fillText(directions[tick / TICKS_PER_DIRECTION]!, x, 11);
      } else {
        painter.fillRect(x - 0.75, 8, 1.5, 5);
      }
    }
  }

  private drawSymbol(angle: number, name: IconName, color: string, size: number, keepAtEdge = false) {
    const inside = this.xOf(angle);
    if (inside === null && !keepAtEdge) return;
    const { painter } = this;
    const x = inside ?? this.edgeToward(angle);
    const scale = size / ICON_SIZE;
    painter.save();
    painter.globalAlpha = inside === null ? 0.85 : Math.max(0.25, this.fadeAt(x));
    painter.translate(x - size / 2, SYMBOL_ROW_Y - size / 2);
    painter.scale(scale, scale);
    painter.fillStyle = color;
    painter.fill(symbolPath(name), 'evenodd');
    painter.restore();
  }

  private edgeToward(angle: number): number {
    return wrapPi(angle - this.heading) > 0 ? this.width - EDGE_MARGIN : EDGE_MARGIN;
  }

  /** Draws all markers but the goal, which comes last, and returns the goal. */
  private drawMarks(self: SelfState): Mark | null {
    let goal: Mark | null = null;
    for (const mark of this.context.game.guide.marks.values()) {
      // whoever waits for the player is in sight
      if (!isPlaced(mark) || mark.kind === 'guest') continue;
      const dx = mark.x - self.x;
      const dz = mark.z - self.z;
      if (Math.hypot(dx, dz) < MIN_DISTANCE) continue;
      if (mark.kind === 'goal') {
        goal = mark;
        continue;
      }
      const size = mark.kind === 'event' ? 19 : 16;
      this.drawSymbol(bearing(dx, dz), markIcon(mark, 'come'), markColor(mark), size, KEPT_AT_EDGE.has(mark.kind));
    }
    return goal;
  }

  private drawEnemies(self: SelfState) {
    for (const threat of this.context.game.threats.list) {
      if (!isWorthShowing(threat)) continue;
      const angle = bearing(threat.x - self.x, threat.z - self.z);
      const color = threat.isHunting ? '#ff5a3c' : '#ef8a6d';
      this.drawSymbol(angle, FOE_LOOKS[threat.kind].icon, color, threat.isHunting ? 20 : 16, threat.isHunting);
    }
  }

  /** The small triangle that marks the middle. */
  private drawPointer() {
    const { painter } = this;
    const middle = this.width / 2;
    painter.globalAlpha = 1;
    painter.shadowBlur = 0;
    painter.fillStyle = '#f5b335';
    painter.beginPath();
    painter.moveTo(middle - 5, 0);
    painter.lineTo(middle + 5, 0);
    painter.lineTo(middle, 6);
    painter.fill();
  }
}

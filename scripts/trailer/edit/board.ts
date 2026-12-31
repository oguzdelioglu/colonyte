// The drawing board of the editor: texts and small graphics on top of the pictures. All lengths are in design pixels:
// the shorter side of every format has 1080 of them.
import { drawLogo } from '../../../client/src/ui/logo.ts';
import type { FormatName } from '../formats.ts';
import type { Language } from '../script.ts';
import { clamp, easeIn, easeInOut, easeOut, mix, passed, spring } from './easing.ts';

export const COLORS = {
  cream: '#fff4d9',
  honey: '#f5b335',
  pollen: '#ffd76a',
  ink: '#171007',
  dark: '#14160b',
  online: '#8fe36b',
} as const;

const FONT = 'Rubik, sans-serif';
/** Time between two words of a line. */
const WORD_DELAY = 0.055;
const RISE_SECONDS = 0.5;
const LEAVE_SECONDS = 0.18;
/** Size of the logotype at scale 1. */
export const LOGO = { width: 366.6, height: 40 } as const;

export interface Line {
  /** Words between asterisks are honey-coloured. */
  text: string;
  size: number;
  weight?: number;
  /** Space between the letters, as a share of the size. */
  tracking?: number;
  color?: string;
  /** Seconds after the beginning of the title. */
  delay?: number;
  /** Space above, as a share of the size. */
  gap?: number;
}

export interface Title {
  lines: Line[];
  /** Middle or left edge of the text, and the baseline of its first line. */
  x: number;
  y: number;
  align?: 'left' | 'center';
  from: number;
  until: number;
  /** So many lines are already there when it begins. */
  ready?: number;
  /** Widest line; longer ones are made smaller. */
  width?: number;
}

interface Word {
  text: string;
  isBright: boolean;
}

const wordsOf = (text: string): Word[] => {
  const words: Word[] = [];
  for (const [index, part] of text.split('*').entries())
    for (const word of part.split(' ')) if (word) words.push({ text: word, isBright: index % 2 === 1 });
  // a comma or a full stop after a bright word belongs to it
  for (let i = words.length - 1; i > 0; i--) {
    if (!/^[.,?!:]+$/.test(words[i]!.text)) continue;
    words[i - 1]!.text += words[i]!.text;
    words.splice(i, 1);
  }
  return words;
};

export class Board {
  readonly context: OffscreenCanvasRenderingContext2D;
  readonly format: FormatName;
  readonly language: Language;
  readonly width: number;
  readonly height: number;
  /** Seconds of the video. */
  time = 0;

  constructor(context: OffscreenCanvasRenderingContext2D, format: FormatName, language: Language, scale: number) {
    this.context = context;
    this.format = format;
    this.language = language;
    this.width = context.canvas.width / scale;
    this.height = context.canvas.height / scale;
  }

  /** One value per format. */
  pick<T>(values: Record<FormatName, T>): T {
    return values[this.format];
  }

  say(text: Record<Language, string>): string {
    return text[this.language];
  }

  passed(from: number, seconds: number) {
    return passed(this.time, from, seconds);
  }

  font(size: number, weight = 800, tracking = 0) {
    this.context.font = `${weight} ${size}px ${FONT}`;
    this.context.letterSpacing = `${(tracking * size).toFixed(2)}px`;
    this.context.fontKerning = 'normal';
  }

  /** Draws with its own settings and an opacity. */
  layer(opacity: number, draw: () => void) {
    if (opacity <= 0) return;
    const { context } = this;
    context.save();
    context.globalAlpha *= clamp(opacity);
    draw();
    context.restore();
  }

  shadow(blur = 26, strength = 0.6, down = 3) {
    const { a } = this.context.getTransform();
    this.context.shadowColor = `rgba(12,9,2,${strength})`;
    this.context.shadowBlur = blur * a;
    this.context.shadowOffsetY = down * a;
  }

  /** Lines of text whose words rise one after the other. */
  title({ lines, x, y, align = 'left', from, until, ready = 0, width = 1e9 }: Title) {
    const { context, time } = this;
    if (time < from || time >= until) return;
    const leaving = passed(time, until - LEAVE_SECONDS, LEAVE_SECONDS);
    let baseline = y;
    let start = from;
    for (const [index, line] of lines.entries()) {
      const { weight = 800, tracking = -0.012, color = COLORS.cream, gap = 0.12, delay } = line;
      const words = wordsOf(line.text);
      this.font(line.size, weight, tracking);
      const whole = words.map(({ text }) => text).join(' ');
      const size = line.size * Math.min(1, width / context.measureText(whole).width);
      this.font(size, weight, tracking);
      if (index > 0) baseline += size * (1.02 + gap);
      if (delay !== undefined) start = from + delay;
      const space = context.measureText(' ').width;
      let left = align === 'center' ? x - context.measureText(whole).width / 2 : x;
      for (const { text, isBright } of words) {
        const share = index < ready ? 1 : passed(time, start, RISE_SECONDS);
        const isTall = size * 1.25;
        this.layer(Math.min(1, share * 5) * (1 - easeIn(leaving)), () => {
          this.shadow(size * 0.28, 0.62, size * 0.03);
          context.beginPath();
          // the words rise out of their line
          if (share < 1) {
            context.rect(left - size, baseline - isTall, 1e4, isTall + size * 0.3);
            context.clip();
          }
          context.fillStyle = isBright ? COLORS.honey : color;
          context.fillText(text, left, baseline + (1 - easeOut(share)) * size * 1.1 - easeIn(leaving) * size * 0.25);
        });
        left += context.measureText(text).width + space;
        start += WORD_DELAY;
      }
    }
  }

  hexagon(x: number, y: number, radius: number) {
    const { context } = this;
    context.beginPath();
    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI) / 3 - Math.PI / 2;
      context.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
    }
    context.closePath();
  }

  /**
   * The day of the life: a hexagon with the number, whose border shows how much of the life has passed, and the name of
   * the work beside it.
   */
  dayBadge(options: { x: number; y: number; size: number; day: number; label: string; share: number; name: string }) {
    const { context } = this;
    const { x, y, size, day, label, share, name } = options;
    const middle = x + size * 0.87;
    this.hexagon(middle, y, size);
    context.fillStyle = 'rgba(20,18,8,.74)';
    context.fill();
    context.lineWidth = size * 0.075;
    context.strokeStyle = 'rgba(255,244,217,.25)';
    context.stroke();
    context.save();
    context.lineCap = 'round';
    context.setLineDash([size * 6 * share, size * 12]);
    context.strokeStyle = COLORS.honey;
    context.stroke();
    context.restore();
    context.textAlign = 'center';
    context.fillStyle = COLORS.cream;
    this.font(size * 0.86, 800, -0.02);
    context.fillText(String(day), middle - size * 0.01, y + size * 0.3);
    context.textAlign = 'left';
    this.shadow(20, 0.7);
    this.font(size * 0.4, 700, 0.14);
    context.fillStyle = COLORS.pollen;
    context.fillText(label, x + size * 2.02, y - size * 0.18);
    this.font(size * 0.62, 800, 0.01);
    context.fillStyle = COLORS.cream;
    context.fillText(name, x + size * 2, y + size * 0.5);
  }

  /** The logotype, drawn letter by letter. `share` 0..1. */
  logo(x: number, y: number, width: number, share: number) {
    const { context } = this;
    const scale = width / LOGO.width;
    context.save();
    this.shadow(30, 0.55, 4);
    // the letters appear from left to right behind a soft edge
    const edge = easeInOut(share) * (LOGO.width + 120) - 60;
    if (share < 1) {
      context.beginPath();
      for (let column = -1; column < 26; column++) {
        for (let row = -1; row < 5; row++) {
          const cellX = column * 17.3 + (row % 2 ? 8.65 : 0);
          const cellY = row * 15;
          const open = clamp((edge - cellX) / 46);
          if (open <= 0) continue;
          const radius = 10.6 * scale * easeOut(open);
          const [centerX, centerY] = [x + cellX * scale, y + cellY * scale];
          for (let i = 0; i < 6; i++) {
            const angle = (i * Math.PI) / 3 - Math.PI / 2;
            const [cornerX, cornerY] = [centerX + Math.cos(angle) * radius, centerY + Math.sin(angle) * radius];
            if (i) context.lineTo(cornerX, cornerY);
            else context.moveTo(cornerX, cornerY);
          }
          context.closePath();
        }
      }
      context.clip();
    }
    drawLogo(context as unknown as CanvasRenderingContext2D, x, y, scale);
    context.restore();
  }

  /** Name tag above a player. At the edge of the picture the tag stays inside and only its tip points to the player. */
  nameTag(name: string, x: number, y: number, size: number, share: number) {
    const { context } = this;
    this.font(size, 700, 0.005);
    const width = context.measureText(name).width + size * 1.75;
    const height = size * 1.62;
    const room = width / 2 + 16;
    const inside = clamp(x, room, this.width - room);
    const farthest = width / 2 - height / 2;
    const tip = clamp(x - inside, -farthest, farthest);
    const visible = share > 0 ? 1 - clamp((Math.abs(x - inside) - farthest) / size) : 0;
    if (visible <= 0) return;
    const grown = spring(share);
    context.save();
    context.translate(inside, y);
    context.scale(grown, grown);
    context.globalAlpha *= Math.min(1, share * 4) * visible;
    const top = -height - size * 0.75;
    context.beginPath();
    context.roundRect(-width / 2, top, width, height, height / 2);
    context.moveTo(tip - size * 0.3, top + height - 1);
    context.lineTo(tip, top + height + size * 0.36);
    context.lineTo(tip + size * 0.3, top + height - 1);
    this.shadow(16, 0.4);
    context.fillStyle = 'rgba(20,22,11,.8)';
    context.fill();
    context.shadowColor = 'transparent';
    context.beginPath();
    context.arc(-width / 2 + size * 0.78, top + height / 2, size * 0.2, 0, Math.PI * 2);
    context.fillStyle = COLORS.online;
    context.fill();
    context.fillStyle = COLORS.cream;
    context.fillText(name, -width / 2 + size * 1.2, top + height / 2 + size * 0.35);
    context.restore();
  }

  /** The button with the address, in the shape of the buttons of the game. */
  addressButton(x: number, y: number, size: number, text: string, share: number, shine: number) {
    if (share <= 0) return;
    const { context } = this;
    this.font(size, 800, 0.005);
    const width = context.measureText(text).width + size * 2.3;
    const height = size * 1.95;
    const grown = mix(0.7, 1, spring(share));
    context.save();
    context.translate(x + width / 2, y);
    context.scale(grown, grown);
    context.globalAlpha *= Math.min(1, share * 4);
    const shape = new Path2D();
    const notch = height * 0.29;
    shape.moveTo(-width / 2, 0);
    shape.lineTo(-width / 2 + notch, -height / 2);
    shape.lineTo(width / 2 - notch, -height / 2);
    shape.lineTo(width / 2, 0);
    shape.lineTo(width / 2 - notch, height / 2);
    shape.lineTo(-width / 2 + notch, height / 2);
    shape.closePath();
    const paint = context.createLinearGradient(0, -height / 2, 0, height / 2);
    paint.addColorStop(0, '#ffd263');
    paint.addColorStop(1, '#ef9f1f');
    this.shadow(34, 0.45, 6);
    context.fillStyle = paint;
    context.fill(shape);
    context.shadowColor = 'transparent';
    context.save();
    context.clip(shape);
    const place = mix(-width * 0.8, width * 0.8, shine);
    const light = context.createLinearGradient(place - height, 0, place + height, height * 0.5);
    light.addColorStop(0, 'rgba(255,255,255,0)');
    light.addColorStop(0.5, 'rgba(255,255,255,.55)');
    light.addColorStop(1, 'rgba(255,255,255,0)');
    context.fillStyle = light;
    context.fillRect(-width / 2, -height / 2, width, height);
    context.restore();
    context.textAlign = 'center';
    context.fillStyle = COLORS.ink;
    context.fillText(text, 0, size * 0.35);
    context.restore();
  }

  addressButtonWidth(size: number, text: string) {
    this.font(size, 800, 0.005);
    return this.context.measureText(text).width + size * 2.3;
  }
}

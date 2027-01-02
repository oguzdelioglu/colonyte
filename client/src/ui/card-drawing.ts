// What the pictures of the album have in common: their size and colours, the texts over a photo, and the comb cells with
// honey. The life card and the page of an adventure are drawn with it.
import { drawLogo } from './dom.ts';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const MARGIN = 68;
export const LEFT = MARGIN;
export const RIGHT = CARD_WIDTH - MARGIN;

const CREAM = '#fff4d9';
const POLLEN = '#ffd76a';
const HONEY = '#f5b335';
const DARK = '17,11,4';
const SOFT = 'rgba(255,244,217,.86)';
const font = (weight: number, size: number) => `${weight} ${size}px Rubik,sans-serif`;

export type Painter = CanvasRenderingContext2D;

/** A canvas with the photo, darkened where the texts stand. */
export function createCard(photo: HTMLCanvasElement): { canvas: HTMLCanvasElement; painter: Painter } {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const painter = canvas.getContext('2d')!;
  painter.drawImage(photo, 0, 0, CARD_WIDTH, CARD_HEIGHT);
  const shade = painter.createLinearGradient(0, CARD_HEIGHT * 0.4, 0, CARD_HEIGHT);
  shade.addColorStop(0, `rgba(${DARK},0)`);
  shade.addColorStop(0.36, `rgba(${DARK},.74)`);
  shade.addColorStop(0.7, `rgba(${DARK},.95)`);
  shade.addColorStop(1, `rgba(${DARK},1)`);
  painter.fillStyle = shade;
  painter.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  return { canvas, painter };
}

// ---- texts ----

interface TextFit {
  maxWidth: number;
  size: number;
  weight: number;
  minSize?: number;
}

/** Sets the largest font up to `size` in which the text fits. */
function fitFont(painter: Painter, value: string, { maxWidth, size, weight, minSize = 24 }: TextFit) {
  let current = size;
  painter.font = font(weight, current);
  while (current > minSize && painter.measureText(value).width > maxWidth) {
    current -= current > 30 ? 3 : 1;
    painter.font = font(weight, current);
  }
}

/** A text in the middle of a place, as large as it fits. */
export function drawCentred(painter: Painter, value: string, x: number, y: number, fit: TextFit) {
  painter.textAlign = 'center';
  painter.shadowColor = `rgba(${DARK},.8)`;
  painter.shadowBlur = 10;
  painter.fillStyle = CREAM;
  fitFont(painter, value, fit);
  painter.fillText(value, x, y);
  painter.shadowBlur = 0;
  painter.textAlign = 'left';
}

/** The three lines over the cells: a large title, what matters most, and a sentence. */
export function drawTitles(painter: Painter, title: string, highlight: string, summary: string) {
  const maxWidth = RIGHT - LEFT;
  painter.textBaseline = 'alphabetic';
  painter.fillStyle = CREAM;
  fitFont(painter, title, { maxWidth, size: 118, weight: 800 });
  painter.fillText(title, LEFT - 4, 862);
  painter.fillStyle = POLLEN;
  fitFont(painter, highlight, { maxWidth, size: 46, weight: 600 });
  painter.fillText(highlight, LEFT, 930);
  painter.fillStyle = SOFT;
  fitFont(painter, summary, { maxWidth, size: 32, weight: 400 });
  painter.fillText(summary, LEFT, 980);
}

export function drawFooter(painter: Painter, text: string) {
  drawLogo(painter, LEFT + 3, 1262, 0.98);
  painter.textAlign = 'right';
  painter.fillStyle = 'rgba(255,244,217,.8)';
  painter.font = font(400, 28);
  painter.fillText(text, RIGHT, 1293);
  painter.textAlign = 'left';
}

// ---- comb cells ----

export interface CellPlace {
  x: number;
  y: number;
  radius: number;
}
export const widthOf = ({ radius }: CellPlace) => radius * Math.sqrt(3);
const WAVE_STEPS = 20;

function traceHexagon(painter: Painter, { x, y, radius }: CellPlace) {
  painter.beginPath();
  for (let corner = 0; corner < 6; corner++) {
    const angle = (corner / 6) * Math.PI * 2 - Math.PI / 2;
    const cornerX = x + Math.cos(angle) * radius;
    const cornerY = y + Math.sin(angle) * radius;
    if (corner) painter.lineTo(cornerX, cornerY);
    else painter.moveTo(cornerX, cornerY);
  }
  painter.closePath();
}

/** Fills a cell with honey up to its level. The index gives every surface another wave. */
function drawHoney(painter: Painter, cell: CellPlace, level: number, index: number) {
  const width = widthOf(cell);
  const bottom = cell.y + cell.radius;
  const surface = bottom - level * 2 * cell.radius;
  const honey = painter.createLinearGradient(0, surface, 0, bottom);
  honey.addColorStop(0, 'rgba(245,179,53,.78)');
  honey.addColorStop(1, 'rgba(201,122,18,.86)');
  painter.fillStyle = honey;
  painter.beginPath();
  painter.moveTo(cell.x - width, bottom);
  painter.lineTo(cell.x - width, surface);
  for (let step = 0; step <= WAVE_STEPS; step++) {
    const x = cell.x - width / 2 + (step / WAVE_STEPS) * width;
    painter.lineTo(x, surface + Math.sin(step * 0.62 + index * 1.7) * 4);
  }
  painter.lineTo(cell.x + width, bottom);
  painter.fill();
}

/** level: how full it is, 0..1. */
export function drawCell(painter: Painter, cell: CellPlace, level: number, index: number) {
  painter.save();
  traceHexagon(painter, cell);
  painter.fillStyle = 'rgba(245,179,53,.1)';
  painter.fill();
  painter.clip();
  drawHoney(painter, cell, level, index);
  painter.restore();

  traceHexagon(painter, cell);
  painter.lineWidth = 5;
  painter.lineJoin = 'round';
  painter.strokeStyle = HONEY;
  painter.stroke();
}

/** A row of drops, which leads from one cell to the next. */
export function drawDrops(painter: Painter, fromX: number, toX: number, y: number, count: number) {
  painter.fillStyle = HONEY;
  for (let drop = 1; drop <= count; drop++) {
    const x = fromX + ((toX - fromX) * drop) / (count + 1);
    painter.beginPath();
    painter.arc(x, y + Math.sin(drop * 1.9) * 3, 4.5, 0, Math.PI * 2);
    painter.fill();
  }
}

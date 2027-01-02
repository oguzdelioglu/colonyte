// Draws the page of an adventure in the album: both bees with the flower that they have got for it, and the way through its
// chapters.
import { ADVENTURES, type Adventure, CHAPTERS, type SharedPage } from '../../../shared/adventures.ts';
import { chapterText, dayName, storyText, t } from '../i18n/index.ts';
import {
  createCard,
  drawCell,
  drawCentred,
  drawDrops,
  drawFooter,
  drawTitles,
  LEFT,
  type Painter,
  RIGHT,
  widthOf,
} from './card-drawing.ts';
import { ICON_PATHS } from './dom.ts';
import { DUTY_ICON } from './hud/symbols.ts';

const CELL_Y = 1092;
const CELL_RADIUS = 76;
const LABEL_Y = 1206;
/** Every chapter has so much room for its name. */
const COLUMN = (RIGHT - LEFT) / CHAPTERS;
/** The symbols are drawn in squares of 24 and shown in this size. */
const ICON_SIZE = 62;
const ICON_GRID = 24;
const DROPS = 4;
const INK = '#2a1604';

const cellOf = (chapter: number) => ({ x: LEFT + (chapter + 0.5) * COLUMN, y: CELL_Y, radius: CELL_RADIUS });

function drawIcon(painter: Painter, duty: string, x: number, y: number) {
  painter.save();
  painter.translate(x - ICON_SIZE / 2, y - ICON_SIZE / 2);
  painter.scale(ICON_SIZE / ICON_GRID, ICON_SIZE / ICON_GRID);
  painter.fillStyle = INK;
  painter.fill(new Path2D(ICON_PATHS[DUTY_ICON[duty] ?? 'star']), 'evenodd');
  painter.restore();
}

function drawChapter(painter: Painter, adventure: Adventure, chapter: number) {
  const cell = cellOf(chapter);
  drawCell(painter, cell, 1, chapter);
  drawIcon(painter, ADVENTURES[adventure][chapter]!.k, cell.x, cell.y);
  const { title } = chapterText([adventure, chapter]);
  drawCentred(painter, title, cell.x, LABEL_Y, { maxWidth: COLUMN - 14, size: 26, weight: 500, minSize: 18 });
  if (chapter === 0) return;
  const before = cellOf(chapter - 1);
  const edge = widthOf(cell) / 2 + 4;
  drawDrops(painter, before.x + edge, cell.x - edge, CELL_Y, DROPS);
}

/** Who has finished it: the player and the other one. */
export const coupleText = (name: string, { by }: SharedPage) => t('album.couple', { one: name, two: by });

export function drawSharedCard(photo: HTMLCanvasElement, name: string, page: SharedPage): HTMLCanvasElement {
  const { adventure, day } = page;
  const { canvas, painter } = createCard(photo);
  const { end } = chapterText([adventure, CHAPTERS - 1]);
  drawTitles(painter, storyText(adventure).title, coupleText(name, page), end);
  for (let chapter = 0; chapter < CHAPTERS; chapter++) drawChapter(painter, adventure, chapter);
  drawFooter(painter, dayName(day));
  return canvas;
}

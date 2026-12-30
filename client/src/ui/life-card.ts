// Draws the life card: a picture of 1080×1350 with the photo of the bee and a summary of its life.
import { clamp } from '../engine/math.ts';
import type { Card } from '../game/session.ts';
import { amount, causeOfDeath, distance, jobName, longDate, type MessageKey, t } from '../i18n/index.ts';
import { drawLogo } from './dom.ts';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const MARGIN = 68;
const LEFT = MARGIN;
const RIGHT = CARD_WIDTH - MARGIN;
/** Value of Card.kind for a hornet. */
const HORNET = 1;

const CREAM = '#fff4d9';
const POLLEN = '#ffd76a';
const HONEY = '#f5b335';
const DARK = '17,11,4';
const font = (weight: number, size: number) => `${weight} ${size}px Rubik,sans-serif`;

// ---- what the card tells ----

interface Fact {
  value: string;
  label: string;
  /** How full its comb cell is, 0..1. */
  level: number;
}
const MAX_COUNTS = 4;
const CENTIMETRES_PER_KILOMETRE = 100000;
/** From here on the distance is written in kilometres. */
const KILOMETRES_FROM_CENTIMETRES = 95000;

/** A logarithmic scale: `decades` is the power of ten that fills the cell. */
const levelOf = (value: number, decades: number) => clamp(Math.log10(value + 1) / decades, 0.12, 0.92);

/** Counts of a life, the most meaningful first. */
function countsOf(life: Card): [label: MessageKey, count: number][] {
  if (life.kind === HORNET) {
    return [
      ['lifeCard.prey', life.prey],
      ['lifeCard.huntersBeaten', life.hunts ?? 0],
      ['lifeCard.larvaeFed', life.fed],
    ];
  }
  return [
    ['lifeCard.rescues', life.rescues],
    ['lifeCard.heatBalls', life.balls],
    ['lifeCard.huntersBeaten', life.hunts ?? 0],
    ['lifeCard.flowers', life.flowers],
    ['lifeCard.larvaeFed', life.fed],
    ['lifeCard.cellsBuilt', life.built],
    ['lifeCard.dances', life.dances],
    ['lifeCard.honeyRipened', life.honey],
    ['lifeCard.cellsCleaned', life.clean],
    ['lifeCard.pollen', life.pollen],
    ['lifeCard.nectar', life.nectar],
    ['lifeCard.prey', life.prey],
  ];
}

function flownFact(kilometres: number): Fact {
  const centimetres = kilometres * CENTIMETRES_PER_KILOMETRE;
  const value =
    centimetres < KILOMETRES_FROM_CENTIMETRES ? distance(Math.max(centimetres, 5)) : `${amount(kilometres, 1)} km`;
  return { value, label: t('lifeCard.flown'), level: levelOf(kilometres * 1000, 4.2) };
}

/** Up to four counts that are not zero, and always the distance flown. */
function factsOf(life: Card): Fact[] {
  const facts = countsOf(life)
    .filter(([, count]) => count >= 0.5)
    .slice(0, MAX_COUNTS)
    .map(([label, count]) => ({
      value: amount(Math.round(count)),
      label: t(label),
      level: levelOf(count, 2.8),
    }));
  return [...facts, flownFact(life.km)];
}

function lifetimeText(life: Card): string {
  if (life.full) return t('lifeCard.fullLife');
  return t('lifeCard.livedDays', { n: life.age < 1 ? 1 : Math.floor(life.age) });
}

/** Cause of death, job and generation. A full life does not mention its natural end. */
function summaryText(life: Card): string {
  const isBeeWithJob = life.lv.length > 0 && life.kind !== HORNET;
  const role = isBeeWithJob ? `${jobName(life.job)} · ${t('lifeCard.generation', { n: life.gen })}` : t('menu.hornet');
  if (life.full && life.cause === 'age') return role;
  const killer = life.by ? ` (${life.by})` : '';
  return `${causeOfDeath(life.cause)}${killer} · ${role}`;
}

// ---- drawing ----

type Painter = CanvasRenderingContext2D;

function traceHexagon(painter: Painter, centerX: number, centerY: number, radius: number) {
  painter.beginPath();
  for (let corner = 0; corner < 6; corner++) {
    const angle = (corner / 6) * Math.PI * 2 - Math.PI / 2;
    const x = centerX + Math.cos(angle) * radius;
    const y = centerY + Math.sin(angle) * radius;
    if (corner) painter.lineTo(x, y);
    else painter.moveTo(x, y);
  }
  painter.closePath();
}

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

/** Darkens the lower part of the photo, so that the text is readable. */
function drawShade(painter: Painter) {
  const gradient = painter.createLinearGradient(0, CARD_HEIGHT * 0.4, 0, CARD_HEIGHT);
  gradient.addColorStop(0, `rgba(${DARK},0)`);
  gradient.addColorStop(0.36, `rgba(${DARK},.74)`);
  gradient.addColorStop(0.7, `rgba(${DARK},.95)`);
  gradient.addColorStop(1, `rgba(${DARK},1)`);
  painter.fillStyle = gradient;
  painter.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
}

function drawTitles(painter: Painter, life: Card) {
  const maxWidth = RIGHT - LEFT;
  painter.textBaseline = 'alphabetic';
  painter.fillStyle = CREAM;
  fitFont(painter, life.name, { maxWidth, size: 118, weight: 800 });
  painter.fillText(life.name, LEFT - 4, 862);
  painter.fillStyle = POLLEN;
  painter.font = font(600, 46);
  painter.fillText(lifetimeText(life), LEFT, 930);
  painter.fillStyle = 'rgba(255,244,217,.86)';
  const summary = summaryText(life);
  fitFont(painter, summary, { maxWidth, size: 32, weight: 400 });
  painter.fillText(summary, LEFT, 980);
}

const CELL_RADIUS = 100;
const CELL_WIDTH = CELL_RADIUS * Math.sqrt(3);
const CELL_GAP = 12;
const CELL_Y = 1112;
const WAVE_STEPS = 20;

/** Fills a cell with honey up to its level. The index gives every surface another wave. */
function drawHoney(painter: Painter, centerX: number, level: number, index: number) {
  const bottom = CELL_Y + CELL_RADIUS;
  const surface = bottom - level * 2 * CELL_RADIUS;
  const honey = painter.createLinearGradient(0, surface, 0, bottom);
  honey.addColorStop(0, 'rgba(245,179,53,.78)');
  honey.addColorStop(1, 'rgba(201,122,18,.86)');
  painter.fillStyle = honey;
  painter.beginPath();
  painter.moveTo(centerX - CELL_WIDTH, bottom);
  painter.lineTo(centerX - CELL_WIDTH, surface);
  for (let step = 0; step <= WAVE_STEPS; step++) {
    const x = centerX - CELL_WIDTH / 2 + (step / WAVE_STEPS) * CELL_WIDTH;
    painter.lineTo(x, surface + Math.sin(step * 0.62 + index * 1.7) * 4);
  }
  painter.lineTo(centerX + CELL_WIDTH, bottom);
  painter.fill();
}

function drawFact(painter: Painter, fact: Fact, index: number) {
  const centerX = LEFT + CELL_WIDTH / 2 + index * (CELL_WIDTH + CELL_GAP);
  painter.save();
  traceHexagon(painter, centerX, CELL_Y, CELL_RADIUS);
  painter.fillStyle = 'rgba(245,179,53,.1)';
  painter.fill();
  painter.clip();
  drawHoney(painter, centerX, fact.level, index);
  painter.restore();

  traceHexagon(painter, centerX, CELL_Y, CELL_RADIUS);
  painter.lineWidth = 5;
  painter.lineJoin = 'round';
  painter.strokeStyle = HONEY;
  painter.stroke();

  painter.textAlign = 'center';
  painter.shadowColor = `rgba(${DARK},.8)`;
  painter.shadowBlur = 10;
  painter.fillStyle = CREAM;
  fitFont(painter, fact.value, { maxWidth: CELL_WIDTH - 34, size: 50, weight: 750 });
  painter.fillText(fact.value, centerX, CELL_Y + 10);
  fitFont(painter, fact.label, { maxWidth: CELL_WIDTH - 26, size: 24, weight: 500, minSize: 18 });
  painter.fillText(fact.label, centerX, CELL_Y + 44);
  painter.shadowBlur = 0;
  painter.textAlign = 'left';
}

function drawFooter(painter: Painter, life: Card) {
  drawLogo(painter, LEFT + 3, 1262, 0.98);
  painter.textAlign = 'right';
  painter.fillStyle = 'rgba(255,244,217,.8)';
  painter.font = font(400, 28);
  const date = longDate(new Date(life.date * 1000));
  painter.fillText(`${t('lifeCard.life', { n: life.life })} · ${date}`, RIGHT, 1293);
}

export function drawCard(photo: HTMLCanvasElement, life: Card): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const painter = canvas.getContext('2d')!;
  painter.drawImage(photo, 0, 0, CARD_WIDTH, CARD_HEIGHT);
  drawShade(painter);
  drawTitles(painter, life);
  factsOf(life).forEach((fact, index) => {
    drawFact(painter, fact, index);
  });
  drawFooter(painter, life);
  return canvas;
}

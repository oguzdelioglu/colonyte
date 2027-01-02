// Draws the life card: the photo of the bee and a summary of its life.
import { clamp } from '../engine/math.ts';
import type { Card } from '../game/session.ts';
import { amount, causeOfDeath, distance, jobName, longDate, type MessageKey, t } from '../i18n/index.ts';
import {
  createCard,
  drawCell,
  drawCentred,
  drawFooter,
  drawTitles,
  LEFT,
  type Painter,
  widthOf,
} from './card-drawing.ts';

/** Value of Card.kind for a hornet. */
const HORNET = 1;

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

const CELL_RADIUS = 100;
const CELL_GAP = 12;
const CELL_Y = 1112;

function drawFact(painter: Painter, fact: Fact, index: number) {
  const cell = { x: 0, y: CELL_Y, radius: CELL_RADIUS };
  const width = widthOf(cell);
  cell.x = LEFT + width / 2 + index * (width + CELL_GAP);
  drawCell(painter, cell, fact.level, index);
  drawCentred(painter, fact.value, cell.x, CELL_Y + 10, { maxWidth: width - 34, size: 50, weight: 750 });
  drawCentred(painter, fact.label, cell.x, CELL_Y + 44, { maxWidth: width - 26, size: 24, weight: 500, minSize: 18 });
}

export function drawCard(photo: HTMLCanvasElement, life: Card): HTMLCanvasElement {
  const { canvas, painter } = createCard(photo);
  drawTitles(painter, life.name, lifetimeText(life), summaryText(life));
  for (const [index, fact] of factsOf(life).entries()) drawFact(painter, fact, index);
  const date = longDate(new Date(life.date * 1000));
  drawFooter(painter, `${t('lifeCard.life', { n: life.life })} · ${date}`);
  return canvas;
}

// The texts and drawings of the trailer, act by act.
import type { FormatName } from '../formats.ts';
import type { Tag } from '../recorder.ts';
import type { Language } from '../script.ts';
import * as texts from '../texts.ts';
import { CLICK_AT, COUNT_AT, DURATION, NAME_TAGS, SCENES } from '../timeline.ts';
import { type Board, COLORS, type Line } from './board.ts';
import { drawBrowser, drawFinger, drawPhone, drawPointer } from './devices.ts';
import { easeIn, easeInOut, easeOut, mix } from './easing.ts';

/** Days of the life of a bee in summer. */
const LIFE_DAYS = 42;
const FADE_SECONDS = 0.35;

export interface Material {
  /** Pictures of the filmed page, when a device shows it. */
  page: VideoFrame | ImageBitmap | null;
  /** Names of the players in the current picture. */
  tags: Tag[];
}

/** Buttons of the start screen (shares of the page). */
const START_BUTTON = { wide: [291 / 1280, 540 / 720], tall: [215 / 430, 548 / 764] } as const;

const linesFor = (board: Board, text: Record<'wide' | 'tall', Record<Language, string[]>>, size: number): Line[] =>
  text[board.format === 'wide' ? 'wide' : 'tall'][board.language].map((line) => ({ text: line, size }));

/** Places of the titles: beside the picture in the wide format, above it in the others. */
interface Place {
  x: number;
  y: number;
  align: 'left' | 'center';
  size: number;
  width: number;
}
const PLACES: Record<FormatName, Place> = {
  wide: { x: 120, y: 420, align: 'left', size: 128, width: 760 },
  tall: { x: 540, y: 330, align: 'center', size: 124, width: 940 },
  feed: { x: 540, y: 190, align: 'center', size: 112, width: 960 },
};

function question(board: Board) {
  const { x, y, align, size, width } = board.pick(PLACES);
  const [first, second, third] = linesFor(board, texts.QUESTION, size) as [Line, Line, Line];
  // the first picture is also the preview: the question has already begun
  const lines = [first, second, { ...third, delay: 0.95 }];
  board.title({ x, y, align, width, lines, from: 0, until: 3.35, ready: 2 });
}

function life(board: Board) {
  const { time } = board;
  if (time < SCENES.hatch || time >= SCENES.reveal) return;
  const stages = Object.keys(texts.LIFE) as (keyof typeof texts.LIFE)[];
  const index = stages.findLastIndex((name) => time >= SCENES[name]);
  const name = stages[index]!;
  const stage = texts.LIFE[name];
  const from = SCENES[name];
  const until = SCENES[stages[index + 1] ?? 'reveal'];
  const before = index ? texts.LIFE[stages[index - 1]!].day : 0;
  const day = Math.round(mix(before, stage.day, easeOut(board.passed(from, 0.35))));
  const place = board.pick({
    wide: { x: 124, y: 430, size: 66, verb: 236, letters: 178 },
    tall: { x: 0, y: 330, size: 62, verb: 236, letters: 190 },
    feed: { x: 0, y: 150, size: 54, verb: 196, letters: 158 },
  });
  const label = `${board.say(texts.DAY)} ${day}`;
  const work = board.say(stage.name);
  board.font(place.size * 0.62, 800, 0.01);
  const badgeWidth = place.size * 2 + board.context.measureText(work).width;
  const x = board.format === 'wide' ? place.x : (board.width - badgeWidth) / 2;
  board.layer(easeOut(board.passed(SCENES.hatch + 0.05, FADE_SECONDS)) * (1 - easeIn(board.passed(9.75, 0.2))), () =>
    board.dayBadge({ x, y: place.y, size: place.size, day, label, name: work, share: day / LIFE_DAYS }),
  );
  board.title({
    x: board.format === 'wide' ? place.x - 8 : board.width / 2,
    y: place.y + place.verb,
    align: board.format === 'wide' ? 'left' : 'center',
    width: board.pick({ wide: 720, tall: 940, feed: 960 }),
    lines: [{ text: board.say(stage.verb), size: place.letters, weight: 900, tracking: -0.02 }],
    from: from + 0.02,
    until: until + 0.12,
  });
}

/** The logotype with the line that says what the game is. */
function nameOfTheGame(board: Board, x: number, y: number, width: number, from: number) {
  const { context } = board;
  board.logo(x - width / 2, y, width, board.passed(from, 0.9));
  const share = board.passed(from + 0.55, 0.6);
  board.layer(share * 1.4, () => {
    const spread = mix(0.34, 0.19, easeOut(share));
    const text = board.say(texts.KIND);
    const parts = text.split('*').filter(Boolean);
    let size = width * 0.0735;
    board.font(size, 700, 0.19);
    const whole = context.measureText(parts.join('')).width - size * 0.19;
    size *= Math.min(1.04, width / whole);
    board.font(size, 700, spread);
    const written = context.measureText(parts.join('')).width - size * spread;
    let left = x - written / 2;
    board.shadow(22, 0.7);
    for (const [index, part] of parts.entries()) {
      context.fillStyle = index === 0 ? COLORS.pollen : COLORS.cream;
      context.fillText(part, left, y + width * 0.109 + size * 1.72);
      left += context.measureText(part).width;
    }
  });
}

function reveal(board: Board) {
  const { time } = board;
  if (time < SCENES.reveal || time >= SCENES.play) return;
  const place = board.pick({
    wide: { y: 205, width: 1060 },
    tall: { y: 360, width: 880 },
    feed: { y: 190, width: 900 },
  });
  board.layer(1 - easeIn(board.passed(SCENES.play - 0.3, 0.25)), () =>
    nameOfTheGame(board, board.width / 2, place.y, place.width, SCENES.reveal + 0.45),
  );
}

function device(board: Board, material: Material, from: number, until: number, zoom: number, focus: [number, number]) {
  const { page } = material;
  if (!page || board.time < from || board.time >= until) return null;
  const arrival = board.passed(from - 0.05, 0.55);
  if (board.format === 'wide')
    return drawBrowser(board, { picture: page, top: 46, width: 1410, zoom, focus, arrival }, texts.ADDRESS);
  const size = board.pick({
    wide: { top: 0, width: 0 },
    tall: { top: 420, width: 690 },
    feed: { top: 262, width: 540 },
  });
  return drawPhone(board, { picture: page, ...size, arrival }, texts.ADDRESS);
}

const CAPTION: Record<FormatName, { y: number; size: number }> = {
  wide: { y: 1014, size: 88 },
  tall: { y: 340, size: 92 },
  feed: { y: 180, size: 84 },
};

function caption(board: Board, text: typeof texts.BROWSER, from: number, until: number) {
  const { y, size } = board.pick(CAPTION);
  board.title({
    x: board.width / 2,
    y,
    align: 'center',
    width: board.width - 120,
    lines: linesFor(board, text, size),
    from,
    until,
  });
}

function play(board: Board, material: Material) {
  device(board, material, SCENES.play, SCENES.seasons, 1, [0.5, 0.5]);
  caption(board, texts.BROWSER, SCENES.play + 0.15, SCENES.seasons);
}

function seasons(board: Board) {
  const { time, context } = board;
  if (time < SCENES.seasons || time >= SCENES.dance) return;
  const { x, y, align, size, width } = board.pick(PLACES);
  const index = Math.min(3, Math.floor((time - SCENES.seasons) / 0.5));
  const season = texts.SEASONS[index]!;
  const from = SCENES.seasons + index * 0.5;
  const top = y + (board.format === 'wide' ? 70 : 0);
  board.layer(easeOut(board.passed(SCENES.seasons + 0.05, FADE_SECONDS)), () => {
    board.font(size * 0.42, 700, 0.2);
    const label = board.say(texts.SEASONS_LABEL);
    const written = context.measureText(label).width - size * 0.084;
    board.shadow(22, 0.65);
    context.fillStyle = COLORS.cream;
    context.fillText(label, align === 'left' ? x + 4 : x - written / 2, top);
  });
  const line = { text: board.say(season.name), size: size * 1.38, weight: 900, color: season.color };
  board.title({ x, y: top + size * 1.42, align, width, lines: [line], from, until: from + 0.62 });
  // a dot for every season
  for (let i = 0; i < 4; i++) {
    const gap = size * 0.44;
    const first = align === 'left' ? x + gap * 0.4 : x - gap * 1.5;
    board.hexagon(first + i * gap, top + size * 1.98, size * (i === index ? 0.15 : 0.1));
    context.fillStyle = i <= index ? texts.SEASONS[i]!.color : 'rgba(255,244,217,.4)';
    context.fill();
  }
}

function dance(board: Board) {
  const { x, y, align, size, width } = board.pick(PLACES);
  const lines = linesFor(board, texts.DANCE, size);
  board.title({ x, y, align, width, lines, from: SCENES.dance + 0.1, until: SCENES.players - 0.05 });
}

function players(board: Board, { tags }: Material) {
  const { time, width, height } = board;
  if (time < SCENES.players || time >= SCENES.mantis) return;
  const leaving = easeIn(board.passed(SCENES.mantis - 0.2, 0.18));
  // the nearest players get their names last and in front
  const seen = tags
    .map(([name, x, y, distance]) => ({ name, x: x * width, y: y * height, distance }))
    .sort((a, b) => b.distance - a.distance);
  const size = board.pick({ wide: 38, tall: 40, feed: 38 });
  const place = board.pick({
    wide: { y: 178, size: 100, width: 1660 },
    tall: { y: 330, size: 112, width: 940 },
    feed: { y: 170, size: 100, width: 960 },
  });
  const endOf = (lines: Line[]) => place.y + ((lines.length - 1) * 1.14 + 0.22) * place.size;
  const [first, second] = [texts.PLAYERS, texts.WORLD].map((text) => linesFor(board, text, place.size));
  const titleEnd = mix(endOf(first!), endOf(second!), easeInOut(board.passed(COUNT_AT, 0.4)));
  for (const { name, x, y, distance } of seen) {
    const order = tags.findIndex((tag) => tag[0] === name);
    const share = board.passed(NAME_TAGS.first + order * NAME_TAGS.every, 0.45);
    const written = size * Math.min(1.35, Math.max(0.8, 9 / distance));
    // the names make room for the title
    const room = (y - written * 2.4 - titleEnd) / 24;
    board.layer(Math.min(1, room) * (1 - leaving), () => board.nameTag(name, x, y, written, share));
  }
  const middle = { x: width / 2, align: 'center' as const, y: place.y, width: place.width };
  board.title({ ...middle, lines: first!, from: SCENES.players + 0.2, until: COUNT_AT });
  const count = Math.round(mix(12, texts.PLAYER_LIMIT, easeOut(board.passed(COUNT_AT + 0.05, 0.9))));
  const lines = second!.map((line) => ({ ...line, text: line.text.replace('#', String(count)) }));
  board.title({ ...middle, lines, from: COUNT_AT, until: SCENES.mantis });
}

function dangers(board: Board) {
  const { time, context } = board;
  if (time < SCENES.mantis || time >= SCENES.siege) return;
  const names = ['mantis', 'frog', 'dragonfly', 'web'] as const;
  const name = names.findLast((creature) => time >= SCENES[creature])!;
  const place = board.pick({
    wide: { x: 110, y: 190, size: 138, align: 'left' as const },
    tall: { x: 540, y: 330, size: 150, align: 'center' as const },
    feed: { x: 540, y: 170, size: 126, align: 'center' as const },
  });
  const { x, y, align, size } = place;
  const lines = [{ text: board.say(texts.SURVIVE), size, weight: 900 }];
  board.title({ x, y, align, lines, from: SCENES.mantis + 0.05, until: SCENES.siege, width: 940 });
  // which creature it is
  const share = easeOut(board.passed(SCENES[name] + 0.04, 0.3));
  const label = board.say(texts.CREATURES[name]);
  board.layer(share, () => {
    board.font(size * 0.3, 800, 0.16);
    const written = context.measureText(label).width - size * 0.048;
    const [padX, tall] = [size * 0.24, size * 0.54];
    const left = align === 'left' ? x + 6 : x - written / 2 - padX;
    const top = y + size * 0.3;
    context.save();
    context.beginPath();
    context.rect(left - 10, top - 10, (written + padX * 2 + 20) * share, tall + 20);
    context.clip();
    context.beginPath();
    context.roundRect(left, top, written + padX * 2, tall, tall * 0.24);
    context.fillStyle = COLORS.honey;
    context.fill();
    context.fillStyle = COLORS.ink;
    context.fillText(label, left + padX, top + tall * 0.7);
    context.restore();
  });
}

function battle(board: Board) {
  const { x, y, align, size, width } = board.pick(PLACES);
  const middle = { x, align, width };
  const isWide = board.format === 'wide';
  // the hornet needs the space
  const besieged = board.pick({
    wide: { x: 80, y, size: size * 0.9 },
    tall: { x, y, size },
    feed: { x, y: y - 40, size: size * 0.84 },
  });
  const siege = linesFor(board, texts.SIEGE, besieged.size);
  const at = { ...middle, x: besieged.x, y: besieged.y };
  board.title({ ...at, lines: siege, from: SCENES.siege + 0.08, until: SCENES.ball });
  const ball = linesFor(board, texts.BALL, size);
  board.title({ ...middle, y: y + (isWide ? 60 : 0), lines: ball, from: SCENES.ball + 0.08, until: SCENES.hornet });
  const hornet = linesFor(board, texts.HORNET, size);
  board.title({ ...middle, y: y + (isWide ? 40 : 0), lines: hornet, from: SCENES.hornet + 0.08, until: 33.85 });
}

function start(board: Board, material: Material) {
  const { start: from, end: until } = SCENES;
  const zoom = mix(1, 1.42, easeInOut(board.passed(from + 0.25, 1)));
  const page = device(board, material, from, until + 0.12, zoom, [0.3, 0.53]);
  caption(board, texts.START, from + 0.15, until);
  if (!page) return;
  const isWide = board.format === 'wide';
  const [x, y] = isWide ? START_BUTTON.wide : START_BUTTON.tall;
  const button = page(x + (isWide ? 0.045 : 0), y + (isWide ? 0.012 : 0));
  if (isWide) drawPointer(board, [1500, 860], button, CLICK_AT - 0.1, CLICK_AT);
  else drawFinger(board, button, CLICK_AT);
}

function endCard(board: Board) {
  const { time, context } = board;
  const from = SCENES.end;
  if (time < from) return;
  const place = board.pick({
    wide: { x: 520, y: 220, logo: 800, size: 104, button: 74, small: 40 },
    tall: { x: 540, y: 1020, logo: 820, size: 80, button: 72, small: 42 },
    feed: { x: 540, y: 760, logo: 760, size: 72, button: 64, small: 38 },
  });
  const isWide = board.format === 'wide';
  const left = place.x - place.logo / 2;
  nameOfTheGame(board, place.x, place.y, place.logo, from + 0.1);
  const lines = linesFor(board, texts.INVITATION, place.size);
  const y = place.y + place.logo * 0.2 + place.size * (isWide ? 1.7 : 1.5);
  const align = isWide ? ('left' as const) : ('center' as const);
  board.title({
    x: isWide ? left : place.x,
    y,
    align,
    lines,
    from: from + 1,
    until: DURATION + 1,
    width: place.logo + 60,
  });
  const below = y + (lines.length - 1) * place.size * 1.14 + place.button * 1.75;
  const width = board.addressButtonWidth(place.button, texts.ADDRESS);
  const shine = easeInOut(((time - from - 2.2) % 2) / 0.9 > 1 ? 1 : Math.max(0, (time - from - 2.2) % 2) / 0.9);
  const x = isWide ? left : place.x - width / 2;
  board.addressButton(x, below, place.button, texts.ADDRESS, board.passed(from + 1.75, 0.7), shine);
  board.layer(easeOut(board.passed(from + 2.3, 0.5)), () => {
    board.font(place.small, 600, 0.01);
    const text = board.say(texts.CONDITIONS);
    board.shadow(18, 0.7);
    context.fillStyle = COLORS.cream;
    const written = context.measureText(text).width;
    context.fillText(text, isWide ? left + 4 : place.x - written / 2, below + place.button * 1.05 + place.small * 1.35);
  });
}

export function drawActs(board: Board, material: Material) {
  question(board);
  life(board);
  reveal(board);
  play(board, material);
  seasons(board);
  dance(board);
  players(board, material);
  dangers(board);
  battle(board);
  start(board, material);
  endCard(board);
}

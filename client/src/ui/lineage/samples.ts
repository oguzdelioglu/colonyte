// The samples of what a player can wear, drawn with the shapes and colours that the shaders use.
import type { LookPlace } from '../../../../shared/lineage.ts';
import { FLOWER_SHAPES, type FlowerShape, lookColor, PETAL_ROOT } from '../../bee/looks.ts';

/** A sample is so wide and high, and a flower with a radius of 1 so large in it. */
const SIZE = 48;
const FLOWER_SCALE = 20.5;
/** Points on one side of a petal. */
const PETAL_STEPS = 9;
/** Tips and notches at the end of a petal with teeth: position from edge to edge, and how far out. */
const TEETH = [
  [-1, 0.1],
  [-0.5, -0.1],
  [0, 0.14],
  [0.5, -0.1],
  [1, 0.1],
] as const;

const WING = 'M5 39C10 24 26 8 41 9.500c5 .6 4.500 10.500-3.500 17C28.500 34 16 39 5 39Z';
const VEINS = 'M5 39C17 29 29 18 43 14M5 39C18 34 30 28 39 24M19 27.500l7.500 6M29 19.500l6.500 7.500';

/** The grains of a trail from the bee backwards: x, y and radius. */
const GRAINS = [
  [39.5, 10.5, 5],
  [29, 13, 3.9],
  [26.5, 23, 3.3],
  [17, 24.5, 2.8],
  [16, 33.5, 2.2],
  [8.5, 35.5, 1.7],
  [7, 42, 1.2],
] as const;
/** The last trail is made of stars. */
const STARS = 5;

type Point = readonly [number, number];

const wrap = (content: string) => `<svg viewBox="0 0 ${SIZE} ${SIZE}" aria-hidden="true">${content}</svg>`;
const round = (value: number) => Number(value.toFixed(1));
const outline = (points: Point[]) => `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}Z`;

/** Half width of a petal and its distance from the middle. `along` goes from 0 at the middle to 1 at the tip. */
function petalAt({ length, width, belly, tip, rise, fringe, heart }: FlowerShape, along: number): Point {
  const leaf = Math.max(0, Math.sin(Math.PI * along ** belly)) ** tip;
  const trumpet = 0.2 + 0.8 * along;
  return [width * (leaf + (trumpet - leaf) * fringe), heart * PETAL_ROOT + along * length * Math.cos(rise)];
}

/** A petal that points upwards, or the part of it between two places. */
function petalPath(shape: FlowerShape, from = 0, to = 1): string {
  const edge = Array.from({ length: PETAL_STEPS + 1 }, (_, step) =>
    petalAt(shape, from + ((to - from) * step) / PETAL_STEPS),
  );
  const [endWidth, end] = edge.at(-1)!;
  const teeth = shape.fringe && to === 1 ? TEETH.map(([side, out]): Point => [side * endWidth, end + out]) : [];
  const points: Point[] = [
    ...edge.map(([width, distance]): Point => [-width, distance]),
    ...teeth,
    ...edge.reverse().map(([width, distance]): Point => [width, distance]),
  ];
  return outline(points.map(([x, y]) => [x * FLOWER_SCALE, -y * FLOWER_SCALE]));
}

function drawFlower(choice: number): string {
  const shape = FLOWER_SHAPES[choice - 1]!;
  const { petals, mark, heart } = shape;
  const petal = `<path class="a" d="${petalPath(shape)}"/>`;
  const marked = `<path class="b" d="${mark < 0 ? petalPath(shape, 1 + mark) : petalPath(shape, 0, mark)}"/>`;
  const around = Array.from(
    { length: petals },
    (_, index) => `<g transform="rotate(${round((360 / petals) * index)})">${petal}${marked}</g>`,
  );
  const middle = `<circle class="b" r="${round(heart * FLOWER_SCALE)}"/>`;
  return wrap(`<g transform="translate(${SIZE / 2} ${SIZE / 2})">${around.join('')}${middle}</g>`);
}

/** Two colours that run into each other. Every picture has its own, because one in a closed window would not be found. */
let gradients = 0;
function drawWing(main: string, second: string): string {
  const id = `wing-${gradients++}`;
  const stops = `<stop stop-color="${main}"/><stop offset="1" stop-color="${second}"/>`;
  const gradient = `<linearGradient id="${id}" x1=".1" y1="1" x2=".9" y2="0">${stops}</linearGradient>`;
  return wrap(`<defs>${gradient}</defs><path fill="url(#${id})" d="${WING}"/><path class="v" d="${VEINS}"/>`);
}

const starPath = (x: number, y: number, radius: number) =>
  outline(
    Array.from({ length: 8 }, (_, corner): Point => {
      const distance = radius * (corner % 2 ? 0.34 : 1.5);
      const angle = (corner * Math.PI) / 4;
      return [x + Math.sin(angle) * distance, y - Math.cos(angle) * distance];
    }),
  );

function drawTrail(choice: number): string {
  const grains = GRAINS.map(([x, y, radius], index) => {
    const color = index % 2 ? 'b' : 'a';
    if (choice === STARS) return `<path class="${color}" d="${starPath(x, y, radius)}"/>`;
    return `<circle class="${color}" cx="${x}" cy="${y}" r="${radius}"/>`;
  });
  return wrap(grains.join(''));
}

/** The picture of a choice, 1 for the first one. Emblems are symbols and not drawn here. */
export function drawSample(place: Exclude<LookPlace, 'crest'>, choice: number): string {
  const { main, second } = lookColor(place, choice)!;
  switch (place) {
    case 'shimmer':
      return drawWing(main, second);
    case 'flower':
      return drawFlower(choice);
    case 'trail':
      return drawTrail(choice);
  }
}

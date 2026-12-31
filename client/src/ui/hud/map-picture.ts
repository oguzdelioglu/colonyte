// The ground of the maps: the meadow seen from above, painted once from the world itself. North is up.
import { WORLD_HALF } from '../../../../shared/constants.ts';
import { bearing } from '../../../../shared/seasons.ts';
import { AREAS } from '../../../../shared/wild.ts';
import { FLOWERS, type World } from '../../../../shared/world.ts';
import { clamp, smooth } from '../../engine/math.ts';
import { ICON_PATHS, type IconName } from '../dom.ts';

/** Side of the picture in pixels, and pixels per centimetre. */
export const MAP_SIZE = 1600;
export const MAP_SCALE = MAP_SIZE / (2 * WORLD_HALF);
/** Side of the square in which the symbols are drawn. */
const ICON_SIZE = 24;

/** The hills are shaded on a coarser grid. */
const SHADING_SIZE = 200;
const SLOPE_STEP = 12;
const SLOPE_CONTRAST = 1.1;
/** The ground rises steeply behind the meadow; shaded like the hills this would look like a picture frame. */
const RIM_START = WORLD_HALF * 0.8;
const RIM_END = WORLD_HALF * 0.88;
const RIM_BRIGHTNESS = 0.72;
const GRASS_COLOR = [74, 96, 40] as const;
const WATER_COLOR = [47, 100, 116] as const;

/** Every zone is tinted with the colour of its flowers; the forest is darker. */
const ZONE_TINTS: readonly (string | null)[] = [
  'rgb(214 196 204 / .3)',
  'rgb(142 112 214 / .42)',
  'rgb(222 74 46 / .34)',
  'rgb(246 190 40 / .4)',
  'rgb(246 240 214 / .3)',
  'rgb(196 164 118 / .42)',
  null,
  'rgb(20 40 14 / .5)',
];
const FLOWER_DOT = 3.4;
const LARGE_FLOWER_DOT = 6;
const LARGE_FLOWER_RADIUS = 4;

/** Position on the picture. */
export const toMap = (coordinate: number) => (coordinate + WORLD_HALF) * MAP_SCALE;

function paintGround(world: World): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SHADING_SIZE;
  canvas.height = SHADING_SIZE;
  const painter = canvas.getContext('2d')!;
  const image = painter.createImageData(SHADING_SIZE, SHADING_SIZE);
  const step = (2 * WORLD_HALF) / SHADING_SIZE;
  for (let row = 0; row < SHADING_SIZE; row++) {
    for (let column = 0; column < SHADING_SIZE; column++) {
      const x = (column + 0.5) * step - WORLD_HALF;
      const z = (row + 0.5) * step - WORLD_HALF;
      const height = world.height(x, z);
      // light from the north-west, as on printed maps
      const slope = (world.height(x + SLOPE_STEP, z + SLOPE_STEP) - height) / SLOPE_STEP;
      const hillLight = clamp(1 - slope * SLOPE_CONTRAST, 0.6, 1.45);
      const rim = smooth(RIM_START, RIM_END, Math.max(Math.abs(x), Math.abs(z)));
      const light = hillLight + (RIM_BRIGHTNESS - hillLight) * rim;
      const isWater = world.water(x, z) > height;
      const color = isWater ? WATER_COLOR : GRASS_COLOR;
      const brightness = isWater ? 1 : light;
      const index = (row * SHADING_SIZE + column) * 4;
      for (let channel = 0; channel < 3; channel++) image.data[index + channel] = color[channel]! * brightness;
      image.data[index + 3] = 255;
    }
  }
  painter.putImageData(image, 0, 0);
  return canvas;
}

function paintZones(painter: CanvasRenderingContext2D) {
  ZONE_TINTS.forEach((tint, zone) => {
    if (!tint) return;
    const area = AREAS[zone]!;
    const x = toMap(area.x);
    const y = toMap(area.z);
    const radius = area.r * MAP_SCALE;
    const gradient = painter.createRadialGradient(x, y, radius * 0.3, x, y, radius * 1.05);
    gradient.addColorStop(0, tint);
    gradient.addColorStop(1, tint.replace(/\/ [\d.]+/, '/ 0'));
    painter.fillStyle = gradient;
    painter.fillRect(x - radius * 1.1, y - radius * 1.1, radius * 2.2, radius * 2.2);
  });
}

function paintFlowers(painter: CanvasRenderingContext2D, world: World) {
  FLOWERS.forEach((species, index) => {
    painter.fillStyle = `rgb(${species.color.map((value) => Math.round(255 * clamp(value) ** 0.6)).join(' ')} / .85)`;
    for (const flower of world.flowers) {
      if (flower.species !== index) continue;
      const size = flower.radius > LARGE_FLOWER_RADIUS ? LARGE_FLOWER_DOT : FLOWER_DOT;
      painter.fillRect(toMap(flower.x) - size / 2, toMap(flower.z) - size / 2, size, size);
    }
  });
}

function paintTrees(painter: CanvasRenderingContext2D, world: World) {
  for (const { x, z, pine } of world.trees) {
    const radius = pine ? 17 : 26;
    painter.beginPath();
    painter.arc(toMap(x), toMap(z), radius, 0, Math.PI * 2);
    painter.fillStyle = pine ? 'rgb(30 58 30 / .82)' : 'rgb(52 82 30 / .82)';
    painter.fill();
    painter.strokeStyle = 'rgb(14 26 10 / .5)';
    painter.lineWidth = 2;
    painter.stroke();
  }
}

let picture: HTMLCanvasElement | null = null;

/** The painted ground. The world never changes, so it is painted only once. */
export function mapPicture(world: World): HTMLCanvasElement {
  if (picture) return picture;
  picture = document.createElement('canvas');
  picture.width = MAP_SIZE;
  picture.height = MAP_SIZE;
  const painter = picture.getContext('2d')!;
  painter.imageSmoothingQuality = 'high';
  painter.drawImage(paintGround(world), 0, 0, MAP_SIZE, MAP_SIZE);
  paintZones(painter);
  paintFlowers(painter, world);
  paintTrees(painter, world);
  return picture;
}

const symbolPaths = new Map<IconName, Path2D>();

/** A symbol on a dark hexagon, so that it can be read on any ground. */
export function drawPin(
  painter: CanvasRenderingContext2D,
  x: number,
  y: number,
  name: IconName,
  color: string,
  size: number,
) {
  let path = symbolPaths.get(name);
  if (!path) {
    path = new Path2D(ICON_PATHS[name]);
    symbolPaths.set(name, path);
  }
  const radius = size * 0.78;
  painter.beginPath();
  for (let corner = 0; corner < 6; corner++) {
    const angle = (corner * Math.PI) / 3 + Math.PI / 6;
    painter.lineTo(x + Math.cos(angle) * radius, y + Math.sin(angle) * radius);
  }
  painter.closePath();
  painter.fillStyle = 'rgb(28 19 6 / .88)';
  painter.fill();
  painter.strokeStyle = color;
  painter.lineWidth = 1.4;
  painter.stroke();
  const scale = size / ICON_SIZE;
  painter.save();
  painter.translate(x - size / 2, y - size / 2);
  painter.scale(scale, scale);
  painter.fillStyle = color;
  painter.fill(path, 'evenodd');
  painter.restore();
}

/** The player: an arrow in the direction of the view. */
export function drawPlayer(painter: CanvasRenderingContext2D, x: number, y: number, yaw: number, size: number) {
  painter.save();
  painter.translate(x, y);
  painter.rotate(bearing(-Math.sin(yaw), -Math.cos(yaw)));
  painter.beginPath();
  painter.moveTo(0, -size);
  painter.lineTo(size * 0.72, size * 0.8);
  painter.lineTo(0, size * 0.38);
  painter.lineTo(-size * 0.72, size * 0.8);
  painter.closePath();
  painter.fillStyle = '#fff4d9';
  painter.strokeStyle = 'rgb(28 19 6 / .9)';
  painter.lineWidth = 2;
  painter.lineJoin = 'round';
  painter.stroke();
  painter.fill();
  painter.restore();
}

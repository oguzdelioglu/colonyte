// Finds the place of a world point on the screen: on the point itself when it is in the picture, otherwise at the edge
// with an arrow. Markers never go under the cards, gauges and buttons of the interface.
import type { GameClient } from '../game/game.ts';

/** Left, top, right, bottom. */
export type Box = [number, number, number, number];
type Point = [x: number, y: number];

/** The part of the screen that markers can use. */
export interface Area {
  w: number;
  h: number;
  /** Margin on the left and on the right. */
  marginX: number;
  /** Margin at the top. */
  marginTop: number;
  /** Margin at the bottom. */
  marginBottom: number;
  phone: boolean;
  /** Markers already placed at the edge in this frame, so that the next ones keep their distance. */
  placed: Point[];
  /** Places that the interface covers. */
  covered: Box[];
}

export interface ScreenSpot {
  x: number;
  y: number;
  /** Direction of the arrow, or null when the point itself is visible. */
  arrowAngle: number | null;
}

/** Whether a point that is out of sight gets a marker at the edge: never, while there is room for it, or in any case. */
export type AtEdge = 'never' | 'withRoom' | 'always';

/** Half the width of a marker, in pixels. */
const HALF_WIDTH = 32;
const PHONE_WIDTH = 600;
const FLAT_HEIGHT = 500;
const FLAT_MARGINS = { L: 48, T: 84, B: 64 };
const WIDE_MARGINS = { L: 70, T: 120, B: 130 };
/** On upright phones the interface takes these shares of the height at the top and at the bottom. */
const PHONE_TOP = 0.35;
const PHONE_BOTTOM = 0.28;

function marginsFor(isPhone: boolean, height: number) {
  if (isPhone) return { L: 48, T: height * PHONE_TOP, B: height * PHONE_BOTTOM };
  return height < FLAT_HEIGHT ? FLAT_MARGINS : WIDE_MARGINS;
}

/** `safeMargin`: what the camera or round corners take from the sides of the screen. */
export function area(game: GameClient, covered: Box[] = [], safeMargin = 0): Area {
  const { w, h } = game.view;
  const phone = w < PHONE_WIDTH;
  const { L, T: marginTop, B: marginBottom } = marginsFor(phone, h);
  const marginX = Math.max(L, safeMargin + HALF_WIDTH);
  return { w, h, marginX, marginTop, marginBottom, phone, placed: [], covered };
}

/** A marker is anchored at its lower end: symbol and text need this much space above it. */
const SPACE_ABOVE = 90;
const SPACE_BELOW = 6;
/** Distance that markers at the edge keep from each other. */
const SPACING_X = 56;
const SPACING_Y = 78;
/** Points around a place that is taken: rings with growing radius. This is the distance from point to point in pixels. */
const POINT_DISTANCE = 22;
const RINGS = 17;

const isUnder = (box: Box, x: number, y: number) =>
  x > box[0] - HALF_WIDTH && x < box[2] + HALF_WIDTH && y > box[1] - SPACE_BELOW && y < box[3] + SPACE_ABOVE;

/** What a name above a bee needs around its anchor, which is the middle of its lower edge. */
const NAME_HALF_WIDTH = 22;
const NAME_HEIGHT = 14;

/** Whether a name at this place would lie over a part of the interface. */
export const hidesName = (covered: Box[], x: number, y: number) =>
  covered.some(
    ([left, top, right, bottom]) =>
      x > left - NAME_HALF_WIDTH && x < right + NAME_HALF_WIDTH && y > top && y < bottom + NAME_HEIGHT,
  );

const isOnScreen = ({ w, h, marginX }: Area, x: number, y: number) =>
  x >= marginX && x <= w - marginX && y > 60 && y < h - 30;

const isUncovered = (area: Area, x: number, y: number) => !area.covered.some((box) => isUnder(box, x, y));

const isFree = (area: Area, x: number, y: number) =>
  isUncovered(area, x, y) &&
  !area.placed.some((other) => Math.abs(other[0] - x) < SPACING_X && Math.abs(other[1] - y) < SPACING_Y);

/** The nearest point that passes the check, or null. */
function findPoint(area: Area, x: number, y: number, isGood: typeof isFree): Point | null {
  if (isGood(area, x, y)) return [x, y];
  for (let ring = 1; ring <= RINGS; ring++) {
    const points = Math.ceil(ring * Math.PI * 2);
    for (let point = 0; point < points; point++) {
      const angle = (point / points) * Math.PI * 2;
      const nearX = x + Math.cos(angle) * ring * POINT_DISTANCE;
      const nearY = y + Math.sin(angle) * ring * POINT_DISTANCE;
      if (isOnScreen(area, nearX, nearY) && isGood(area, nearX, nearY)) return [nearX, nearY];
    }
  }
  return null;
}

/**
 * The nearest point where a marker lies neither under the interface nor over another marker. When the screen is full
 * only markers that are shown in any case get a place, over others.
 */
export function findFreePoint(area: Area, x: number, y: number, atEdge: AtEdge): Point | null {
  const free = findPoint(area, x, y, isFree);
  if (free || atEdge !== 'always') return free;
  return findPoint(area, x, y, isUncovered) ?? [x, y];
}

/** Whether an arrow crosses what stands above the symbol. */
export const pointsUp = (arrowAngle: number | null) => arrowAngle !== null && Math.sin(arrowAngle) < -0.5;

/** Whether an arrow crosses what stands below the symbol. */
export const pointsDown = (arrowAngle: number | null) => arrowAngle !== null && Math.sin(arrowAngle) > 0.5;

/** Reused in every call: direction from the middle of the screen to a point outside the picture. Its y points down. */
const direction = { x: 0, y: 0 };

function aimAt(game: GameClient, x: number, y: number, z: number) {
  const { pos: camera, view } = game.cam.cam;
  const dx = x - camera.x;
  const dy = y - camera.y;
  const dz = z - camera.z;
  const viewX = view[0]! * dx + view[4]! * dy + view[8]! * dz;
  const viewY = view[1]! * dx + view[5]! * dy + view[9]! * dz;
  const length = Math.hypot(viewX, viewY) || 1;
  direction.x = viewX / length;
  direction.y = -viewY / length;
}

/** Where the marker of a point in the world belongs, or null when it has no place. */
export function place(
  game: GameClient,
  area: Area,
  x: number,
  y: number,
  z: number,
  atEdge: AtEdge,
): ScreenSpot | null {
  const seen = game.project(x, y, z);
  const isOutside =
    !seen ||
    seen[0] < area.marginX ||
    seen[0] > area.w - area.marginX ||
    seen[1] < area.marginTop ||
    seen[1] > area.h - area.marginBottom;
  const isCovered = !isOutside && area.covered.some((box) => isUnder(box, seen[0], seen[1]));
  if (!isOutside && !isCovered) return { x: seen[0], y: seen[1], arrowAngle: null };
  if (atEdge === 'never') return null;

  if (isCovered) {
    const free = findFreePoint(area, seen[0], seen[1], atEdge);
    if (!free) return null;
    area.placed.push(free);
    return { x: free[0], y: free[1], arrowAngle: Math.atan2(seen[1] - free[1], seen[0] - free[0]) };
  }

  aimAt(game, x, y, z);
  const halfWidth = area.w / 2 - area.marginX;
  const halfHeight = (area.h - area.marginBottom - area.marginTop) / 2;
  const reach = 1 / Math.max(Math.abs(direction.x) / halfWidth, Math.abs(direction.y) / Math.max(40, halfHeight));
  const free = findFreePoint(
    area,
    area.w / 2 + direction.x * reach,
    (area.marginTop + area.h - area.marginBottom) / 2 + direction.y * reach + 16,
    atEdge,
  );
  if (!free) return null;
  area.placed.push(free);
  return { x: free[0], y: free[1], arrowAngle: Math.atan2(direction.y, direction.x) };
}

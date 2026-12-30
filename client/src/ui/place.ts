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
  L: number;
  /** Margin at the top. */
  T: number;
  /** Margin at the bottom. */
  B: number;
  phone: boolean;
  /** Markers already placed at the edge in this frame, so that the next ones keep their distance. */
  put: Point[];
  /** Places that the interface covers. */
  no: Box[];
}

export interface Spot2 {
  x: number;
  y: number;
  /** Direction of the arrow, or null when the point itself is visible. */
  ang: number | null;
}

const PHONE_WIDTH = 600;
const FLAT_HEIGHT = 500;
const PHONE_MARGINS = { L: 34, T: 210, B: 300 };
const FLAT_MARGINS = { L: 44, T: 84, B: 64 };
const WIDE_MARGINS = { L: 70, T: 120, B: 130 };

function marginsFor(isPhone: boolean, height: number) {
  if (isPhone) return PHONE_MARGINS;
  return height < FLAT_HEIGHT ? FLAT_MARGINS : WIDE_MARGINS;
}

export function area(game: GameClient, covered: Box[] = []): Area {
  const { w, h } = game.view;
  const phone = w < PHONE_WIDTH;
  const { L, T, B } = marginsFor(phone, h);
  return { w, h, L, T, B, phone, put: [], no: covered };
}

/** Half the width of a marker, in pixels. */
const HALF_WIDTH = 32;
/** A marker is anchored at its lower end: symbol and text need this much space above it. */
const SPACE_ABOVE = 82;
const SPACE_BELOW = 6;
/** Distance that markers at the edge keep from each other. */
const SPACING_X = 56;
const SPACING_Y = 75;
/** Added to the way out of a box that ends in another box. */
const BLOCKED_EXIT_PENALTY = 400;
const MAX_ATTEMPTS = 5;

const isUnder = (box: Box, x: number, y: number) =>
  x > box[0] - HALF_WIDTH && x < box[2] + HALF_WIDTH && y > box[1] - SPACE_BELOW && y < box[3] + SPACE_ABOVE;

const isOnScreen = ({ w, h }: Area, [x, y]: Point) => !(x < 30 || x > w - 30 || y < 44 || y > h - 34);

/** The shortest way out of a box that stays on the screen. */
function exitFrom(box: Box, area: Area, x: number, y: number): Point | null {
  const exits: Point[] = [
    [box[2] + HALF_WIDTH, y],
    [box[0] - HALF_WIDTH, y],
    [x, box[3] + SPACE_ABOVE],
    [x, box[1] - SPACE_BELOW],
  ];
  let best: Point | null = null;
  let bestCost = 1e9;
  for (const exit of exits) {
    if (!isOnScreen(area, exit)) continue;
    const isBlocked = area.no.some((other) => other !== box && isUnder(other, exit[0], exit[1]));
    const cost = Math.hypot(exit[0] - x, exit[1] - y) + (isBlocked ? BLOCKED_EXIT_PENALTY : 0);
    if (cost < bestCost) {
      bestCost = cost;
      best = exit;
    }
  }
  return best;
}

/** Moves a marker at the edge away from the interface and from the markers placed before it. */
function findFreePoint(area: Area, startX: number, startY: number): Point {
  let x = startX;
  let y = startY;
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    let moved = false;
    for (const box of area.no) {
      if (!isUnder(box, x, y)) continue;
      const exit = exitFrom(box, area, x, y);
      if (exit) {
        [x, y] = exit;
        moved = true;
      }
    }
    for (const other of area.put) {
      if (Math.abs(other[0] - x) < SPACING_X && Math.abs(other[1] - y) < SPACING_Y) {
        y = other[1] + (other[1] > area.h / 2 ? -(SPACING_Y + 1) : SPACING_Y + 1);
        moved = true;
      }
    }
    if (!moved) break;
  }
  return [x, y];
}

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

/** `keep`: the marker moves to the edge instead of disappearing. */
export function place(game: GameClient, area: Area, x: number, y: number, z: number, keep: boolean): Spot2 | null {
  const seen = game.project(x, y, z);
  const isOutside =
    !seen || seen[0] < area.L || seen[0] > area.w - area.L || seen[1] < area.T || seen[1] > area.h - area.B;
  const isCovered = !isOutside && area.no.some((box) => isUnder(box, seen[0], seen[1]));
  if (!isOutside && !isCovered) return { x: seen[0], y: seen[1], ang: null };
  if (!keep) return null;

  if (isCovered) {
    const free = findFreePoint(area, seen[0], seen[1]);
    area.put.push(free);
    return { x: free[0], y: free[1], ang: Math.atan2(seen[1] - free[1], seen[0] - free[0]) };
  }

  aimAt(game, x, y, z);
  const halfWidth = area.w / 2 - area.L;
  const halfHeight = (area.h - area.B - area.T) / 2;
  const reach = 1 / Math.max(Math.abs(direction.x) / halfWidth, Math.abs(direction.y) / Math.max(40, halfHeight));
  const free = findFreePoint(
    area,
    area.w / 2 + direction.x * reach,
    (area.T + area.h - area.B) / 2 + direction.y * reach + 16,
  );
  area.put.push(free);
  return { x: free[0], y: free[1], ang: Math.atan2(direction.y, direction.x) };
}

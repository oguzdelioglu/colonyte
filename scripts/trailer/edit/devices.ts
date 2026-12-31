// The game on a screen: a browser window and a phone, with a pointer and a finger.
import type { Board } from './board.ts';
import { COLORS } from './board.ts';
import { easeInOut, easeOut, mix } from './easing.ts';

export interface Screen {
  picture: VideoFrame | ImageBitmap;
  /** Upper edge and width of the device; it stands in the middle. */
  top: number;
  width: number;
  /** Zoom into the page, and the point (0..1) that moves to the middle. */
  zoom?: number;
  focus?: [number, number];
  /** 0..1: the device flies in from below. */
  arrival: number;
}

/** Where a point of the page (0..1) is on the board. */
export type PageToBoard = (x: number, y: number) => [number, number];

const sizeOf = (picture: VideoFrame | ImageBitmap) =>
  'displayWidth' in picture ? [picture.displayWidth, picture.displayHeight] : [picture.width, picture.height];

/** Draws the page into a rectangle, magnified around the focus. */
function drawPage(board: Board, screen: Screen, x: number, y: number, width: number, height: number): PageToBoard {
  const { context } = board;
  const { picture, zoom = 1, focus = [0.5, 0.5] } = screen;
  const [pageWidth, pageHeight] = sizeOf(picture) as [number, number];
  const share = 1 / zoom;
  const left = Math.min(1 - share, Math.max(0, focus[0] - share / 2));
  const top = Math.min(1 - share, Math.max(0, focus[1] - share / 2));
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = 'high';
  const source = [left * pageWidth, top * pageHeight, share * pageWidth, share * pageHeight] as const;
  context.drawImage(picture, ...source, x, y, width, height);
  return (pageX, pageY) => [x + ((pageX - left) / share) * width, y + ((pageY - top) / share) * height];
}

function addressField(board: Board, address: string, x: number, y: number, width: number, height: number) {
  const { context } = board;
  context.beginPath();
  context.roundRect(x, y, width, height, height / 2);
  context.fillStyle = 'rgba(255,244,217,.1)';
  context.fill();
  const size = height * 0.52;
  board.font(size, 600, 0.01);
  const textWidth = context.measureText(address).width;
  const left = x + (width - textWidth - size * 1.1) / 2;
  const middle = y + height / 2;
  // a lock
  context.strokeStyle = 'rgba(255,244,217,.65)';
  context.fillStyle = 'rgba(255,244,217,.65)';
  context.lineWidth = size * 0.11;
  context.beginPath();
  context.arc(left + size * 0.33, middle - size * 0.12, size * 0.2, Math.PI, 0);
  context.stroke();
  context.beginPath();
  context.roundRect(left, middle - size * 0.1, size * 0.66, size * 0.5, size * 0.1);
  context.fill();
  context.fillStyle = COLORS.cream;
  context.fillText(address, left + size * 1.1, middle + size * 0.35);
}

/** A window of a browser. Returns the way from the page to the board. */
export function drawBrowser(board: Board, screen: Screen, address: string): PageToBoard {
  const { context, width: boardWidth } = board;
  const { width, top, arrival } = screen;
  const [pageWidth, pageHeight] = sizeOf(screen.picture) as [number, number];
  const bar = width * 0.043;
  const height = (width * pageHeight) / pageWidth;
  const x = (boardWidth - width) / 2;
  let page: PageToBoard = () => [0, 0];
  context.save();
  placeDevice(board, top + (height + bar) / 2, arrival);
  context.beginPath();
  context.roundRect(x, top, width, height + bar, 20);
  board.shadow(70, 0.6, 22);
  context.fillStyle = '#23231a';
  context.fill();
  context.shadowColor = 'transparent';
  context.save();
  context.clip();
  for (const [index, color] of ['#ff6a5e', '#f7bd45', '#5fc454'].entries()) {
    context.beginPath();
    context.arc(x + bar * (0.62 + index * 0.44), top + bar / 2, bar * 0.13, 0, Math.PI * 2);
    context.fillStyle = color;
    context.fill();
  }
  addressField(board, address, x + width * 0.28, top + bar * 0.15, width * 0.44, bar * 0.7);
  page = drawPage(board, screen, x, top + bar, width, height);
  context.restore();
  context.beginPath();
  context.roundRect(x, top, width, height + bar, 20);
  context.lineWidth = 2;
  context.strokeStyle = 'rgba(255,244,217,.22)';
  context.stroke();
  context.restore();
  return page;
}

/** A phone with a browser. Returns the way from the page to the board. */
export function drawPhone(board: Board, screen: Screen, address: string): PageToBoard {
  const { context, width: boardWidth } = board;
  const { width, top, arrival } = screen;
  const [pageWidth, pageHeight] = sizeOf(screen.picture) as [number, number];
  const edge = width * 0.032;
  const bar = width * 0.115;
  const inside = width - 2 * edge;
  const height = (inside * pageHeight) / pageWidth;
  const whole = height + bar + 2 * edge;
  const x = (boardWidth - width) / 2;
  let page: PageToBoard = () => [0, 0];
  context.save();
  placeDevice(board, top + whole / 2, arrival);
  context.beginPath();
  context.roundRect(x, top, width, whole, width * 0.12);
  board.shadow(80, 0.62, 24);
  context.fillStyle = '#0d0d09';
  context.fill();
  context.shadowColor = 'transparent';
  context.lineWidth = 3;
  context.strokeStyle = 'rgba(255,244,217,.38)';
  context.stroke();
  context.save();
  context.beginPath();
  context.roundRect(x + edge, top + edge, inside, height + bar, width * 0.09);
  context.clip();
  context.fillStyle = '#23231a';
  context.fillRect(x, top, width, bar + edge + 1);
  addressField(board, address, x + edge + inside * 0.13, top + edge + bar * 0.2, inside * 0.74, bar * 0.62);
  page = drawPage(board, screen, x + edge, top + edge + bar, inside, height);
  context.restore();
  context.restore();
  return page;
}

/** The device comes from below and settles. */
function placeDevice(board: Board, middle: number, arrival: number) {
  const { context, width, height } = board;
  const share = easeOut(arrival);
  const scale = mix(0.86, 1, share);
  context.translate(width / 2, middle + (1 - share) * height * 0.55);
  context.scale(scale, scale);
  context.rotate((1 - share) * 0.035);
  context.translate(-width / 2, -middle);
}

/** The mouse pointer moves to a point, and a ring shows the click. */
export function drawPointer(
  board: Board,
  from: [number, number],
  to: [number, number],
  arriveAt: number,
  click: number,
) {
  const { context, time } = board;
  const share = easeInOut(board.passed(arriveAt - 0.75, 0.75));
  const x = mix(from[0], to[0], share);
  const y = mix(from[1], to[1], share) - Math.sin(share * Math.PI) * 60;
  drawClick(board, to, click);
  const pressed = Math.max(0, 1 - Math.abs(time - click - 0.06) / 0.09);
  context.save();
  context.translate(x, y);
  context.scale(2.5 - 0.35 * pressed, 2.5 - 0.35 * pressed);
  const arrow = new Path2D('M0 0V21.5L5.2 16.6 8.9 25 12.8 23.3 9.2 15.1H16.4Z');
  board.shadow(14, 0.5, 5);
  context.fillStyle = '#fff';
  context.fill(arrow);
  context.shadowColor = 'transparent';
  context.lineWidth = 1.5;
  context.lineJoin = 'round';
  context.strokeStyle = '#171007';
  context.stroke(arrow);
  context.restore();
}

/** A ring that grows where somebody clicks or taps. */
export function drawClick(board: Board, [x, y]: [number, number], click: number) {
  const share = board.passed(click, 0.5);
  if (share <= 0 || share >= 1) return;
  const { context } = board;
  board.layer((1 - share) * 0.95, () => {
    context.lineWidth = 12 * (1 - share) + 2;
    context.strokeStyle = COLORS.cream;
    board.hexagon(x, y, 30 + easeOut(share) * 120);
    context.stroke();
  });
}

/** A fingertip that taps on a phone. */
export function drawFinger(board: Board, to: [number, number], click: number) {
  const { context, time } = board;
  const share = easeOut(board.passed(click - 0.5, 0.45));
  const pressed = Math.max(0, 1 - Math.abs(time - click - 0.06) / 0.1);
  drawClick(board, to, click);
  board.layer(share * (1 - board.passed(click + 0.25, 0.2)) * 0.85, () => {
    context.beginPath();
    context.arc(to[0] + (1 - share) * 120, to[1] + (1 - share) * 190, 44 - 9 * pressed, 0, Math.PI * 2);
    board.shadow(20, 0.5, 8);
    context.fillStyle = 'rgba(255,244,217,.55)';
    context.fill();
    context.lineWidth = 4;
    context.strokeStyle = 'rgba(255,255,255,.9)';
    context.stroke();
  });
}

// A drawing of a gamepad with our own lines. One part of it can light up, so that the player finds it on the real one.

import type { PadKind } from '../game/pad-kinds.ts';
import type { PadPart } from '../game/pad-learner.ts';
import { createElement } from './dom.ts';

const WIDTH = 320;
const BODY =
  'M94 42C70 42 54 50 44 74 28 112 14 152 22 178c6 18 26 20 38 6 14-18 24-32 44-32h112c20 0 30 14 44 32 12 14 32 12 38-6 8-26-6-66-22-104-10-24-26-32-50-32z';
const BUMPER = 'M66 41c8-10 26-12 56-10v9H94c-12 0-20 1-28 5z';
const TRIGGER = 'M76 25C82 9 102 5 117 7l3 18c-18-2-32-1-44 4z';
const FACE_DISTANCE = 15.5;

type Place = readonly [x: number, y: number];
const FACE: Place = [229, 84];
const UPPER_LEFT: Place = [91, 84];
const LOWER_LEFT: Place = [127, 120];
const LOWER_RIGHT: Place = [193, 120];

const part = (name: PadPart, shape: string) => `<g data-part="${name}">${shape}</g>`;
const circle = ([x, y]: Place, radius: number) => `<circle cx="${x}" cy="${y}" r="${radius}"/>`;

/** The left stick and the cross have changed places on some pads. */
const isSymmetric = (kind: PadKind) => kind === 'playstation' || kind === 'generic';

function cross([x, y]: Place): string {
  const arm = (turn: number) =>
    `<path transform="rotate(${turn} ${x} ${y})" d="M${x - 5.5} ${y - 17}h11v11l-5.500 5.500-5.500-5.500z"/>`;
  return [
    part('dpadUp', arm(0)),
    part('dpadRight', arm(90)),
    part('dpadDown', arm(180)),
    part('dpadLeft', arm(270)),
  ].join('');
}

/** A stick: pressing it in lights its cap, pushing it an arrow beside it. */
function stick([x, y]: Place, press: PadPart, right: PadPart, down: PadPart): string {
  const arrow = (turn: number) =>
    `<path class="arrow" transform="rotate(${turn} ${x} ${y})" d="M${x + 24} ${y - 8}l13 8-13 8z"/>`;
  return `<circle class="ring" cx="${x}" cy="${y}" r="20"/>${part(press, circle([x, y], 12.5))}${part(right, arrow(0))}${part(down, arrow(90))}`;
}

function face([x, y]: Place): string {
  return [
    part('north', circle([x, y - FACE_DISTANCE], 8.5)),
    part('east', circle([x + FACE_DISTANCE, y], 8.5)),
    part('south', circle([x, y + FACE_DISTANCE], 8.5)),
    part('west', circle([x - FACE_DISTANCE, y], 8.5)),
  ].join('');
}

const mirrored = (shape: string) => `<path transform="matrix(-1 0 0 1 ${WIDTH} 0)" d="${shape}"/>`;
const small = (x: number) => `<rect x="${x}" y="72" width="17" height="10" rx="5"/>`;

/** The picture. `light` lights a part, or none. */
export function padPicture(kind: PadKind): { root: HTMLElement; light: (part: PadPart | null) => void } {
  const [leftStick, arms] = isSymmetric(kind) ? [LOWER_LEFT, UPPER_LEFT] : [UPPER_LEFT, LOWER_LEFT];
  const root = createElement('div', 'pad-picture', { 'aria-hidden': 'true' });
  root.innerHTML = `<svg viewBox="0 0 ${WIDTH} 200"><path class="body" d="${BODY}"/>${[
    part('l2', `<path d="${TRIGGER}"/>`),
    part('r2', mirrored(TRIGGER)),
    part('l1', `<path d="${BUMPER}"/>`),
    part('r1', mirrored(BUMPER)),
    part('view', small(137)),
    part('menu', small(166)),
    stick(leftStick, 'l3', 'leftX', 'leftY'),
    stick(LOWER_RIGHT, 'r3', 'rightX', 'rightY'),
    cross(arms),
    face(FACE),
  ].join('')}</svg>`;
  const parts = [...root.querySelectorAll<SVGElement>('[data-part]')];
  return {
    root,
    light(lit) {
      for (const element of parts) element.classList.toggle('on', element.dataset.part === lit);
    },
  };
}

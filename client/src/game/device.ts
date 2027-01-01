// What the player steers with at the moment: keyboard and mouse, the touch screen, or a gamepad. The one that was used
// last counts. The key caps in all texts, the advice and the layout of the page follow it. In one half of a divided screen
// only the devices of that half count.
import { hasKeyboard, hasPad, isHalf, onSeat } from './seat.ts';

export type Device = 'keys' | 'touch' | 'pad';

/** The mouse takes over from the gamepad after this way (px) without a longer pause. A push against the table does not. */
const MIN_TRAVEL_PIXELS = 60;
const TRAVEL_PAUSE_MS = 400;
/** While the gamepad is in use, and so long after it, the mouse has nothing to say. */
const PAD_REST_MS = 1500;

const listeners: ((device: Device) => void)[] = [];
const isCoarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches;
let current: Device = firstDevice();
let padUsedAt = Number.NEGATIVE_INFINITY;

function firstDevice(): Device {
  if (!hasKeyboard()) return 'pad';
  return isCoarse && !isHalf() ? 'touch' : 'keys';
}

/**
 * In a half the mouse of the other player can press a button as well, and fingers find no buttons of their own. Whoever
 * has nothing to play with reads the texts of a gamepad.
 */
function belongsHere(device: Device): boolean {
  if (!isHalf()) return true;
  return device === 'keys' ? hasKeyboard() : device === 'pad' && (hasPad() || !hasKeyboard());
}

export const deviceInUse = (): Device => current;

/** Calls the listener after every change of the device. */
export const onDevice = (listener: (device: Device) => void) => {
  listeners.push(listener);
};

/** The player has used this device. */
export function useDevice(device: Device) {
  if (!belongsHere(device)) return;
  if (device === 'pad') padUsedAt = performance.now();
  if (device === current) return;
  current = device;
  for (const listener of listeners) listener(device);
}

/** Listens to keyboard, mouse and touch screen. The gamepads send no events, see main/pad-control.ts. */
export function watchDevices() {
  addEventListener(
    'pointerdown',
    ({ pointerType }: PointerEvent) => {
      if (pointerType) useDevice(pointerType === 'mouse' ? 'keys' : 'touch');
    },
    true,
  );
  addEventListener(
    'keydown',
    // the keyboard on the glass of a phone sends keys without a code
    ({ code, repeat }: KeyboardEvent) => {
      if (current === 'pad' && code && !repeat) useDevice('keys');
    },
    true,
  );
  const travel = { pixels: 0, at: 0 };
  addEventListener('mousemove', ({ movementX, movementY }: MouseEvent) => {
    if (current !== 'pad') return;
    const now = performance.now();
    const goesOn = now - travel.at < TRAVEL_PAUSE_MS;
    travel.pixels = (goesOn ? travel.pixels : 0) + Math.hypot(movementX, movementY);
    travel.at = now;
    if (travel.pixels < MIN_TRAVEL_PIXELS || now - padUsedAt < PAD_REST_MS) return;
    travel.pixels = 0;
    useDevice('keys');
  });
  let hadPad = hasPad();
  onSeat(() => {
    const isNewPad = isHalf() && hasPad() && !hadPad;
    hadPad = hasPad();
    // the press that has brought a gamepad to this half says what its player holds now
    if (isNewPad) useDevice('pad');
    // keyboard and mouse have changed hands
    else if (!belongsHere(current)) useDevice(firstDevice());
  });
}

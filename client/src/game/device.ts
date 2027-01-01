// What the player steers with at the moment: keyboard and mouse, the touch screen, or a gamepad. The one that was used
// last counts. The key caps in all texts, the advice and the layout of the page follow it.

export type Device = 'keys' | 'touch' | 'pad';

/** The mouse takes over from the gamepad after this way (px) without a longer pause. A push against the table does not. */
const MIN_TRAVEL_PIXELS = 60;
const TRAVEL_PAUSE_MS = 400;
/** While the gamepad is in use, and so long after it, the mouse has nothing to say. */
const PAD_REST_MS = 1500;

const listeners: ((device: Device) => void)[] = [];
const isCoarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer:coarse)').matches;
let current: Device = isCoarse ? 'touch' : 'keys';
let padUsedAt = Number.NEGATIVE_INFINITY;

export const deviceInUse = (): Device => current;

/** Calls the listener after every change of the device. */
export const onDevice = (listener: (device: Device) => void) => {
  listeners.push(listener);
};

/** The player has used this device. */
export function useDevice(device: Device) {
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
}

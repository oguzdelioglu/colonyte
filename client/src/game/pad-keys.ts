// What the buttons of a gamepad do in the game. Every button has its work; a few do a second thing when they are held.
// The player can let two buttons change places, so that no action is ever without a button.
import { change, settings } from '../ui/store.ts';
import type { Action } from './keys.ts';
import { PAD_BUTTONS, PAUSE_BUTTON, type PadButton } from './pad-maps.ts';

/** Besides the actions with a key: running until the stick rests, and the next distance of the camera. */
export type PadAction = Action | 'run' | 'distance';

export interface PadWork {
  press: PadAction;
  /** What the button does when it is held for a moment. Then `press` waits until the button is released. */
  hold?: PadAction;
}

/** A button counts as held after this time. */
export const PAD_HOLD_MS = 420;

/** The work of every button, by its usual place. */
export const PAD_WORK: Readonly<Record<PadButton, PadWork>> = {
  south: { press: 'up' },
  east: { press: 'down' },
  west: { press: 'use' },
  north: { press: 'dance' },
  l1: { press: 'dash' },
  r1: { press: 'sprint' },
  l2: { press: 'guard' },
  r2: { press: 'attack' },
  view: { press: 'map', hold: 'colony' },
  menu: { press: 'pause' },
  l3: { press: 'run' },
  r3: { press: 'distance' },
  dpadUp: { press: 'vision' },
  dpadDown: { press: 'warm' },
  dpadLeft: { press: 'wheel' },
  dpadRight: { press: 'surge', hold: 'skip' },
};

/** The button that does the work of this usual place. */
export const buttonFor = (usual: PadButton): PadButton => settings.padKeys[usual] ?? usual;

/** What a button does. */
export const workOf = (button: PadButton): PadWork =>
  PAD_WORK[PAD_BUTTONS.find((usual) => buttonFor(usual) === button) ?? button];

/** The button of an action, and whether it has to be held. Null: a gamepad has no button for it. */
export function padKeyOf(action: PadAction): { button: PadButton; isHeld: boolean } | null {
  for (const usual of PAD_BUTTONS) {
    const { press, hold } = PAD_WORK[usual];
    if (press === action || hold === action) return { button: buttonFor(usual), isHeld: hold === action };
  }
  return null;
}

/** Gives the work of a usual place to another button. The two buttons change places. */
export function bindPad(usual: PadButton, button: PadButton): boolean {
  if (button === PAUSE_BUTTON || usual === PAUSE_BUTTON) return false;
  const before = buttonFor(usual);
  const other = PAD_BUTTONS.find((place) => buttonFor(place) === button)!;
  const padKeys = { ...settings.padKeys, [other]: before, [usual]: button };
  for (const place of PAD_BUTTONS) if (padKeys[place] === place) delete padKeys[place];
  change({ padKeys });
  return true;
}

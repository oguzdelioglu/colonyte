// The gamepad: both sticks and all buttons, in the order of the "standard" mapping of the browsers.
import { Button } from '../../../shared/constants.ts';

const STICK_DEAD_ZONE = 0.14;
/** The right stick is slow around the centre and fast at its edge. */
const LOOK_EXPONENT = 1.7;

/** Button of the pad that sets the bit. Two buttons can do the same. */
const BUTTON_BITS: readonly (readonly [button: number, bit: number])[] = [
  [0, Button.up],
  [1, Button.down],
  [2, Button.use],
  [3, Button.dance],
  [4, Button.dash],
  [5, Button.sprint],
  [6, Button.guard],
  [7, Button.attack],
  [10, Button.sprint],
  [13, Button.warm],
];
const ZOOM_BUTTON = 11;

/** Starts at zero after the dead zone and grows faster towards the edge. */
function stickCurve(value: number, exponent = 1) {
  const size = Math.abs(value);
  if (size < STICK_DEAD_ZONE) return 0;
  return Math.sign(value) * ((size - STICK_DEAD_ZONE) / (1 - STICK_DEAD_ZONE)) ** exponent;
}

export class GamepadReader {
  connected = false;
  /** Left stick. */
  forward = 0;
  right = 0;
  /** Right stick. */
  lookX = 0;
  lookY = 0;
  buttons = 0;
  zoomPressed = false;

  read() {
    const pad = navigator.getGamepads?.().find((candidate) => candidate?.connected && candidate.mapping === 'standard');
    this.connected = !!pad;
    this.buttons = 0;
    if (!pad) return;
    this.lookX = stickCurve(pad.axes[2]!, LOOK_EXPONENT);
    this.lookY = stickCurve(pad.axes[3]!, LOOK_EXPONENT);
    this.zoomPressed = !!pad.buttons[ZOOM_BUTTON]?.pressed;
    for (const [button, bit] of BUTTON_BITS) if (pad.buttons[button]?.pressed) this.buttons |= bit;
    this.right = stickCurve(pad.axes[0]!);
    this.forward = -stickCurve(pad.axes[1]!);
  }
}

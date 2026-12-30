// The gamepad: both sticks and all buttons, in the order of the "standard" mapping of the browsers.
import { Btn } from '../../../shared/constants.ts';

const STICK_DEAD_ZONE = 0.14;
/** The right stick is slow around the centre and fast at its edge. */
const LOOK_EXPONENT = 1.7;

/** Button of the pad that sets the bit. Two buttons can do the same. */
const BUTTON_BITS: readonly (readonly [button: number, bit: number])[] = [
  [0, Btn.up],
  [1, Btn.down],
  [2, Btn.use],
  [3, Btn.dance],
  [4, Btn.dash],
  [5, Btn.sprint],
  [6, Btn.guard],
  [7, Btn.attack],
  [10, Btn.sprint],
  [13, Btn.warm],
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

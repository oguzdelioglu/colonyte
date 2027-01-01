// Keyboard and mouse (with a locked pointer), touch and gamepad. All of them lead to the same state.
import { Button } from '../../../shared/constants.ts';
import { clamp, wrapPi } from '../engine/math.ts';
import { settings } from '../ui/store.ts';
import { deviceInUse } from './device.ts';
import { ACTION_BUTTONS, type Action, actionOf } from './keys.ts';
import { MouseFilter } from './mouse-filter.ts';
import { hasKeyboard } from './seat.ts';

const START_PITCH = -0.12;
const MIN_PITCH = -1.5;
const MAX_PITCH = 1.45;

/** However short a press was, it counts for this long, so that it is not lost between two ticks. A dash needs a little more. */
const PRESS_PULSE_SECONDS = 0.05;
const DASH_PULSE_SECONDS = 0.09;
const DOUBLE_TAP_SECONDS = 0.27;
const LONG_AGO = -9;

/** Turn of the view in radians per pixel. */
const MOUSE_RADIANS_PER_PIXEL = 0.0023;
const TOUCH_RADIANS_PER_PIXEL = 0.0062;
/** Turn of the view in radians per second at the edge of the window and with the stick of the gamepad. */
const EDGE_TURN = { yaw: 2.1, pitch: 1.1 } as const;
const PAD_TURN = { yaw: 3.6, pitch: 2.4 } as const;

const LOCK_SETTLE_MS = 40;
/** Browsers refuse a new pointer lock for about a second after Escape. */
const LOCK_RETRY_MS = 1350;
/** The browser may still use a press of Escape for itself for this long after it was released, and after it began. */
const ESCAPE_SETTLE_MS = 90;
const ESCAPE_USED_MS = 600;

const WHEEL_LINE_PIXELS = 33;
const MAX_WHEEL_STEP = 120;
/** A smaller step comes from a trackpad, not from a mouse wheel. */
const SMALL_WHEEL_STEP = 40;
const WHEEL_PAUSE_SECONDS = 0.3;
/** Small steps count as a zoom once they add up to this. */
const WHEEL_THRESHOLD = 32;
const WHEEL_ZOOM = 0.0012;
const PINCH_WHEEL_ZOOM = 0.006;

const STICK_RADIUS_PIXELS = 56;
/** Share of the screen that belongs to the thumb of the stick. The tour of the screen shows this half as well. */
const STICK_SIDE = 0.5;
const MIN_PINCH_PIXELS = 20;
/** The stick turns the view once the other finger has been away for this long. */
const LEAN_DELAY_SECONDS = 0.5;

/** -1..1 within the strip along the edges of the window, 0 in the middle. `share` is the position, 0..1. */
function edgePull(share: number) {
  if (share < 0.1) return -(0.1 - share) * 10;
  return share > 0.9 ? (share - 0.9) * 10 : 0;
}

interface Finger {
  /** The number that the browser gave to the finger, on some phones a negative one. Null: no finger. */
  id: number | null;
  x: number;
  y: number;
}
interface Stick extends Finger {
  /** Where the finger came down. */
  ox: number;
  oy: number;
}
const noFinger = (): Finger => ({ id: null, x: 0, y: 0 });
/** Of the stick, x and y are the deflection, -1..1. */
const releasedStick = (): Stick => ({ x: 0, y: 0, id: null, ox: 0, oy: 0 });

export class Input {
  forward = 0;
  right = 0;
  yaw = 0;
  pitch = START_PITCH;
  buttons = 0;
  /** Buttons that are held on the touch screen. */
  touchButtons = 0;
  /** Both sticks of the gamepad and its held buttons, see main/pad-control.ts. */
  readonly pad = { forward: 0, right: 0, lookX: 0, lookY: 0, buttons: 0 };
  enabled = false;
  /** Seconds since the last input of any kind. */
  idle = 0;
  /** Seconds since the player last turned the view. */
  secondsSinceLook = 9;
  /** Speed at which the touch stick turns the view while the other finger rests (rad/s). */
  lean = 0;
  /**
   * The browser does not lock the pointer: the view turns with the free mouse as well,
   * and keeps turning while the mouse is at the edge of the window.
   */
  free = false;
  /** While set, the mouse moves this (the signal wheel) and not the camera. */
  capture: ((dx: number, dy: number) => void) | null = null;
  /** Returns true when the key has been dealt with. */
  onKey: (code: string, down: boolean) => boolean = () => false;
  onStick: (x: number, y: number, ox: number, oy: number, on: boolean) => void = () => {};
  onLock: (locked: boolean) => void = () => {};
  /** Factor for the distance of the camera; 0 goes to the next preset distance (gamepad). */
  onZoom: (factor: number) => void = () => {};
  /** The mouse wheel, before it zooms. Returns whether something else has used it. */
  onScroll: (pixels: number) => boolean = () => false;

  private readonly element: HTMLElement;
  /** Keys and mouse buttons that are held. */
  private readonly heldKeys = new Set<string>();
  /** Sprint is locked on (setting "run lock"). */
  private isRunning = false;
  /** Buttons that have just been pressed, and for how many seconds they still count as held. */
  private readonly pulses = new Map<number, number>();
  private lastTap: { action: Action | null; at: number } = { action: null, at: LONG_AGO };

  private stick = releasedStick();
  private lookFinger = noFinger();
  private pinchFinger = noFinger();
  /** Seconds since the looking finger left the screen. */
  private lookRest = 9;

  private lockChangedAt = 0;
  private failedLocks = 0;
  /** Escape is held down, and when the page last heard of it. */
  private isEscapeHeld = false;
  private escapeAt = LONG_AGO * 1000;
  /** The mouse is captured as soon as Escape is released. */
  private isLockDue = false;
  private readonly mouseFilter = new MouseFilter();
  private isDragging = false;
  private edgeX = 0;
  private edgeY = 0;
  private wheel = { sum: 0, at: LONG_AGO };

  constructor(element: HTMLElement) {
    this.element = element;
    this.listenToKeyboard();
    this.listenToEscape();
    this.listenToMouse();
    this.listenToWheel();
    this.listenToTouch();
  }

  // ---- keyboard ----

  private listenToKeyboard() {
    document.addEventListener('keydown', (event) => {
      if (event.repeat || !hasKeyboard() || (event.target as HTMLElement).tagName === 'INPUT') return;
      if (this.onKey(event.code, true)) {
        event.preventDefault();
        return;
      }
      if (!this.enabled) return;
      const action = actionOf(event.code);
      this.press(event.code, action);
      if (action || event.code === 'Tab') event.preventDefault();
    });
    document.addEventListener('keyup', (event) => {
      this.heldKeys.delete(event.code);
      this.onKey(event.code, false);
    });
    addEventListener('blur', () => {
      this.heldKeys.clear();
      this.isRunning = false;
      this.isDragging = false;
    });
  }

  /**
   * Escape closes a window and is also the key with which the browser lets go of the mouse. If the mouse was captured
   * again during the same press, the browser would release it at once, and that would look like a wish for a pause.
   */
  private listenToEscape() {
    const settle = () => {
      this.isEscapeHeld = false;
      if (!this.isLockDue) return;
      this.isLockDue = false;
      setTimeout(() => {
        if (this.enabled && document.hasFocus()) void this.lock();
      }, ESCAPE_SETTLE_MS);
    };
    // before any window can use the key
    addEventListener(
      'keydown',
      ({ code, repeat }: KeyboardEvent) => {
        if (code !== 'Escape' || repeat) return;
        this.isEscapeHeld = true;
        this.escapeAt = performance.now();
      },
      true,
    );
    addEventListener('keyup', ({ code }: KeyboardEvent) => code === 'Escape' && settle(), true);
    addEventListener('blur', () => {
      this.isEscapeHeld = false;
      this.isLockDue = false;
    });
  }

  /** A press of Escape has just closed something in the page. When the mouse is captured, the page does not hear of it. */
  get hasUsedEscape() {
    return performance.now() - this.escapeAt < ESCAPE_USED_MS;
  }

  private press(code: string, action: Action | undefined) {
    this.heldKeys.add(code);
    const button = action && ACTION_BUTTONS[action];
    if (action === 'dash') this.dash();
    else if (action === 'sprint' && settings.runLock) this.isRunning = !this.isRunning;
    else if (button) this.pulse(button);
    if (settings.tap2 && (action === 'fwd' || action === 'back' || action === 'left' || action === 'right'))
      this.tapDirection(action);
  }

  /** The same direction twice in a row is a dash. */
  private tapDirection(action: Action) {
    const now = performance.now() / 1000;
    if (this.lastTap.action === action && now - this.lastTap.at < DOUBLE_TAP_SECONDS) {
      this.dash();
      this.lastTap.at = LONG_AGO;
    } else this.lastTap = { action, at: now };
  }

  dash() {
    this.pulse(Button.dash, DASH_PULSE_SECONDS);
  }

  private pulse(button: number, seconds = PRESS_PULSE_SECONDS) {
    this.pulses.set(button, seconds);
  }

  /** Every press counts in at least one frame, also when the pictures come slowly. */
  private addPulses(dt: number) {
    for (const [button, seconds] of this.pulses) {
      this.buttons |= button;
      if (seconds > dt) this.pulses.set(button, seconds - dt);
      else this.pulses.delete(button);
    }
  }

  // ---- mouse ----

  private listenToMouse() {
    const { element } = this;
    document.addEventListener('pointerlockchange', () => {
      this.lockChangedAt = performance.now();
      this.mouseFilter.reset();
      this.isDragging = false;
      this.onLock(this.locked);
    });
    element.addEventListener('mousedown', (event) => {
      if (!this.enabled || this.touch || !hasKeyboard()) return;
      if (!this.locked && !this.free) {
        this.isDragging = true;
        void this.lock();
        return;
      }
      if (event.button) event.preventDefault();
      const code = `Mouse${event.button}`;
      if (!this.onKey(code, true)) this.press(code, actionOf(code));
    });
    addEventListener('mouseup', (event: MouseEvent) => {
      this.isDragging = false;
      const code = `Mouse${event.button}`;
      if (this.heldKeys.delete(code)) return;
      this.onKey(code, false);
    });
    element.addEventListener('contextmenu', (event) => event.preventDefault());
    document.addEventListener('mousemove', (event) => this.moveMouse(event));
  }

  /** Without a lock (the browser did not allow it) the view turns while a mouse button is held. */
  private moveMouse(event: MouseEvent) {
    if (!this.enabled || this.touch || !hasKeyboard() || !(this.locked || this.isDragging || this.free)) return;
    const x = event.movementX;
    const y = event.movementY;
    if (this.free && !this.locked) {
      this.edgeX = edgePull(event.clientX / innerWidth);
      this.edgeY = edgePull(event.clientY / innerHeight);
    }
    if (this.capture) {
      this.capture(x, y);
      return;
    }
    const now = performance.now();
    // the first movement after locking means nothing
    if (now - this.lockChangedAt <= LOCK_SETTLE_MS) return;
    const move = this.mouseFilter.read({ x, y }, now);
    if (move) this.turn(move.x * MOUSE_RADIANS_PER_PIXEL, move.y * MOUSE_RADIANS_PER_PIXEL);
  }

  get locked() {
    return document.pointerLockElement === this.element;
  }

  /** Whether the player uses the touch screen. */
  get touch() {
    return deviceInUse() === 'touch';
  }

  /** Tries a second time after a while, so that the player does not have to click again after Escape. */
  async lock(again = true) {
    if (deviceInUse() !== 'keys' || this.locked) return;
    if (this.isEscapeHeld) {
      this.isLockDue = true;
      return;
    }
    try {
      await this.element.requestPointerLock({ unadjustedMovement: true });
    } catch {
      try {
        await this.element.requestPointerLock();
      } catch {
        this.handleRefusedLock(again);
      }
    }
  }

  private handleRefusedLock(again: boolean) {
    if (again) {
      setTimeout(() => {
        if (this.enabled && document.hasFocus()) void this.lock(false);
      }, LOCK_RETRY_MS);
      return;
    }
    this.failedLocks++;
    if (this.failedLocks > 1) this.free = true;
  }

  // ---- wheel ----

  private listenToWheel() {
    this.element.addEventListener(
      'wheel',
      (event) => {
        if (!this.enabled) return;
        event.preventDefault();
        const pixels = event.deltaY * (event.deltaMode ? WHEEL_LINE_PIXELS : 1);
        const step = clamp(pixels, -MAX_WHEEL_STEP, MAX_WHEEL_STEP);
        if (this.onScroll(step)) return;
        // Browsers report the pinch of a trackpad as a wheel with the control key.
        if (!event.ctrlKey && !this.isDeliberateScroll(step)) return;
        this.onZoom(Math.exp(step * (event.ctrlKey ? PINCH_WHEEL_ZOOM : WHEEL_ZOOM)));
      },
      { passive: false },
    );
  }

  /** A finger that slips on the trackpad while looking around must not move the camera: small steps have to add up. */
  private isDeliberateScroll(step: number) {
    const { wheel } = this;
    const now = performance.now() / 1000;
    if (now - wheel.at > WHEEL_PAUSE_SECONDS || wheel.sum * step < 0) wheel.sum = 0;
    wheel.at = now;
    if (Math.abs(step) < SMALL_WHEEL_STEP && this.secondsSinceLook < 0.15) {
      wheel.sum = 0;
      return false;
    }
    wheel.sum += step;
    return Math.abs(wheel.sum) >= WHEEL_THRESHOLD;
  }

  // ---- touch ----

  /** Fingers that come down on this element steer and look around as well. */
  followFingersOn(element: HTMLElement) {
    const active = { passive: false };
    element.addEventListener('touchstart', (event) => this.startTouch(event), active);
    element.addEventListener('touchmove', (event) => this.moveTouch(event), active);
    const end = (event: TouchEvent) => this.endTouch(event);
    element.addEventListener('touchend', end);
    element.addEventListener('touchcancel', end);
  }

  private listenToTouch() {
    this.followFingersOn(this.element);
    // the phone shows something else and will not tell when the fingers leave
    const letGo = () => this.releaseFingers();
    addEventListener('blur', letGo);
    document.addEventListener('visibilitychange', letGo);
  }

  /** A finger comes down on a button of the screen. */
  holdButton(button: number) {
    this.touchButtons |= button;
    this.pulse(button);
  }

  letGoOfButton(button: number) {
    this.touchButtons &= ~button;
  }

  private releaseFingers() {
    this.lookFinger = noFinger();
    this.pinchFinger = noFinger();
    this.touchButtons = 0;
    this.releaseStick();
  }

  /** Forgets fingers that have left the screen without a message, or the next one would find the stick taken. */
  private forgetLostFingers(touches: TouchList) {
    const present = new Set([...touches].map((touch) => touch.identifier));
    const isLost = ({ id }: Finger) => id !== null && !present.has(id);
    if (isLost(this.stick)) this.releaseStick();
    if (isLost(this.pinchFinger)) this.pinchFinger = noFinger();
    if (isLost(this.lookFinger)) {
      this.lookFinger = this.pinchFinger;
      this.pinchFinger = noFinger();
    }
  }

  /** The first finger on the side of the stick steers, the others look around and zoom. */
  private startTouch(event: TouchEvent) {
    if (!this.enabled) return;
    event.preventDefault();
    this.forgetLostFingers(event.touches);
    for (const touch of event.changedTouches) this.takeFinger(touch);
  }

  private takeFinger({ identifier: id, clientX: x, clientY: y }: Touch) {
    const distanceFromStickSide = settings.lefty ? innerWidth - x : x;
    if (distanceFromStickSide < innerWidth * STICK_SIDE && this.stick.id === null) {
      this.stick = { x: 0, y: 0, id, ox: x, oy: y };
      this.onStick(0, 0, x, y, true);
    } else if (this.lookFinger.id === null) this.lookFinger = { id, x, y };
    else if (this.pinchFinger.id === null) this.pinchFinger = { id, x, y };
  }

  private isKnown(id: number) {
    return id === this.stick.id || id === this.lookFinger.id || id === this.pinchFinger.id;
  }

  private moveTouch(event: TouchEvent) {
    event.preventDefault();
    if (!this.enabled) return;
    // a finger that came down before the game was ready, for example behind the cover at the start
    for (const touch of event.changedTouches) if (!this.isKnown(touch.identifier)) this.takeFinger(touch);
    const { lookFinger, pinchFinger } = this;
    const isPinching = lookFinger.id !== null && pinchFinger.id !== null;
    const gapBefore = Math.hypot(lookFinger.x - pinchFinger.x, lookFinger.y - pinchFinger.y);
    for (const touch of event.changedTouches) {
      if (touch.identifier === this.stick.id) {
        this.moveStick(touch.clientX, touch.clientY);
        continue;
      }
      const finger = [lookFinger, pinchFinger].find((candidate) => candidate.id === touch.identifier);
      if (!finger) continue;
      if (!isPinching && finger === lookFinger) {
        const dx = (touch.clientX - finger.x) * TOUCH_RADIANS_PER_PIXEL;
        const dy = (touch.clientY - finger.y) * TOUCH_RADIANS_PER_PIXEL;
        this.turn(dx, dy, settings.sensT);
      }
      finger.x = touch.clientX;
      finger.y = touch.clientY;
    }
    if (!isPinching) return;
    const gap = Math.hypot(lookFinger.x - pinchFinger.x, lookFinger.y - pinchFinger.y);
    if (gapBefore > MIN_PINCH_PIXELS && gap > MIN_PINCH_PIXELS) this.onZoom(gapBefore / gap);
  }

  private moveStick(clientX: number, clientY: number) {
    const { stick } = this;
    let x = (clientX - stick.ox) / STICK_RADIUS_PIXELS;
    let y = (clientY - stick.oy) / STICK_RADIUS_PIXELS;
    const length = Math.hypot(x, y);
    if (length > 1) {
      x /= length;
      y /= length;
    }
    stick.x = x;
    stick.y = y;
    this.onStick(x, y, stick.ox, stick.oy, true);
  }

  private endTouch(event: TouchEvent) {
    for (const { identifier } of event.changedTouches) {
      if (identifier === this.stick.id) this.releaseStick();
      if (identifier === this.pinchFinger.id) this.pinchFinger = noFinger();
      if (identifier === this.lookFinger.id) {
        this.lookFinger = this.pinchFinger;
        this.pinchFinger = noFinger();
      }
    }
  }

  private releaseStick() {
    this.stick = releasedStick();
    this.onStick(0, 0, 0, 0, false);
  }

  // ---- state ----

  /** Lets go of everything that is held, and of the pointer. */
  release() {
    this.heldKeys.clear();
    this.isRunning = false;
    this.pulses.clear();
    this.capture = null;
    this.isDragging = false;
    this.lean = 0;
    Object.assign(this.pad, { forward: 0, right: 0, lookX: 0, lookY: 0, buttons: 0 });
    this.releaseFingers();
    if (document.pointerLockElement) document.exitPointerLock();
  }

  private turn(x: number, y: number, sensitivity = 1) {
    const { sens, sensY, invertX, invert } = settings;
    const scale = sens * sensitivity;
    this.yaw = wrapPi(this.yaw - x * scale * (invertX ? -1 : 1));
    this.pitch = clamp(this.pitch - y * scale * sensY * (invert ? -1 : 1), MIN_PITCH, MAX_PITCH);
    this.idle = 0;
    this.secondsSinceLook = 0;
  }

  /** Runs once per frame, before the state is used. */
  poll(dt: number) {
    this.idle += dt;
    this.secondsSinceLook += dt;
    this.lean = 0;
    if (!this.enabled) {
      this.forward = 0;
      this.right = 0;
      this.buttons = 0;
      this.pulses.clear();
      return;
    }
    this.readKeys();
    if (this.isRunning && settings.runLock) this.buttons |= Button.sprint;
    this.addPulses(dt);
    this.readTouchStick(dt);
    if (this.free && !this.locked && !this.capture && (this.edgeX || this.edgeY) && deviceInUse() === 'keys')
      this.turn(this.edgeX * dt * EDGE_TURN.yaw, this.edgeY * dt * EDGE_TURN.pitch);
    this.readGamepad(dt);
    if (this.forward || this.right || this.buttons) this.idle = 0;
    this.forward = clamp(this.forward, -1, 1);
    this.right = clamp(this.right, -1, 1);
  }

  private readKeys() {
    this.forward = 0;
    this.right = 0;
    this.buttons = this.touchButtons;
    for (const code of this.heldKeys) {
      const action = actionOf(code);
      if (!action) continue;
      if (action === 'fwd') this.forward = Math.min(1, this.forward + 1);
      else if (action === 'back') this.forward = Math.max(-1, this.forward - 1);
      else if (action === 'right') this.right = Math.min(1, this.right + 1);
      else if (action === 'left') this.right = Math.max(-1, this.right - 1);
      else if (action !== 'sprint' || !settings.runLock) this.buttons |= ACTION_BUTTONS[action] ?? 0;
    }
  }

  private readTouchStick(dt: number) {
    this.lookRest = this.lookFinger.id !== null ? 0 : this.lookRest + dt;
    if (this.stick.id === null) return;
    this.forward = -this.stick.y;
    this.right = this.stick.x;
    if (this.lookRest > LEAN_DELAY_SECONDS && this.forward > -0.35)
      this.lean = this.right * Math.abs(this.right) * 1.1 * Math.min(1, (this.lookRest - LEAN_DELAY_SECONDS) * 2);
  }

  private readGamepad(dt: number) {
    const { lookX, lookY, buttons, right, forward } = this.pad;
    if (lookX || lookY) this.turn(lookX * dt * PAD_TURN.yaw, lookY * dt * PAD_TURN.pitch, settings.sensP);
    this.buttons |= buttons;
    if (!right && !forward) return;
    this.right = right;
    this.forward = forward;
  }
}

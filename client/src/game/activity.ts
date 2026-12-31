// Notices whether somebody is at the device: keys, mouse, touch and gamepad, in the game as well as in its windows.

/** The mouse has to get this far (px) without a longer pause. One that only trembles stays where it is. */
const MIN_TRAVEL_PIXELS = 24;
const TRAVEL_PAUSE_MS = 700;
/** A stick of the gamepad has to move by this much: one that drifts is not a player. */
const MIN_STICK_CHANGE = 0.3;
const GAMEPAD_INTERVAL_MS = 100;
/** After an answer the rest of the same press is held back from the game for this long. */
const ANSWER_PAUSE_MS = 280;

/** Passive listeners do not slow down scrolling. */
const LISTEN = { capture: true, passive: true } as const;
const LISTEN_AND_HOLD = { capture: true, passive: false } as const;

export class ActivityWatch {
  /** Called for every sign of life. Returns true for an answer to a question: that input must not reach the game. */
  onActivity: () => boolean = () => false;
  private lastAt = Date.now();
  private travel = { x: 0, y: 0, at: 0 };
  private readonly sticks = new Map<number, readonly number[]>();
  private readonly pressed = new Map<number, string>();
  private gamepadsReadAt = 0;
  private answeredAt = Number.NEGATIVE_INFINITY;

  constructor() {
    for (const type of ['keydown', 'pointerdown', 'mousedown', 'click'] as const)
      addEventListener(type, (event) => this.hear(event), LISTEN_AND_HOLD);
    for (const type of ['touchstart', 'touchmove', 'wheel'] as const)
      addEventListener(type, () => this.notice(), LISTEN);
    addEventListener('mousemove', (event: MouseEvent) => this.followMouse(event), LISTEN);
    addEventListener('focus', () => this.notice());
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) this.notice();
    });
  }

  /** Time since the last sign of life. The clock of the device goes on while it sleeps. */
  get secondsAway() {
    return Math.max(0, (Date.now() - this.lastAt) / 1000);
  }

  private notice(): boolean {
    this.lastAt = Date.now();
    return this.onActivity();
  }

  /** A key that is held down by something lying on it repeats itself, but nobody presses it. */
  private hear(event: Event) {
    if ((event as KeyboardEvent).repeat) return;
    if (this.notice()) this.answeredAt = performance.now();
    if (performance.now() - this.answeredAt > ANSWER_PAUSE_MS) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  private followMouse({ movementX, movementY }: MouseEvent) {
    const now = performance.now();
    const goesOn = now - this.travel.at < TRAVEL_PAUSE_MS;
    const x = (goesOn ? this.travel.x : 0) + movementX;
    const y = (goesOn ? this.travel.y : 0) + movementY;
    const hasArrived = Math.hypot(x, y) >= MIN_TRAVEL_PIXELS;
    this.travel = hasArrived ? { x: 0, y: 0, at: now } : { x, y, at: now };
    if (hasArrived) this.notice();
  }

  /** Gamepads send no events. Runs in every frame. */
  readGamepads() {
    const now = performance.now();
    if (now - this.gamepadsReadAt < GAMEPAD_INTERVAL_MS) return;
    this.gamepadsReadAt = now;
    for (const gamepad of navigator.getGamepads?.() ?? []) if (gamepad?.connected) this.readGamepad(gamepad);
  }

  private readGamepad({ index, axes, buttons }: Gamepad) {
    const pressed = buttons.map((button) => Number(button.pressed)).join('');
    const sticksBefore = this.sticks.get(index);
    const hasPressed = pressed !== this.pressed.get(index);
    const hasMoved = axes.some((value, axis) => Math.abs(value - (sticksBefore?.[axis] ?? 0)) > MIN_STICK_CHANGE);
    if (!hasPressed && !hasMoved) return;
    const isNew = !sticksBefore;
    this.sticks.set(index, [...axes]);
    this.pressed.set(index, pressed);
    if (!isNew) this.notice();
  }
}

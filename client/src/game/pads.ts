// Reads the gamepads. Any number can be connected: the one that was used last steers. Its sticks and buttons are the same
// for every kind of pad, see pad-maps.ts.
import { clamp } from '../engine/math.ts';
import { onSavedElsewhere } from '../ui/storage.ts';
import { settings } from '../ui/store.ts';
import { type PadKind, padKind, padName } from './pad-kinds.ts';
import {
  type AxisSource,
  type ButtonSource,
  loadPadMaps,
  PAD_BUTTONS,
  type PadAxis,
  type PadButton,
  type PadMap,
  STANDARD_MAP,
  savePadMaps,
} from './pad-maps.ts';
import { couch, isInOtherHands, seat } from './seat.ts';

/** A trigger counts as pressed from the first value on, and as released below the second one. */
const PRESS_AT = 0.5;
const RELEASE_AT = 0.32;
/** A worn stick does not reach its edge any more: this is already the full deflection. */
const FULL_DEFLECTION = 0.95;
/** The right stick is slow around the centre and fast at its edge. */
const LOOK_EXPONENT = 1.7;
/** So far has a stick to be moved before it counts as used. One that drifts does not. */
const MIN_STICK_CHANGE = 0.35;
const MIN_STICK_USE = 0.5;
/** An axis that starts farther from the centre than this is a trigger, or the pad lies on its stick. */
const MAX_REST = 0.3;

export interface Point {
  x: number;
  y: number;
}
export interface PadInfo {
  index: number;
  /** Name for the player. */
  name: string;
  kind: PadKind;
  isActive: boolean;
  /** The browser does not know the order of its buttons, and the player has not shown them yet. */
  needsSetUp: boolean;
}

interface PadMemory {
  held: ReadonlySet<PadButton>;
  /** Axes that have been near their centre. Only these count. */
  trusted: Set<number>;
  /** Deflection of both sticks when the pad was used last. */
  sticks: readonly number[];
}

type Rumbling = Gamepad & {
  vibrationActuator?: { playEffect?: (type: string, options: object) => Promise<unknown> };
};

/** No deflection inside of the dead zone, and a soft start outside of it. */
export function stickPoint(x: number, y: number, deadZone: number, exponent = 1): Point {
  const size = Math.hypot(x, y);
  if (size <= deadZone) return { x: 0, y: 0 };
  const share = clamp((size - deadZone) / (FULL_DEFLECTION - deadZone)) ** exponent;
  return { x: (x / size) * share, y: (y / size) * share };
}

export class Pads {
  /** Where the pads come from. One half of a divided screen has only its own. */
  source: () => readonly (Gamepad | null)[] = () =>
    couch && seat ? couch.padsOf(seat) : (navigator.getGamepads?.() ?? []);
  onPress: (button: PadButton) => void = () => {};
  onRelease: (button: PadButton) => void = () => {};
  /** While set, it gets every press in the place of `onPress`. */
  capture: ((button: PadButton) => void) | null = null;
  /** The pad that steers was switched off. */
  onLost: () => void = () => {};
  /** Another pad steers now, or its buttons look different. */
  onKind: () => void = () => {};
  /** Left and right stick after the dead zone, -1..1. Right and down are positive. */
  move: Point = { x: 0, y: 0 };
  look: Point = { x: 0, y: 0 };
  private maps: Record<string, PadMap>;
  private readonly memories = new Map<number, PadMemory>();
  private activeIndex = -1;
  private active: Gamepad | null = null;
  private lastKind: PadKind = 'xbox';

  constructor(maps = loadPadMaps()) {
    this.maps = maps;
    // the other player has shown the buttons of a pad
    onSavedElsewhere('pads', () => {
      this.maps = loadPadMaps();
    });
  }

  private get connected(): Gamepad[] {
    return this.source().filter((pad): pad is Gamepad => !!pad?.connected);
  }

  /** The connected pads, for the settings. */
  get list(): PadInfo[] {
    return this.connected.map((pad) => ({
      index: pad.index,
      name: padName(pad.id),
      kind: padKind(pad.id),
      isActive: pad.index === this.activeIndex,
      needsSetUp: pad.mapping !== 'standard' && !this.maps[pad.id],
    }));
  }

  /** Whether the player has shown the buttons of this pad. */
  hasMap(id: string): boolean {
    return Object.hasOwn(this.maps, id);
  }

  /** The raw state of the pad that steers, for its set-up. */
  get raw(): Gamepad | null {
    return this.active;
  }

  /** How the buttons look: the choice of the player, or the kind of the pad that was used last. */
  get kind(): PadKind {
    return settings.padLook || this.lastKind;
  }

  isHeld(button: PadButton): boolean {
    return !!this.memories.get(this.activeIndex)?.held.has(button);
  }

  /** Runs once in every frame. Returns whether the player has pressed a button or moved a stick. */
  poll(): boolean {
    const pads = this.connected;
    this.forgetLost(pads);
    const [first] = pads;
    // in one half of a divided screen it has been pressed already, to get there
    if (couch && first && this.activeIndex < 0) this.activate(first);
    let wasUsed = false;
    for (const pad of pads) {
      const memory = this.memoryOf(pad);
      const map = this.mapOf(pad);
      const held = this.readButtons(pad, map, memory.held);
      const isPressed = [...held].some((button) => !memory.held.has(button));
      const hasMoved = this.hasMoved(pad, map, memory);
      if (isPressed || hasMoved) {
        wasUsed = true;
        this.activate(pad);
      }
      const before = memory.held;
      memory.held = held;
      if (pad.index === this.activeIndex) this.report(before, held);
    }
    this.active = pads.find(({ index }) => index === this.activeIndex) ?? null;
    this.readSticks();
    return wasUsed;
  }

  /** Whether a button is held or a stick is away from its centre. */
  get isBusy(): boolean {
    const { move, look } = this;
    return !!(move.x || move.y || look.x || look.y || this.memories.get(this.activeIndex)?.held.size);
  }

  /** The player has shown every button of this pad. Without a map the order of the browser counts again. */
  setMap(id: string, map: PadMap | null) {
    const { [id]: _, ...others } = this.maps;
    this.maps = map ? { ...others, [id]: map } : others;
    savePadMaps(this.maps);
  }

  rumble(durationMs: number, heavy: number, light: number) {
    try {
      void (this.active as Rumbling | null)?.vibrationActuator
        ?.playEffect?.('dual-rumble', {
          duration: durationMs,
          strongMagnitude: clamp(heavy),
          weakMagnitude: clamp(light),
        })
        ?.catch?.(() => {});
    } catch {
      /* no motor */
    }
  }

  // ---- pads come and go ----

  private memoryOf(pad: Gamepad): PadMemory {
    let memory = this.memories.get(pad.index);
    if (!memory) {
      memory = { held: new Set(), trusted: new Set(), sticks: [] };
      this.memories.set(pad.index, memory);
    }
    pad.axes.forEach((value, axis) => {
      if (Math.abs(value) < MAX_REST) memory.trusted.add(axis);
    });
    return memory;
  }

  private forgetLost(pads: Gamepad[]) {
    for (const [index, { held }] of this.memories) {
      if (pads.some((pad) => pad.index === index)) continue;
      this.memories.delete(index);
      if (index !== this.activeIndex) continue;
      this.activeIndex = -1;
      for (const button of held) this.onRelease(button);
      if (!isInOtherHands(index)) this.onLost();
    }
  }

  private activate(pad: Gamepad) {
    if (pad.index === this.activeIndex) return;
    const before = this.memories.get(this.activeIndex);
    this.activeIndex = pad.index;
    for (const button of before?.held ?? []) this.onRelease(button);
    const kind = padKind(pad.id);
    if (kind === this.lastKind) return;
    this.lastKind = kind;
    this.onKind();
  }

  private report(before: ReadonlySet<PadButton>, held: ReadonlySet<PadButton>) {
    for (const button of before) if (!held.has(button)) this.onRelease(button);
    for (const button of held) if (!before.has(button)) (this.capture ?? this.onPress)(button);
  }

  // ---- buttons and sticks ----

  private mapOf(pad: Gamepad): PadMap {
    // without a set-up the usual order is the best guess for an unknown pad
    return this.maps[pad.id] ?? STANDARD_MAP;
  }

  private readButtons(pad: Gamepad, { buttons }: PadMap, before: ReadonlySet<PadButton>): Set<PadButton> {
    const held = new Set<PadButton>();
    for (const name of PAD_BUTTONS) {
      const source = buttons[name];
      if (source && this.isDown(pad, source, before.has(name))) held.add(name);
    }
    return held;
  }

  private isDown(pad: Gamepad, source: ButtonSource, wasDown: boolean): boolean {
    if ('axis' in source) return Math.abs((pad.axes[source.axis] ?? 9) - source.at) < source.reach;
    const button = pad.buttons[source.button];
    if (!button) return false;
    // buttons without a sensor for the way only know 0 and 1
    const level = button.pressed && !button.value ? 1 : button.value;
    return level >= (wasDown ? RELEASE_AT : PRESS_AT);
  }

  private axis(pad: Gamepad, source: AxisSource | undefined): number {
    if (!source || !this.memories.get(pad.index)?.trusted.has(source.axis)) return 0;
    return (pad.axes[source.axis] ?? 0) * source.sign;
  }

  private stick(pad: Gamepad, { axes }: PadMap, x: PadAxis, y: PadAxis): [number, number] {
    return [this.axis(pad, axes[x]), this.axis(pad, axes[y])];
  }

  private hasMoved(pad: Gamepad, map: PadMap, memory: PadMemory): boolean {
    const now = [...this.stick(pad, map, 'leftX', 'leftY'), ...this.stick(pad, map, 'rightX', 'rightY')];
    const before = memory.sticks;
    const change = Math.max(...now.map((value, index) => Math.abs(value - (before[index] ?? 0))));
    if (before.length && change < MIN_STICK_CHANGE) return false;
    memory.sticks = now;
    return before.length > 0 && Math.max(...now.map(Math.abs)) > MIN_STICK_USE;
  }

  private readSticks() {
    const pad = this.active;
    if (!pad) {
      this.move = { x: 0, y: 0 };
      this.look = { x: 0, y: 0 };
      return;
    }
    const map = this.mapOf(pad);
    const left = this.stick(pad, map, 'leftX', 'leftY');
    const right = this.stick(pad, map, 'rightX', 'rightY');
    const [move, look] = settings.padSwap ? [right, left] : [left, right];
    this.move = stickPoint(...move, settings.padDead);
    this.look = stickPoint(...look, settings.padDead, LOOK_EXPONENT);
  }
}

/** All gamepads of this page. */
export const pads = new Pads();

// Who plays with what. Keyboard and mouse belong together and to one half, and every gamepad belongs to one half. Whoever
// presses a button for the first time gets the device for the half that needs one. In the settings everything can change
// hands later.
import { KEYBOARD, type Seat } from '../game/seat.ts';

/** What the browser says about a gamepad. */
export interface PadState {
  index: number;
  id: string;
  /** Any of its buttons is held. */
  isPressed: boolean;
}

/** What outlives the page. */
export interface SeatRecord {
  /** The halves that are open. */
  halves: Seat[];
  keyboard: Seat | 0;
  /** The half of every gamepad that was used, by its number and name. */
  pads: Record<string, Seat>;
}

interface Pad {
  id: string;
  seat: Seat | 0;
  isPressed: boolean;
  /** The press that gave it to its half is still going on. It must not choose anything there as well. */
  isNew: boolean;
  /** When it got its half, in milliseconds. */
  givenAt: number;
}

/** A button that seems to be held for longer than this is broken, and the gamepad can be used all the same. */
const LONGEST_PRESS_MS = 1500;

/** The name alone is not enough: both players may have the same gamepad. */
export const padKey = (index: number, id: string) => `${index}|${id}`;

export class Seats {
  onChange: () => void = () => {};
  private readonly halves: Set<Seat>;
  private keyboard: Seat | 0;
  /** The gamepads that are connected, by their number. */
  private readonly pads = new Map<number, Pad>();
  private readonly memory: Map<string, Seat>;

  constructor({ halves, keyboard, pads }: SeatRecord) {
    this.halves = new Set(halves);
    this.keyboard = keyboard;
    this.memory = new Map(Object.entries(pads));
  }

  get record(): SeatRecord {
    return { halves: [...this.halves], keyboard: this.keyboard, pads: Object.fromEntries(this.memory) };
  }

  get isShared() {
    return this.halves.size > 1;
  }

  isOpen(seat: Seat) {
    return this.halves.has(seat);
  }

  /** The half of a device. Somebody who plays alone has all of them. */
  seatOf(index: number): Seat | 0 {
    if (!this.isShared) return [...this.halves][0] ?? 0;
    return index === KEYBOARD ? this.keyboard : (this.pads.get(index)?.seat ?? 0);
  }

  /** Whether the half may read this gamepad. */
  canRead(index: number, seat: Seat): boolean {
    return this.seatOf(index) === seat && !(this.isShared && this.pads.get(index)?.isNew);
  }

  hasDevice(seat: Seat): boolean {
    return this.devicesOf(seat).length > 0;
  }

  /** Numbers of all devices: keyboard and mouse, and the connected gamepads. */
  get devices(): number[] {
    return [KEYBOARD, ...this.pads.keys()];
  }

  private devicesOf(seat: Seat): number[] {
    return this.devices.filter((index) => this.seatOf(index) === seat);
  }

  private hasPad(seat: Seat): boolean {
    return this.devicesOf(seat).some((index) => index !== KEYBOARD);
  }

  // ---- presses ----

  /** Runs in every frame with all gamepads that are connected. now: in milliseconds. */
  look(states: readonly PadState[], now: number) {
    let isChanged = false;
    for (const index of [...this.pads.keys()]) {
      if (states.some((state) => state.index === index)) continue;
      this.pads.delete(index);
      isChanged = true;
    }
    for (const { index, id, isPressed } of states) {
      const known = this.pads.get(index);
      const pad = known ?? { id, seat: this.remembered(index, id), isPressed: false, isNew: false, givenAt: 0 };
      if (!known) {
        this.pads.set(index, pad);
        isChanged = true;
      }
      const isPressedNow = isPressed && !pad.isPressed;
      pad.isPressed = isPressed;
      if (pad.isNew && (!isPressed || now - pad.givenAt > LONGEST_PRESS_MS)) {
        pad.isNew = false;
        isChanged = true;
      }
      if (!isPressedNow || !this.isShared || pad.seat) continue;
      this.give(index, this.homeForPad());
      Object.assign(pad, { isNew: true, givenAt: now });
      isChanged = true;
    }
    if (isChanged) this.onChange();
  }

  private remembered(index: number, id: string): Seat | 0 {
    const seat = this.memory.get(padKey(index, id));
    return seat && this.halves.has(seat) ? seat : 0;
  }

  /** The half that has nothing to play with, or else the one that has no gamepad yet. */
  private homeForPad(): Seat {
    const halves = [...this.halves];
    return halves.find((seat) => !this.hasDevice(seat)) ?? halves.find((seat) => !this.hasPad(seat)) ?? halves[0]!;
  }

  /** A key was pressed. seat: the half that has heard of it, where the next keys go as well. */
  pressKey(seat: Seat) {
    if (!this.isShared || this.keyboard) return;
    this.takeKeyboard([...this.halves].find((half) => !this.hasDevice(half)) ?? seat);
  }

  /** The mouse was pressed in this half. */
  click(seat: Seat) {
    if (this.isShared && !this.keyboard) this.takeKeyboard(seat);
  }

  private takeKeyboard(seat: Seat) {
    this.keyboard = seat;
    this.onChange();
  }

  // ---- changes by the players ----

  private give(index: number, seat: Seat) {
    if (index === KEYBOARD) {
      this.keyboard = seat;
      return;
    }
    const pad = this.pads.get(index);
    if (!pad) return;
    pad.seat = seat;
    this.memory.set(padKey(index, pad.id), seat);
  }

  /** Gives a device to a half. When that leaves the other half without any, it gets one back. */
  assign(index: number, seat: Seat) {
    const before = this.seatOf(index);
    if (!this.isShared || before === seat) return;
    const exchange = this.devicesOf(seat)[0];
    this.give(index, seat);
    if (before && !this.hasDevice(before) && exchange !== undefined) this.give(exchange, before);
    this.onChange();
  }

  /** Another half opens. Whoever is there already keeps the device in their hands, and everything else is free. */
  open(seat: Seat, inUse: number) {
    const [first] = this.halves;
    if (!first || first === seat) return;
    this.halves.add(seat);
    this.memory.clear();
    this.keyboard = 0;
    for (const pad of this.pads.values()) pad.seat = 0;
    this.give(inUse, first);
    this.onChange();
  }

  close(seat: Seat) {
    if (!this.isShared) return;
    this.halves.delete(seat);
    this.onChange();
  }
}

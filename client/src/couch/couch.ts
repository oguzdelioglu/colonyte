// The page around two games. It shows each of them in a frame, reads the gamepads and hands them to the half they belong
// to, and holds what both halves have to know of each other, see game/seat.ts.
import { LOGIN_MARK } from '../../../shared/login.ts';
import { padName } from '../game/pad-kinds.ts';
import {
  type Couch,
  EARS,
  type Ears,
  type Half,
  KEYBOARD,
  type Seat,
  type SeatDevice,
  type SeatPlayer,
  type SeatTask,
} from '../game/seat.ts';
import { load, prepareHalf, save } from '../ui/storage.ts';
import { Band } from './band.ts';
import { Doorway, otherOf } from './doorway.ts';
import { type CouchRecord, createScreenCode, saveRecord } from './record.ts';
import { Seats } from './seats.ts';

/** On a television a half is laid out for so many pixels from top to bottom, whatever its resolution is. */
const TV_HEIGHT = 540;
/** The second half does not wait for longer than this until the first one is ready. */
const LONGEST_TURN_MS = 6000;
const FOCUS_INTERVAL_MS = 250;
/** Parameters of the address that count for both halves. All others, like an invitation, are for the first player. */
const FOR_BOTH: ReadonlySet<string> = new Set(['auto', 'manual', 'q', 'lag', 'day', 'season', 'kind', 'sound']);
const TEXT_FIELD = 'input:not([type=range]), textarea';

interface Frame {
  readonly element: HTMLIFrameElement;
  half: Half | null;
  player: SeatPlayer | null;
  task: SeatTask | null;
  isReady: boolean;
}

function addressOf(seat: Seat): string {
  const query = new URLSearchParams(location.search);
  if (seat === 2) for (const key of [...query.keys()]) if (!FOR_BOTH.has(key)) query.delete(key);
  query.set('seat', String(seat));
  // the second half has asked for a login, otherwise everything is for the first one
  const isForSecond = location.hash === `${LOGIN_MARK}-2`;
  return `/?${query}${isForSecond === (seat === 2) ? location.hash : ''}`;
}

/** Somebody writes in the other half, for example a name for the child there. */
function isWriting({ contentDocument }: HTMLIFrameElement): boolean {
  return !!contentDocument?.hasFocus() && !!contentDocument.activeElement?.matches(TEXT_FIELD);
}

export class CouchPage implements Couch {
  private readonly root: HTMLElement;
  private readonly seats: Seats;
  private readonly frames = new Map<Seat, Frame>();
  private readonly doorway = new Doorway();
  private readonly band = new Band();
  readonly screen: string;
  private isSwapped: boolean;
  private isForTv = load('tv') === '1';
  private heard: Ears = EARS.find((ears) => ears === load('ears')) ?? 'apart';
  /** The second half waits here until the first one has been loaded. */
  private waiting: (() => void)[] = [];
  private gamepads: readonly (Gamepad | null)[] = [];

  constructor(root: HTMLElement, record: CouchRecord) {
    this.root = root;
    this.isSwapped = record.isSwapped;
    this.screen = record.screen || createScreenCode();
    this.seats = new Seats(record);
    this.seats.onChange = () => this.tellHalves();
    // the frames look for it as soon as they are loaded
    window.couch = this;
    for (const seat of record.halves) this.openFrame(seat);
    root.append(this.band.root);
    saveRecord(this.record);
    this.arrange();
    addEventListener('resize', () => this.arrange());
    addEventListener('keydown', () => this.seats.pressKey(1), true);
    this.readPads();
    setInterval(() => this.keepFocus(), FOCUS_INTERVAL_MS);
  }

  // ---- frames ----

  private openFrame(seat: Seat) {
    const element = document.createElement('iframe');
    element.title = `COLONYTE ${seat}`;
    element.src = addressOf(seat);
    this.frames.set(seat, { element, half: null, player: null, task: null, isReady: false });
    this.root.append(element);
  }

  enter(seat: Seat, half: Half) {
    const frame = this.frames.get(seat);
    const page = frame?.element.contentWindow;
    if (!frame || !page) return;
    Object.assign(frame, { half, player: null, isReady: false });
    this.tellTask(seat, null);
    this.doorway.clear(seat);
    page.addEventListener('keydown', () => this.seats.pressKey(seat), true);
    const click = ({ pointerType }: PointerEvent) => {
      if (pointerType !== 'touch') this.seats.click(seat);
    };
    page.addEventListener('pointerdown', click, true);
  }

  turnOf(seat: Seat): Promise<void> {
    const first = this.frames.get(otherOf(seat));
    if (seat === 1 || !first || first.isReady) return Promise.resolve();
    return new Promise((resolve) => {
      this.waiting.push(resolve);
      setTimeout(resolve, LONGEST_TURN_MS);
    });
  }

  tellReady(seat: Seat) {
    const frame = this.frames.get(seat);
    if (frame) frame.isReady = true;
    for (const next of this.waiting.splice(0)) next();
  }

  private get record(): CouchRecord {
    return { ...this.seats.record, isSwapped: this.isSwapped, screen: this.screen };
  }

  /** Something has changed that both halves have to know. */
  private tellHalves() {
    saveRecord(this.record);
    this.arrange();
    this.drawBand();
    for (const { half } of this.frames.values()) half?.onChange();
  }

  // ---- what both are doing ----

  tellTask(seat: Seat, task: SeatTask | null) {
    const frame = this.frames.get(seat);
    if (!frame) return;
    frame.task = task;
    if (this.drawBand()) this.tellHalves();
  }

  get hasBand() {
    return this.band.isNeeded;
  }

  /** Returns whether the halves have to make room for it, or get that room back. */
  private drawBand(): boolean {
    const [left, right] = this.isOnRight(1) ? ([2, 1] as const) : ([1, 2] as const);
    return this.band.show(this.frames.get(left)?.task ?? null, this.frames.get(right)?.task ?? null);
  }

  // ---- the halves ----

  get isShared() {
    return this.seats.isShared;
  }

  isOnRight(seat: Seat) {
    return this.isShared && (seat === 2) !== this.isSwapped;
  }

  swap() {
    this.isSwapped = !this.isSwapped;
    this.tellHalves();
  }

  add(inUse: number) {
    const [first] = this.frames.keys();
    if (!first || this.isShared) return;
    const seat = otherOf(first);
    prepareHalf(seat);
    this.openFrame(seat);
    this.seats.open(seat, inUse);
  }

  close(seat: Seat) {
    const frame = this.frames.get(seat);
    if (!frame || !this.isShared) return;
    frame.half?.onLeave();
    this.frames.delete(seat);
    this.doorway.clear(seat);
    // the button that was pressed may be in this frame
    setTimeout(() => frame.element.remove());
    this.seats.close(seat);
  }

  playerOf(seat: Seat) {
    return this.frames.get(seat)?.player ?? null;
  }

  turnToEnter(seat: Seat) {
    return this.doorway.enter(seat);
  }

  tellPlayer(seat: Seat, player: SeatPlayer | null) {
    const frame = this.frames.get(seat);
    if (frame && (player || frame.player)) {
      frame.player = player;
      this.tellHalves();
    }
    this.doorway.clear(seat);
  }

  reload() {
    for (const { half } of this.frames.values()) half?.onLeave();
    location.reload();
  }

  leaveFor(address: string) {
    for (const { half } of this.frames.values()) half?.onLeave();
    location.assign(address);
  }

  // ---- sound ----

  get ears() {
    return this.heard;
  }

  set ears(ears) {
    this.heard = ears;
    save('ears', ears);
    this.tellHalves();
  }

  // ---- size ----

  get isTv() {
    return this.isForTv;
  }

  set isTv(isForTv) {
    this.isForTv = isForTv;
    save('tv', isForTv ? '1' : '');
    this.tellHalves();
  }

  get scale() {
    return this.isForTv ? Math.max(1, innerHeight / TV_HEIGHT) : 1;
  }

  /** Puts the halves beside each other, or the only one over the whole screen. */
  private arrange() {
    const { isShared, scale } = this;
    const width = isShared ? Math.floor(innerWidth / 2) : innerWidth;
    for (const [seat, { element }] of this.frames)
      Object.assign(element.style, {
        left: `${this.isOnRight(seat) ? innerWidth - width : 0}px`,
        width: `${width / scale}px`,
        height: `${innerHeight / scale}px`,
        transform: scale === 1 ? '' : `scale(${scale})`,
      });
    this.root.classList.toggle('shared', isShared);
    this.root.classList.toggle('tv-page', this.isForTv);
    this.root.style.setProperty('--scale', String(scale));
  }

  // ---- devices ----

  /** Only this page reads the gamepads, once in every frame of the screen. */
  private readonly readPads = () => {
    requestAnimationFrame(this.readPads);
    this.gamepads = navigator.getGamepads?.() ?? [];
    const connected = this.gamepads.filter((pad): pad is Gamepad => !!pad?.connected);
    const states = connected.map(({ index, id, buttons }) => ({
      index,
      id,
      isPressed: buttons.some(({ pressed }) => pressed),
    }));
    this.seats.look(states, performance.now());
  };

  padsOf(seat: Seat) {
    return this.gamepads.map((pad) => (pad && this.seats.canRead(pad.index, seat) ? pad : null));
  }

  hasKeyboard(seat: Seat) {
    return this.seats.seatOf(KEYBOARD) === seat;
  }

  hasDevice(seat: Seat) {
    return this.seats.hasDevice(seat);
  }

  get devices(): SeatDevice[] {
    return this.seats.devices.map((index) => ({
      index,
      name: index === KEYBOARD ? '' : padName(this.gamepads[index]?.id ?? ''),
      seat: this.seats.seatOf(index),
    }));
  }

  assign(index: number, seat: Seat) {
    this.seats.assign(index, seat);
  }

  /** The keys go to the half that has the focus. A click in the other one, or on the edge, takes it away for a moment. */
  private keepFocus() {
    const owner = this.seats.seatOf(KEYBOARD);
    const frame = owner && this.frames.get(owner);
    if (!frame || !document.hasFocus() || document.activeElement === frame.element) return;
    for (const other of this.frames.values()) if (other !== frame && isWriting(other.element)) return;
    frame.element.contentWindow?.focus();
  }
}

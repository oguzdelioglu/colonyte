// Two players at one screen. The page /couch/ shows this game twice, side by side: each half is a whole game of its own,
// and this page may be one of them. What both have in common is held by the page around them, see couch/couch.ts: who plays
// with what, how large the halves are, and who is in the game already.

/** The half of the first player, who begins on the left, and that of the second one. */
export type Seat = 1 | 2;

/** Number of keyboard and mouse, which belong together. Gamepads have the numbers that the browser gives them. */
export const KEYBOARD = -1;

/** Something to play with. seat: the half it belongs to, 0 as long as nobody has used it. */
export interface SeatDevice {
  index: number;
  /** Name of a gamepad. */
  name: string;
  seat: Seat | 0;
}

/**
 * Who is heard in which ear: apart: everyone in the ear of their own side, swapped: the other way round,
 * together: both players in both ears.
 */
export const EARS = ['apart', 'swapped', 'together'] as const;
export type Ears = (typeof EARS)[number];

/** Somebody who is in the game. invite: the code that leads to them. */
export interface SeatPlayer {
  name: string;
  invite: string;
}

/** What somebody is doing, for the strip between the halves, see couch/band.ts. In the language of their own half. */
export interface SeatTask {
  /** The same for both when they share a task, and when they learn the same side by side. */
  key: string;
  /** Shared with the party, or a task for two. */
  isCommon: boolean;
  title: string;
  count: string;
  /** 0..1 */
  progress: number;
  /** It has just been finished. */
  isDone: boolean;
  /** A window reaches under the strip. */
  isCovered: boolean;
  /** The party, this player first. share: what each of them has done for a shared task, as a share of its goal. */
  players: { name: string; color: string; share: number }[];
}

/** What the page around a half tells it. */
export interface Half {
  /** Devices, size or the player of the other half are not the same as before. */
  onChange(): void;
  /** The whole page is about to be loaded again. */
  onLeave(): void;
}

/** The page around the halves. */
export interface Couch {
  /** Called once by every half. */
  enter(seat: Seat, half: Half): void;
  /** Loading takes all the power of a computer, so the second half waits until the first one is through. */
  turnOf(seat: Seat): Promise<void>;
  tellReady(seat: Seat): void;

  // ---- what they play with ----
  /** The gamepads, with null in the place of those that belong to the other half. */
  padsOf(seat: Seat): readonly (Gamepad | null)[];
  hasKeyboard(seat: Seat): boolean;
  hasDevice(seat: Seat): boolean;
  readonly devices: readonly SeatDevice[];
  assign(index: number, seat: Seat): void;

  // ---- the halves ----
  /** Both halves are open. */
  readonly isShared: boolean;
  isOnRight(seat: Seat): boolean;
  /** The halves change places. Whoever plays keeps what they play with. */
  swap(): void;
  /** Another player joins. inUse: the device of the one who is there already. */
  add(inUse: number): void;
  /** This player leaves, and the other half fills the screen. */
  close(seat: Seat): void;
  /** Who plays in the half, or null while nobody is in the game there. */
  playerOf(seat: Seat): SeatPlayer | null;
  /** Two who begin in the same moment enter the game one after the other, so the second one knows who is there. */
  turnToEnter(seat: Seat): Promise<void>;
  /** The player is in the game, or null: not any more, or not after all. */
  tellPlayer(seat: Seat, player: SeatPlayer | null): void;
  /** Tells the server that both halves are at the same screen. It is not stored there. */
  readonly screen: string;
  tellTask(seat: Seat, task: SeatTask | null): void;
  /** The strip between the halves needs room at the bottom. */
  readonly hasBand: boolean;

  // ---- sound ----
  ears: Ears;

  // ---- the screen ----
  /** A television: everything is larger, with a margin that it may cut off. */
  isTv: boolean;
  /** So much larger than in any other window is the picture of a half. */
  readonly scale: number;
  reload(): void;
  /** The whole tab goes to another page. */
  leaveFor(address: string): void;
}

declare global {
  interface Window {
    couch?: Couch;
  }
}

function findCouch(): { couch: Couch; seat: Seat } | null {
  if (typeof window === 'undefined' || window.parent === window) return null;
  const seat = Number(new URLSearchParams(location.search).get('seat'));
  try {
    const { couch } = window.parent;
    return couch && (seat === 1 || seat === 2) ? { couch, seat } : null;
  } catch {
    // the frame of somebody else
    return null;
  }
}

const place = findCouch();

/** The page around this half, or null where the game has the screen for itself. */
export const couch = place?.couch ?? null;
/** This half, or 0 where there is only one game. */
export const seat: Seat | 0 = place?.seat ?? 0;

/** The window of the tab: this one, or that of the page around both halves. */
export const topWindow: Window & typeof globalThis = couch
  ? (window.parent as Window & typeof globalThis)
  : globalThis.window;

const other = (one: Seat): Seat => (one === 1 ? 2 : 1);
const listeners: (() => void)[] = [];
const farewells: (() => void)[] = [];
let isLeaving = false;

/** Whether another game stands beside this one. */
export const isHalf = () => !!couch?.isShared;
export const isOnRight = () => !!couch && !!seat && couch.isOnRight(seat);
export const isTv = () => !!couch?.isTv;
/** Whether the strip between the halves needs room at the bottom. */
export const hasBand = () => isHalf() && !!couch?.hasBand;
/** Whether keyboard and mouse belong to this player. */
export const hasKeyboard = () => !couch || !seat || couch.hasKeyboard(seat);
/** Pixels to draw for one of this page, at most `limit` of an ordinary window. A television shows everything larger. */
export const pixelRatio = (limit: number) => Math.min(devicePixelRatio, limit) * (couch?.scale ?? 1);
/** Whether this player has a gamepad. */
export const hasPad = () => !couch || !seat || couch.padsOf(seat).some(Boolean);
/** Whether this gamepad belongs to the player of the other half. */
export const isInOtherHands = (index: number) =>
  !!couch?.devices.some((device) => device.index === index && device.seat !== seat);
/** Whether this player has anything to play with. */
export const hasDevice = () => !couch || !seat || couch.hasDevice(seat);
/** The player on the other side, as soon as they are in the game. */
export const neighbour = () => (couch?.isShared && seat ? couch.playerOf(other(seat)) : null);

/** The only ear that hears the player of a half: -1 the left one, 1 the right one. 0: both ears hear both players. */
export function earOf(one: Seat): -1 | 0 | 1 {
  if (!couch?.isShared || couch.ears === 'together') return 0;
  return couch.isOnRight(one) === (couch.ears === 'apart') ? 1 : -1;
}

/** Of two halves that are heard together only one plays nature and music: the first one with a player. */
function leadsSound(): boolean {
  if (!couch?.isShared) return true;
  const isSecondAlone = !couch.playerOf(1) && !!couch.playerOf(2);
  return isSecondAlone === (seat === 2);
}

/** How this half is heard. leads: nature and music sound in it. */
export function hearing(isInMenu: boolean) {
  const ear = seat ? earOf(seat) : 0;
  const ownSide = isOnRight() ? 1 : -1;
  const leads = leadsSound();
  if (!ear) return { ear, side: isHalf() ? ownSide : 0, leads } as const;
  // as long as nobody plays, one music is for both
  const isWaitingTogether = isInMenu && !neighbour();
  if (isWaitingTogether) return { ear: leads ? 0 : ear, side: 0, leads } as const;
  return { ear, side: 0, leads: true } as const;
}

/** Calls the listener when devices, size or the other player have changed. */
export const onSeat = (listener: () => void) => {
  listeners.push(listener);
};

// ---- to another page while the life goes on ----

/** Calls the listener before the page is left on purpose, for a new version or another view. */
export const beforeLeaving = (listener: () => void) => {
  farewells.push(listener);
};
/** The page is left on purpose, so nobody has to be asked. */
export const isLeavingOnPurpose = () => isLeaving;

function prepareToLeave() {
  isLeaving = true;
  for (const farewell of farewells) farewell();
}

/** Loads the whole page again. Whoever plays is back in the game without the start screen. */
export function reloadPage() {
  if (couch) {
    couch.reload();
    return;
  }
  prepareToLeave();
  location.reload();
}

export function leaveFor(address: string) {
  prepareToLeave();
  location.assign(address);
}

/** To the page of somebody else, for example to sign in. The other half of the screen leaves as well, and comes back. */
export function leaveTab(address: string) {
  // whoever turns back with the button of the browser may find the page as it was left, without a connection
  topWindow.addEventListener('pageshow', ({ persisted }) => {
    if (persisted) topWindow.location.reload();
  });
  if (couch) {
    couch.leaveFor(address);
    return;
  }
  leaveFor(address);
}

if (couch && seat)
  couch.enter(seat, {
    onChange: () => {
      for (const listener of listeners) listener();
    },
    onLeave: prepareToLeave,
  });

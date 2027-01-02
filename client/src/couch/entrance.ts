// The ways to the page with two halves: from the start screen, the pause and the settings.
import { deviceInUse } from '../game/device.ts';
import { pads } from '../game/pads.ts';
import { couch, isHalf, KEYBOARD, leaveFor, topWindow } from '../game/seat.ts';
import { pageAddress } from '../platform/addresses.ts';
import { load, save } from '../ui/storage.ts';
import { type CouchRecord, saveRecord } from './record.ts';
import { padKey } from './seats.ts';

const PATH = pageAddress('/couch/');
/** On a narrower screen nobody would see much in half of it. */
const MIN_WIDTH = 900;

/** Two players need a large screen and two devices. Phones and tablets are for one. */
export const canShareScreen = () => !matchMedia('(pointer:coarse)').matches && topWindow.innerWidth >= MIN_WIDTH;

/** Whether somebody can join right now. */
export const hasRoomBeside = () => !isHalf() && canShareScreen();

const recordOf = (halves: CouchRecord['halves'], pad: Gamepad | null): CouchRecord => ({
  halves,
  keyboard: pad ? 0 : 1,
  pads: pad ? { [padKey(pad.index, pad.id)]: 1 } : {},
  isSwapped: false,
  screen: '',
});

/** Another player joins. Whoever is here keeps the device in their hands, and a life goes on. */
export function addPlayer() {
  const pad = deviceInUse() === 'pad' ? pads.raw : null;
  if (couch) {
    couch.add(pad?.index ?? KEYBOARD);
    return;
  }
  saveRecord(recordOf([1, 2], pad));
  leaveFor(PATH + location.search);
}

// ---- television ----

export const isForTv = () => load('tv') === '1';

/** Everything is larger on a television. That is the work of the page around the halves, also for a single player. */
export function setForTv(isOn: boolean) {
  if (couch) {
    couch.isTv = isOn;
    return;
  }
  save('tv', isOn ? '1' : '');
  if (!isOn) return;
  saveRecord(recordOf([1], null));
  leaveFor(PATH + location.search);
}

/** The start page on a television. Returns whether the page is left. */
export function goToCouchOnTv(): boolean {
  if (couch || !isForTv()) return false;
  saveRecord(recordOf([1], null));
  location.replace(PATH + location.search + location.hash);
  return true;
}

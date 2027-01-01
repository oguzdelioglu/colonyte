// What the page around the two halves remembers as long as its tab is open. The start page writes the first record before
// it opens that page, so that whoever is there already keeps the device in their hands.
import type { Seat } from '../game/seat.ts';
import type { SeatRecord } from './seats.ts';

const KEY = 'colonyte.couch';

export interface CouchRecord extends SeatRecord {
  /** The first player sits on the right. */
  isSwapped: boolean;
}

const isSeat = (value: unknown): value is Seat => value === 1 || value === 2;

/** The record of a saved text, or null when it makes no sense. */
export function readText(text: string | null): CouchRecord | null {
  try {
    const { halves, keyboard, pads, isSwapped } = JSON.parse(text ?? '') as Record<string, unknown>;
    const open = [...new Set(Array.isArray(halves) ? halves.filter(isSeat) : [])];
    if (!open.length) return null;
    const known = Object.entries(pads ?? {}).filter((entry): entry is [string, Seat] => isSeat(entry[1]));
    return {
      halves: open,
      keyboard: isSeat(keyboard) ? keyboard : 0,
      pads: Object.fromEntries(known),
      isSwapped: isSwapped === true,
    };
  } catch {
    return null;
  }
}

export function readRecord(): CouchRecord | null {
  try {
    return readText(sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function saveRecord(record: CouchRecord) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(record));
  } catch {
    // Storage is blocked: after a reload both players press a button once more.
  }
}

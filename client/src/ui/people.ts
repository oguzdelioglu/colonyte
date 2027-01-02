// The people of a household who play in the same browser. Each has an account, a name and settings of their own. Quality,
// sound and language belong to the device.
import { type KeyHolder, MAX_PEOPLE } from '../../../shared/people.ts';
import { isHalf } from '../game/seat.ts';
import {
  clearPerson,
  FIRST_PERSON,
  GUEST,
  isGuest,
  load,
  loadOf,
  NOBODY,
  personBeside,
  personInUse,
  save,
  saveOf,
  usePerson,
} from './storage.ts';
import { settings } from './store.ts';

export interface Person {
  id: string;
  name: string;
  /** Plays without chat, invitations and ranking, and only as a bee, see server/game/children.ts. */
  isChild: boolean;
}

/** The first person, and the numbers of the others. */
const PLACES = [FIRST_PERSON, ...Array.from({ length: MAX_PEOPLE - 1 }, (_, index) => String(index + 2))];

const isKnown = (id: string) => !!loadOf(id, 'token') || !!loadOf(id, 'name');

/** Everybody who has played in this browser. */
export const knownPeople = (): Person[] =>
  PLACES.filter(isKnown).map((id) => ({ id, name: loadOf(id, 'name'), isChild: loadOf(id, 'child') === '1' }));

/** Everybody whose account is open in this browser. */
export const keyHolders = (): KeyHolder[] =>
  PLACES.filter((id) => loadOf(id, 'token')).map((id) => ({
    key: loadOf(id, 'token'),
    name: loadOf(id, 'name'),
    ...(loadOf(id, 'child') === '1' ? { child: 1 } : {}),
  }));
export const allKeys = (): string[] => keyHolders().map(({ key }) => key);

/** Nobody has said yet who plays. */
export const isUnknown = () => personInUse() === NOBODY;

/** Whether this person plays in the other half of the screen right now. */
export const isBeside = (id: string) => isHalf() && id === personBeside();

/** Whether what happens now is forgotten with the window. */
export const isVisitor = () => isGuest(personInUse());

export const hasRoomForPeople = () => PLACES.some((id) => !isKnown(id) && !isBeside(id));

// ---- the profile of a child ----

let isChildNow = load('child') === '1';
/**
 * The age from which the chat is open, for somebody who is younger, otherwise 0; see shared/chat-rules.ts. The server
 * says so when the game begins.
 */
let chatOpensLater = 0;
const listeners: (() => void)[] = [];

/** Whether the player is a child, as far as this page knows. */
export const isChild = () => isChildNow;

/** Whether this player can write in the chat and read it. */
export const mayChat = () => settings.chat && !isChildNow && !chatOpensLater;

/** With which age the player can use the chat; 0: it is open already. */
export const chatOpensAt = () => chatOpensLater;

/** Whether the player is a child, or has said that they are too young for the chat: nobody counts what they do. */
export const isSpared = () => isChildNow || load('young') === '1';

/** Calls the listener when somebody else plays, or when the server has told something new about who it is. */
export const onPerson = (listener: () => void) => {
  listeners.push(listener);
};

/** Somebody else plays in this page from now on. */
export function readPerson() {
  isChildNow = load('child') === '1';
  chatOpensLater = 0;
  for (const listener of listeners) listener();
}

/** What the server says about this account. */
export function noteChild(isOne: boolean) {
  save('child', isOne ? '1' : '');
  if (isOne !== isChildNow) readPerson();
}

/** What the server says about the age of this player. opensAt: see chatOpensAt. */
export function noteChatGate(opensAt: number, isYoung: boolean) {
  if (opensAt === chatOpensLater && isYoung === (load('young') === '1')) return;
  save('young', isYoung ? '1' : '');
  chatOpensLater = opensAt;
  for (const listener of listeners) listener();
}

/** A place for somebody new. Returns whether there was one. */
export function useNewPerson(isNewChild: boolean): boolean {
  const id = PLACES.find((place) => !isKnown(place) && !isBeside(place));
  if (id === undefined) return false;
  clearPerson(id);
  if (isNewChild) saveOf(id, 'child', '1');
  usePerson(id);
  return true;
}

export function useGuest() {
  clearPerson(GUEST);
  usePerson(GUEST);
}

/**
 * A code has brought a key. Its account gets a place of its own on the list, or the place in use when nobody has it yet
 * or when there is no other one. Returns false when somebody plays with that account in the other half of the screen.
 */
export function makePlaceFor({ key, name, child }: KeyHolder): boolean {
  const known = PLACES.find((id) => loadOf(id, 'token') === key);
  if (known !== undefined) {
    if (isBeside(known)) return false;
    usePerson(known);
    return true;
  }
  const isFree = !isUnknown() && !isVisitor() && !load('token');
  if (!isFree) useNewPerson(false);
  save('token', key);
  save('name', name);
  save('child', child ? '1' : '');
  return true;
}

/** What the server has to know of this browser before it hands out keys. own: of the one who plays, also of a guest. */
export const browserKeys = (own: string) => ({
  keys: [...new Set([...allKeys(), own])].filter(Boolean),
  room: PLACES.filter((id) => !isKnown(id) && !isBeside(id)).length,
});

/** The place on the list of whoever has this key, or null. */
export const placeOfKey = (key: string): string | null => PLACES.find((id) => loadOf(id, 'token') === key) ?? null;

/** A login has brought these people. Whoever plays here stays where they are. Returns how many have found no place. */
export function addPeople(people: readonly KeyHolder[]): number {
  let left = 0;
  for (const { key, name, child } of people) {
    if (loadOf(personInUse(), 'token') === key) continue;
    const id = placeOfKey(key) ?? PLACES.find((place) => !isKnown(place) && !isBeside(place));
    if (id === undefined) {
      left++;
      continue;
    }
    saveOf(id, 'token', key);
    if (name) saveOf(id, 'name', name);
    saveOf(id, 'child', child ? '1' : '');
  }
  return left;
}

/** Takes somebody off the list. Returns the key of their account, which this browser does not have any more. */
export function forgetPerson(id: string): string {
  const key = loadOf(id, 'token');
  clearPerson(id);
  return key;
}

/** Everybody is back after the browser had emptied its storage. */
export function restorePeople(people: readonly KeyHolder[]) {
  for (const [index, { key, name, child }] of people.slice(0, MAX_PEOPLE).entries()) {
    const id = PLACES[index]!;
    saveOf(id, 'token', key);
    saveOf(id, 'name', name);
    saveOf(id, 'child', child ? '1' : '');
  }
}

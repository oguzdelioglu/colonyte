// Storage of the browser. The game also works in a private window or when storage is blocked. Several people can play in
// one browser, see people.ts: what is listed in PERSONAL exists once for each of them, everything else belongs to the
// device.
import { type Seat, seat } from '../game/seat.ts';

const PREFIX = 'colonyte.';
/** Account and name, what somebody has seen already, and how they like to play. */
const PERSONAL: ReadonlySet<string> = new Set([
  'token',
  'name',
  'child',
  'young',
  'tour',
  'tips',
  'flown',
  'again',
  'own',
  'synced',
  'logins',
  'goals',
]);

/** The first person of a browser. Their keys carry no number: they are older than the others. */
export const FIRST_PERSON = '';
/** Nobody has said yet who plays. Nothing is saved. */
export const NOBODY = '?';
/** Somebody who plays only until the window is closed. The two halves of the screen can each have a guest. */
export const GUEST = seat === 2 ? 'guest2' : 'guest';

/** Under these names the browser remembers who plays: in the whole screen or the first half, and in the second half. */
const WHO = ['who', 'who2'] as const;
const [OWN_WHO, OTHER_WHO] = seat === 2 ? [WHO[1], WHO[0]] : WHO;

export const isGuest = (person: string) => person.startsWith('guest');

/** What a guest does is forgotten with the window. */
const areaOf = (person: string) => (isGuest(person) ? sessionStorage : localStorage);

function addressOf(key: string, person: string): [area: Storage, address: string] {
  if (!PERSONAL.has(key)) return [localStorage, PREFIX + key];
  return [areaOf(person), `${PREFIX}${person && `${person}.`}${key}`];
}

/** The saved value of a person, or '' when there is none. */
export function loadOf(person: string, key: string): string {
  try {
    const [area, address] = addressOf(key, person);
    return area.getItem(address) ?? '';
  } catch {
    return '';
  }
}

/** Saves a value for a person; an empty one removes the entry. */
export function saveOf(person: string, key: string, value: string) {
  if (person === NOBODY && PERSONAL.has(key)) return;
  try {
    const [area, address] = addressOf(key, person);
    if (value) area.setItem(address, value);
    else area.removeItem(address);
  } catch {
    // Storage is blocked: the value lives until the page closes.
  }
}

/** Calls the listener when another page of the game has saved this value: another tab, or the other half of the screen. */
export function onSavedElsewhere(key: string, listener: () => void) {
  globalThis.addEventListener?.('storage', (event: StorageEvent) => {
    if (event.key === PREFIX + key) listener();
  });
}

/** Removes everything that is saved for a person. */
export function clearPerson(person: string) {
  for (const key of PERSONAL) saveOf(person, key, '');
}

// ---- who plays in this page ----

function readWho(name: string): string | null {
  try {
    return sessionStorage.getItem(PREFIX + name) ?? localStorage.getItem(PREFIX + name);
  } catch {
    return null;
  }
}

function writeWho(name: string, next: string) {
  try {
    sessionStorage.setItem(PREFIX + name, next);
  } catch {
    // Storage is blocked: the next page asks again.
  }
}

/** The last one who has played here. Only the second half has to ask when there was nobody. */
let person = readWho(OWN_WHO) ?? (seat === 2 ? NOBODY : FIRST_PERSON);

export const personInUse = () => person;
/** Who sits in the other half of the screen. */
export const personBeside = () => readWho(OTHER_WHO) ?? (seat === 2 ? FIRST_PERSON : NOBODY);

/**
 * For the page around the halves, before this one opens: when the last person there sits in the other half by now, the
 * newcomer has to say who they are.
 */
export function prepareHalf(half: Seat) {
  const [own, other] = half === 2 ? [WHO[1], WHO[0]] : WHO;
  const first = half === 2 ? NOBODY : FIRST_PERSON;
  if ((readWho(own) ?? first) === (readWho(other) ?? FIRST_PERSON)) writeWho(own, NOBODY);
}

/** For the page around the halves: the one who plays in the second half goes on in the whole screen. */
export const takeWholeScreen = () => writeWho(WHO[0], readWho(WHO[1]) ?? FIRST_PERSON);

/** From now on this page belongs to this person. Other tabs stay as they are. */
export function usePerson(next: string) {
  person = next;
  writeWho(OWN_WHO, next);
}

/** This person plays: the next visit begins with them. */
export function keepPerson() {
  usePerson(person);
  if (!isGuest(person) && person !== NOBODY) save(OWN_WHO, person);
}

/** The saved value, or '' when there is none. */
export const load = (key: string): string => loadOf(person, key);

/** Saves a value; an empty one removes the entry. */
export const save = (key: string, value: string) => saveOf(person, key, value);

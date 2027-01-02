// Which moments of the game are counted.
import { Mode } from '../../../shared/actions.ts';
import { Flag } from '../../../shared/protocol.ts';
import { deviceInUse, onDevice } from '../game/device.ts';
import type { FlightCheck } from '../game/flight-check.ts';
import { pads } from '../game/pads.ts';
import { couch, isTv, KEYBOARD, neighbour, onSeat } from '../game/seat.ts';
import type { Session } from '../game/session.ts';
import type { Net } from '../net/net.ts';
import { load, save } from '../ui/storage.ts';
import { countMilestone, isCounted, type Side } from './analytics.ts';

const HORNET = 1;
const FLIGHT_CHECK_MS = 2000;
/** The levels of a lineage, and of a family, that show how far players come. */
const COUNTED_LEVELS = [1, 5, 10, 20, 30, 50, 100];
const countedLevels = (from: number, to: number) => COUNTED_LEVELS.filter((level) => from < level && level <= to);
/** The first times in a visit show what keeps players on the ground. */
const MAX_REFUSED_FLIGHTS = 6;
/** One fault can repeat in every frame. */
const MAX_ERRORS = 3;
const MAX_ERROR_LENGTH = 200;

export const sideOf = (kind: number): Side => (kind === HORNET ? 'hornet' : 'bee');

export const countNewStart = (kind: number) => countMilestone('join_game', { side: sideOf(kind) });

export function watchMilestones(net: Net, session: Session) {
  net.listen('done', ({ k, tale }) => {
    countMilestone('duty_done', { duty: k });
    if (tale) countMilestone('chapter_done', { adventure: tale[0], chapter: tale[1] + 1 });
  });
  net.listen('evend', ({ k, ok }) => countMilestone('world_event_end', { world_event: k, won: ok }));
  net.listen('kin', ({ lv, from }) => {
    // a lineage that is older than its levels is told how far it has come: nobody has reached anything then
    if (from < 0) return;
    for (const level of countedLevels(from, lv)) countMilestone('lineage_level', { level });
  });
  net.listen('bond', ({ lv: step }) => countMilestone('bond_step', { step }));
  net.listen('goal', ({ k, family }) => countMilestone('goal_reached', { goal: k, family: !!family }));
  net.listen('death', ({ card }) =>
    countMilestone('life_end', { side: sideOf(card.kind), cause: card.cause, age_days: Math.floor(card.age) }),
  );
  watchFamilies(net);
  watchNextLives(net);
  if (!isCounted()) return;
  watchGamepad();
  watchSecondPlayer();
  watchErrors();
  if (!load('flown')) watchFirstFlight(net, session);
}

/** What keeps players on the ground, for how long, and whether they fly in the end. */
export function watchFlightCheck(flight: FlightCheck) {
  let count = 0;
  flight.onEnd = (reason, seconds, hasTakenOff) => {
    if (count++ < MAX_REFUSED_FLIGHTS)
      countMilestone('flight_refused', { reason, seconds: Math.round(seconds), took_off: hasTakenOff });
  };
}

/** How families come about: by hand, or because the game has asked two players who are together again and again. */
function watchFamilies(net: Net) {
  let offeredUntil = 0;
  net.listen('familyask', ({ offer, s }) => {
    offeredUntil = offer ? performance.now() + s * 1000 : 0;
  });
  net.listen('familynews', ({ k }) => {
    const isOffer = performance.now() < offeredUntil;
    if (k === 'founded') countMilestone('family_founded', { how: isOffer ? 'offer' : 'hand' });
    if (k === 'youJoined') countMilestone('family_joined', { how: isOffer ? 'offer' : 'invitation' });
  });
  net.listen('familylevel', ({ lv, from }) => {
    for (const level of countedLevels(from, lv)) countMilestone('family_level', { level });
  });
}

/** How many players go on after a life, and how fast. */
function watchNextLives(net: Net) {
  let endedAt = 0;
  net.listen('death', () => {
    endedAt = performance.now();
  });
  net.listen('welcome', ({ kind, lives }) => {
    if (!endedAt) return;
    countMilestone('next_life', {
      side: sideOf(kind),
      lives,
      seconds: Math.round((performance.now() - endedAt) / 1000),
    });
    endedAt = 0;
  });
}

/** Counts once in a visit that a gamepad is in use. */
function watchGamepad() {
  let isKnown = false;
  const look = () => {
    if (isKnown || deviceInUse() !== 'pad') return;
    isKnown = true;
    countMilestone('gamepad_used', { pad: pads.kind });
  };
  look();
  onDevice(look);
}

/** Counts once in a visit that two people play at one screen. */
function watchSecondPlayer() {
  let isKnown = false;
  onSeat(() => {
    if (isKnown || !neighbour()) return;
    isKnown = true;
    const hasKeys = couch?.devices.some(({ index, seat }) => index === KEYBOARD && seat > 0);
    countMilestone('two_players', { devices: hasKeys ? 'keys_and_gamepad' : 'two_gamepads', tv: isTv() });
  });
}

function watchFirstFlight(net: Net, session: Session) {
  const timer = setInterval(() => {
    const { self } = net;
    if (!self || self.mode !== Mode.fly || self.flags & Flag.inside) return;
    clearInterval(timer);
    save('flown', '1');
    countMilestone('first_flight', { side: sideOf(session.kind) });
  }, FLIGHT_CHECK_MS);
}

function watchErrors() {
  let count = 0;
  const report = (message: string) => {
    if (count++ < MAX_ERRORS) countMilestone('game_error', { message: message.slice(0, MAX_ERROR_LENGTH) });
  };
  addEventListener('error', ({ message, filename }) => {
    // extensions of the browser fail in the same window
    if (filename.startsWith(location.origin)) report(message);
  });
  addEventListener('unhandledrejection', ({ reason }) => report(String(reason?.message ?? reason)));
}

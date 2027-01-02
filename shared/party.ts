// Rules of the party that server and page share.
import type { BondInfo } from './bond.ts';

/** Players in one party at most. */
export const PARTY_SIZE = 6;
/** Seconds to answer an invitation. */
export const INVITATION_SECONDS = 45;

/** What the player sees of a member at any distance. */
export const MateState = { fine: 0, inside: 1, down: 2, dead: 3 } as const;

/** Why something about the party has happened or could not happen. */
export type PartyNews =
  | 'joined'
  | 'youJoined'
  | 'left'
  | 'youLeft'
  | 'removed'
  | 'youRemoved'
  | 'invited'
  | 'declined'
  | 'full'
  | 'busy'
  | 'wait'
  | 'gone'
  /** The other one takes no invitations, from nobody or not from the player. */
  | 'closed'
  | 'friendAsked'
  | 'friends'
  | 'friendHere'
  | 'friendsFull'
  | 'blocked'
  /** From now on all of them have the same task, or everyone has one of their own again. */
  | 'shareOn'
  | 'shareOff';

/** What becomes of the work that a party shares. It comes with the name of the one it is about. */
export type TeamNews =
  /** somebody did not want it, or has chosen something else */
  | 'skipped'
  | 'chosen'
  /** it was finished without the player */
  | 'missed';

export interface PartyMember {
  /** Number within the party. It stays the same when the player reconnects or begins a new life. */
  n: number;
  /** The being in the world, or 0 while the player is not connected. */
  id: number;
  name: string;
  /** What connects the member with the player; not for the player itself. */
  bond?: BondInfo;
}

/** Place and state of a member: number, x, y, z, health in percent, MateState, 1 if it is too cold to take off. */
export type MatePlace = [n: number, x: number, y: number, z: number, hp: number, state: number, cold?: 1];

/** Someone who can be invited. */
export interface PartyCandidate {
  id: number;
  name: string;
  /** Distance in cm. */
  far: number;
  /** Already in another party. */
  busy?: 1;
}

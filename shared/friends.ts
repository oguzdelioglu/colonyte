// Friends and blocked players: what server and page share.

export const MAX_FRIENDS = 100;
/** Seconds in which the question for a friendship stays on the screen. After that it waits in the window. */
export const FRIEND_ASK_SECONDS = 45;

/**
 * What somebody is to the player: a friend, asked by the player, asking the player, or blocked. Blocked players can
 * neither invite the player nor ask for a friendship, and they are not told.
 */
export type Relation = 'friend' | 'asked' | 'asks' | 'blocked';

/** Who can invite the player to a party. Blocked players never can. */
export const INVITERS = ['all', 'friends', 'none'] as const;
export type Inviters = (typeof INVITERS)[number];

export interface FriendInfo {
  /** Names the player in requests. It is no secret and opens nothing. */
  key: string;
  name: string;
  is: Relation;
  /** The being in the world, or 0 while the player is not connected. */
  id: number;
  /** See `Kind`. */
  kind: number;
}

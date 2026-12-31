// Bans by the admin, which stay over restarts: of an account, of a network, or of both. The guard (guard.ts) bans on its
// own and only for hours. The address itself is not stored, only a code made from it with a secret of this server.
import { createHmac, randomBytes } from 'node:crypto';
import type { Ban } from '../shared/admin.ts';
import { networkOf } from './guard.ts';
import { hashOf, type Store } from './persist.ts';

/** Somebody who was taken out of the game cannot come back at once. */
const KICK_MS = 60_000;
const SECRET_KEY = 'networkSecret';
const HOUR_MS = 3600_000;
/** The page asks again after this time at the latest: the ban may have been lifted. */
const MAX_RETRY_SECONDS = 600;

export interface BanOrder {
  /** the account, as the database knows it */
  player: string;
  /** an address, or '' */
  address: string;
  name: string;
  reason: string;
  /** 0: for good */
  hours: number;
}

export class Moderation {
  private readonly store: Store;
  private readonly secret: string;
  private readonly kicked = new Map<string, number>();

  constructor(store: Store) {
    this.store = store;
    this.secret = store.world<string>(SECRET_KEY) ?? randomBytes(32).toString('hex');
    store.setWorld(SECRET_KEY, this.secret);
  }

  /** The same code for everyone in a network. */
  codeOf(address: string): string {
    return createHmac('sha256', this.secret).update(networkOf(address)).digest('hex');
  }

  ban({ player, address, name, reason, hours }: BanOrder) {
    const now = Date.now();
    const until = hours ? now + hours * HOUR_MS : 0;
    this.store.addBan({ player, network: address && this.codeOf(address), name, reason, at: now, until });
  }
  lift(id: number): boolean {
    return this.store.removeBan(id);
  }
  list(): Ban[] {
    return this.store.bans();
  }

  /** The ban of an account, by the key of the player. */
  banOfPlayer(token: string): Ban | null {
    return token ? this.store.findBan('player', hashOf(token)) : null;
  }
  banOfNetwork(address: string): Ban | null {
    return this.store.findBan('network', this.codeOf(address));
  }

  kick(token: string) {
    this.kicked.set(hashOf(token), Date.now() + KICK_MS);
  }
  wasKicked(token: string): boolean {
    return (this.kicked.get(hashOf(token)) ?? 0) > Date.now();
  }

  /** From time to time: forgets what is over. */
  tidy() {
    const now = Date.now();
    this.store.removeOldBans(now);
    for (const [player, until] of this.kicked) if (until <= now) this.kicked.delete(player);
  }
}

/** What a banned page is told. `s`: seconds until it may connect again, 0 when the connection stays. */
export const banMessage = ({ until, reason }: Ban, isDisconnected: boolean) => ({
  t: 'refused',
  why: 'excluded',
  s: isDisconnected ? retrySeconds(until) : 0,
  until,
  reason,
});

function retrySeconds(until: number): number {
  if (!until) return MAX_RETRY_SECONDS;
  return Math.min(MAX_RETRY_SECONDS, Math.max(1, Math.ceil((until - Date.now()) / 1000)));
}

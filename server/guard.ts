// Keeps one network from taking over the meadow: limits for connections, players and new lives of an address, and a
// ban for a while after nonsense or floods. Several people can share one address (a family, a school, a mobile network),
// so the limits leave room for them. The guard keeps addresses only in memory and never logs them.
import { isIPv6 } from 'node:net';
import { isLoopback } from './net.ts';

/** Why somebody is not let in. */
export type Refusal = 'banned' | 'hasty' | 'crowded' | 'lives';

export interface GuardLimits {
  /** Open connections of one address, also those that only show the menu. */
  connections: number;
  /** Players of one address at the same time. */
  players: number;
  /** All connections together. */
  total: number;
}
const DEFAULT_LIMITS: GuardLimits = { connections: 16, players: 8, total: 700 };

/** A supply that is used up at once or slowly, and fills again with time. */
interface Supply {
  size: number;
  /** Seconds until one more is there. */
  refill: number;
}
const CONNECTIONS: Supply = { size: 40, refill: 2 };
const NEW_LIVES: Supply = { size: 10, refill: 90 };
const CODES: Supply = { size: 8, refill: 60 };
const LOGINS: Supply = { size: 6, refill: 60 };
const SIGN_INS: Supply = { size: 12, refill: 30 };
const MAILS: Supply = { size: 5, refill: 1200 };
/** The same for a whole block of networks, see `blockOf`. */
const SIGN_INS_OF_BLOCK: Supply = { size: 40, refill: 10 };
const MAILS_OF_BLOCK: Supply = { size: 10, refill: 600 };

/** Points for bad behaviour. With this many the address is banned; they are forgotten one after the other. */
const BAN_POINTS = 3;
const FORGET_POINT_SECONDS = 400;
/** The first ban. Every further one within a day lasts twice as long. */
const FIRST_BAN_SECONDS = 300;
const MAX_BAN_SECONDS = 6 * 3600;
const FORGET_BANS_SECONDS = 24 * 3600;

interface Visitor {
  connections: number;
  points: number;
  pointsAt: number;
  bans: number;
  bannedUntil: number;
  /** What is left of each supply, and when it was counted. */
  supplies: Map<Supply, { left: number; at: number }>;
}

/** The address of a connection as people write it. */
export function plainAddress(address: string): string {
  return address
    .replace(/%.*$/, '')
    .toLowerCase()
    .replace(/^::ffff:(?=\d+\.)/, '');
}

/**
 * Whoever has an IPv6 address has millions of them: all with the same first half belong to one home or phone.
 * IPv4 addresses are written in the short form.
 */
export function networkOf(address: string): string {
  const bare = plainAddress(address);
  if (!isIPv6(bare)) return bare;
  const [head = '', tail] = bare.split('::');
  const first = head ? head.split(':') : [];
  const last = tail ? tail.split(':') : [];
  const missing = tail === undefined ? 0 : Math.max(0, 8 - first.length - last.length);
  const groups = [...first, ...Array<string>(missing).fill('0'), ...last];
  return `${groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(':')}::`;
}

/**
 * A connection with IPv6 often brings thousands of networks. Where a stranger can use up something that belongs to all,
 * they count together as well. '' for IPv4.
 */
function blockOf(address: string): string {
  const network = networkOf(address);
  return network.includes(':') ? `${network.split(':').slice(0, 3).join(':')}::/48` : '';
}

export class Guard {
  private readonly limits: GuardLimits;
  private readonly now: () => number;
  private readonly visitors = new Map<string, Visitor>();
  private readonly isExempt: (address: string) => boolean;
  private total = 0;

  /** `now`: seconds. `isExempt`: these addresses have no limits; by default the computer of the server itself. */
  constructor(
    limits: Partial<GuardLimits> = {},
    now: () => number = () => Date.now() / 1000,
    isExempt: (address: string) => boolean = isLoopback,
  ) {
    this.limits = { ...DEFAULT_LIMITS, ...limits };
    this.now = now;
    this.isExempt = isExempt;
  }

  // ---- connections ----

  /** Asks for a connection. Whoever gets one (null) has to give it back with `release`. */
  admit(address: string): Refusal | null {
    const visitor = this.visitorAt(address);
    if (!this.isExempt(address)) {
      if (!this.use(visitor, CONNECTIONS)) return 'hasty';
      if (visitor.bannedUntil > this.now()) return 'banned';
      if (visitor.connections >= this.limits.connections || this.total >= this.limits.total) return 'crowded';
    }
    visitor.connections++;
    this.total++;
    return null;
  }

  release(address: string) {
    const visitor = this.visitorAt(address);
    visitor.connections = Math.max(0, visitor.connections - 1);
    this.total = Math.max(0, this.total - 1);
  }

  /** Seconds until a banned address can come back. */
  banLeft(address: string): number {
    return Math.max(0, Math.ceil(this.visitorAt(address).bannedUntil - this.now()));
  }

  // ---- players ----

  /** `playing`: the addresses of everyone who is in the game. */
  hasRoomFor(address: string, playing: Iterable<string>): boolean {
    if (this.isExempt(address)) return true;
    const network = networkOf(address);
    let count = 0;
    for (const other of playing) if (networkOf(other) === network) count++;
    return count < this.limits.players;
  }

  /** Whether a player who has no key yet can begin. Everyone else comes back without this. */
  allowsNewLife(address: string): boolean {
    return this.isExempt(address) || this.use(this.visitorAt(address), NEW_LIVES);
  }

  /** Whether one more recovery code can be tried. */
  allowsCode(address: string): boolean {
    return this.isExempt(address) || this.use(this.visitorAt(address), CODES);
  }

  /** Whether one more password for the admin page can be tried. */
  allowsLogin(address: string): boolean {
    return this.isExempt(address) || this.use(this.visitorAt(address), LOGINS);
  }

  /** Whether a player can begin to sign in once more (see login.ts). */
  allowsSignIn(address: string): boolean {
    return this.isExempt(address) || this.useWithBlock(address, SIGN_INS, SIGN_INS_OF_BLOCK);
  }

  /** Whether there can be one more e-mail with a code. */
  allowsMail(address: string): boolean {
    return this.isExempt(address) || this.useWithBlock(address, MAILS, MAILS_OF_BLOCK);
  }

  // ---- bad behaviour ----

  /** Returns true when the address is banned from now on. */
  offend(address: string, points: number): boolean {
    if (this.isExempt(address)) return false;
    const now = this.now();
    const visitor = this.visitorAt(address);
    visitor.points = this.pointsOf(visitor) + points;
    visitor.pointsAt = now;
    if (visitor.points < BAN_POINTS) return false;
    if (now - visitor.bannedUntil > FORGET_BANS_SECONDS) visitor.bans = 0;
    visitor.bannedUntil = now + Math.min(MAX_BAN_SECONDS, FIRST_BAN_SECONDS * 2 ** visitor.bans);
    visitor.bans++;
    visitor.points = 0;
    return true;
  }

  /** From time to time: forgets addresses about which there is nothing to remember. */
  tidy() {
    const now = this.now();
    for (const [network, visitor] of this.visitors) {
      const isFull = [...visitor.supplies].every(([supply]) => this.leftOf(visitor, supply) >= supply.size);
      const isForgiven = !visitor.bans || now - visitor.bannedUntil > FORGET_BANS_SECONDS;
      if (!visitor.connections && isFull && isForgiven && !this.pointsOf(visitor)) this.visitors.delete(network);
    }
  }

  /** How many addresses are remembered. */
  get size() {
    return this.visitors.size;
  }

  private visitorAt(address: string): Visitor {
    return this.visitorOf(networkOf(address));
  }

  private visitorOf(network: string): Visitor {
    let visitor = this.visitors.get(network);
    if (!visitor) {
      visitor = { connections: 0, points: 0, pointsAt: 0, bans: 0, bannedUntil: 0, supplies: new Map() };
      this.visitors.set(network, visitor);
    }
    return visitor;
  }

  private pointsOf({ points, pointsAt }: Visitor): number {
    return Math.max(0, points - Math.floor((this.now() - pointsAt) / FORGET_POINT_SECONDS));
  }

  private leftOf({ supplies }: Visitor, supply: Supply): number {
    const known = supplies.get(supply);
    return known ? Math.min(supply.size, known.left + (this.now() - known.at) / supply.refill) : supply.size;
  }

  private useWithBlock(address: string, supply: Supply, supplyOfBlock: Supply): boolean {
    const block = blockOf(address);
    return this.use(this.visitorAt(address), supply) && (!block || this.use(this.visitorOf(block), supplyOfBlock));
  }

  private use(visitor: Visitor, supply: Supply): boolean {
    const left = this.leftOf(visitor, supply);
    const isThere = left >= 1;
    visitor.supplies.set(supply, { left: isThere ? left - 1 : left, at: this.now() });
    return isThere;
  }
}

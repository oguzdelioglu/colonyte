// The party of the player: who belongs to it, where the others are and how they feel, and an open invitation.
import { MateState, type PartyCandidate, type PartyMember, type PartyNews } from '../../../shared/party.ts';
import { damp } from '../engine/math.ts';
import type { Net } from '../net/net.ts';
import type { Question } from './friends.ts';

/** Every number in the party has its colour: in the list, above the bee, on the map and on the compass. */
const COLORS = ['#8fd3ee', '#f7a6d8', '#c3e36f', '#c9a6ff', '#ffab7a', '#7fe6c9'] as const;
/** The places arrive some times per second; in between the marks glide to them at this rate. */
const GLIDE_RATE = 5;

export interface Mate extends PartyMember {
  color: string;
  /** Whether a place has arrived yet. */
  isPlaced: boolean;
  x: number;
  y: number;
  z: number;
  /** The last place that the server told. */
  target: [number, number, number];
  hp: number;
  /** See MateState. */
  state: number;
  /** Too cold to take off. */
  isCold: boolean;
}
export const colorOf = (n: number): string => COLORS[(n - 1) % COLORS.length]!;

export class Party {
  /** Own number, 0 without a party. */
  me = 0;
  /** Everyone in the party with the player, the leader first. */
  members: PartyMember[] = [];
  /** Everyone but the player. */
  mates: Mate[] = [];
  /** Whether they have their tasks in common. */
  isSharing = false;
  invitation: Question | null = null;
  /** Players who can be invited, or null while the answer is on its way. */
  candidates: PartyCandidate[] | null = null;
  /** What has happened last, for the window of the party. */
  news: { k: PartyNews; by: string } | null = null;
  private readonly net: Net;

  constructor(net: Net) {
    this.net = net;
    net.listen('welcome', () => this.reset());
    net.listen('party', ({ me, l, share }) => {
      this.isSharing = share === 1;
      this.setMembers(me, l);
    });
    net.listen('mates', ({ l }) => {
      for (const [n, x, y, z, hp, state, cold] of l) {
        const mate = this.mates.find((other) => other.n === n);
        if (!mate) continue;
        mate.target = [x, y, z];
        mate.hp = hp;
        mate.state = state;
        mate.isCold = cold === 1;
        if (mate.isPlaced) continue;
        mate.isPlaced = true;
        Object.assign(mate, { x, y, z });
      }
    });
    net.listen('people', ({ l }) => {
      this.candidates = l;
    });
    net.listen('partynews', ({ k, by }) => {
      this.news = { k, by };
    });
    net.listen('invited', ({ id, by, s }) => {
      this.invitation = {
        about: 'party',
        by,
        secondsLeft: s,
        seconds: s,
        accept: () => this.answer('accept'),
        decline: () => this.answer('decline'),
        block: () => {
          this.answer('decline');
          net.send({ t: 'friends', do: 'block', id });
        },
      };
    });
  }

  /** Where the player is, or null before the game begins. */
  get ownPlace(): { x: number; y: number; z: number } | null {
    return this.net.self;
  }

  get isLeader() {
    return this.me > 0 && this.members[0]?.n === this.me;
  }

  /** The member with this body, or undefined for everyone else. */
  mateOf(id: number): Mate | undefined {
    return this.mates.find((mate) => mate.id === id && id > 0);
  }

  update(dt: number) {
    const share = damp(GLIDE_RATE, dt);
    for (const mate of this.mates) {
      const [x, y, z] = mate.target;
      mate.x += (x - mate.x) * share;
      mate.y += (y - mate.y) * share;
      mate.z += (z - mate.z) * share;
    }
    if (!this.invitation) return;
    this.invitation.secondsLeft -= dt;
    if (this.invitation.secondsLeft <= 0) this.invitation = null;
  }

  private reset() {
    this.isSharing = false;
    this.setMembers(0, []);
    this.invitation = null;
    this.candidates = null;
  }

  private setMembers(me: number, members: PartyMember[]) {
    this.me = me;
    this.members = members;
    this.mates = members
      .filter(({ n }) => n !== me)
      .map((member) => {
        const known = this.mates.find(({ n, id }) => n === member.n && id === member.id);
        if (known) return Object.assign(known, member);
        const place = { isPlaced: false, x: 0, y: 0, z: 0, target: [0, 0, 0] as Mate['target'] };
        return { ...member, ...place, color: colorOf(member.n), hp: 100, state: MateState.fine, isCold: false };
      });
    if (me) this.invitation = null;
  }

  // ---- requests ----

  askForCandidates() {
    this.net.send({ t: 'party', do: 'list' });
  }

  invite(id: number) {
    this.net.send({ t: 'party', do: 'invite', id });
  }

  private answer(answer: 'accept' | 'decline') {
    if (!this.invitation) return;
    this.invitation = null;
    this.net.send({ t: 'party', do: answer });
  }

  leave() {
    this.net.send({ t: 'party', do: 'leave' });
  }

  /** Everybody gets the same task, or a task of their own again. */
  share(isOn: boolean) {
    this.net.send({ t: 'party', do: 'share', on: isOn ? 1 : 0 });
  }

  /** Only the leader can do this. */
  remove(n: number) {
    this.net.send({ t: 'party', do: 'remove', n });
  }
}

// The friends of the player, those who would like to be, and blocked players. The server keeps the list.
import type { FriendInfo, Inviters, Relation } from '../../../shared/friends.ts';
import type { JointTask } from '../../../shared/joint.ts';
import type { Net } from '../net/net.ts';

/** Another player waits for an answer: come into my party, be my friend, or do we do this task together? */
export interface Question {
  about: 'party' | 'friend' | 'task';
  by: string;
  secondsLeft: number;
  seconds: number;
  accept(): void;
  decline(): void;
  /** The other one cannot ask again. Members of the own party are not blocked. */
  block?(): void;
  /** The task for two and the member who shares it. Both have to agree: whether the player has, and the other one has. */
  task?: JointTask;
  mate?: number;
  isAnswered?: boolean;
  isOtherReady?: boolean;
}

/** A player is named by its entry in the list or by its body in the world. */
export type PlayerRef = { key: string } | { id: number };

export class Friends {
  list: FriendInfo[] = [];
  /** Who can invite the player to a party. */
  inviters: Inviters = 'all';
  /** A friendship that was offered just now. Later it waits in the window. */
  question: Question | null = null;
  private readonly net: Net;

  constructor(net: Net) {
    this.net = net;
    net.listen('welcome', () => {
      this.list = [];
      this.question = null;
    });
    net.listen('friends', ({ who, l }) => {
      this.list = l;
      this.inviters = who;
    });
    net.listen('friendask', ({ key, by, s }) => {
      const answer = (act: () => void) => () => {
        this.question = null;
        act();
      };
      this.question = {
        about: 'friend',
        by,
        secondsLeft: s,
        seconds: s,
        accept: answer(() => this.accept(key)),
        decline: answer(() => this.remove(key)),
        block: answer(() => this.block({ key })),
      };
    });
  }

  update(dt: number) {
    if (!this.question) return;
    this.question.secondsLeft -= dt;
    if (this.question.secondsLeft <= 0) this.question = null;
  }

  all(relation: Relation): FriendInfo[] {
    return this.list.filter(({ is }) => is === relation);
  }

  /** What the player with this body is to the player, or undefined for a stranger. */
  relationTo(id: number): Relation | undefined {
    return id > 0 ? this.list.find((entry) => entry.id === id)?.is : undefined;
  }

  // ---- requests ----

  add(player: PlayerRef) {
    this.net.send({ t: 'friends', do: 'add', ...player });
  }

  accept(key: string) {
    this.net.send({ t: 'friends', do: 'accept', key });
  }

  /** Ends a friendship, takes back a question, or says no to one. */
  remove(key: string) {
    this.net.send({ t: 'friends', do: 'remove', key });
  }

  block(player: PlayerRef) {
    this.net.send({ t: 'friends', do: 'block', ...player });
  }

  unblock(key: string) {
    this.net.send({ t: 'friends', do: 'unblock', key });
  }

  letInvite(who: Inviters) {
    this.inviters = who;
    this.net.send({ t: 'friends', do: 'inviters', who });
  }
}

// Activities for two: what the player could do with a member of the party, and the question whether both want to. See
// shared/joint.ts.
import type { Adventure } from '../../../shared/adventures.ts';
import type { JointTask, Possibilities } from '../../../shared/joint.ts';
import type { Net } from '../net/net.ts';
import type { Question } from './friends.ts';

/** A task, or an adventure, which goes on where the two are in it. */
export type Wish = { k: JointTask } | { tale: Adventure };

export class Together {
  question: Question | null = null;
  /** What could begin right now, and with whom. null: the server has not been asked yet. */
  possible: Possibilities | null = null;
  private readonly net: Net;

  constructor(net: Net) {
    this.net = net;
    const close = () => {
      this.question = null;
    };
    net.listen('welcome', () => {
      close();
      this.possible = null;
    });
    net.listen('joints', (possible) => {
      this.possible = possible;
    });
    net.listen('duty', ({ mate }) => {
      if (mate !== undefined) close();
    });
    net.listen('jointnews', ({ k }) => {
      if (k === 'ready') this.question = this.question && { ...this.question, isOtherReady: true };
      else if (k !== 'asked') close();
    });
    net.listen('joint', ({ k, tale, id, by, s }) => {
      this.question = {
        about: 'task',
        task: k,
        tale,
        mate: id,
        by,
        secondsLeft: s,
        seconds: s,
        accept: () => this.agree(),
        decline: () => {
          close();
          net.send({ t: 'joint', do: 'no' });
        },
      };
    });
  }

  /** The question stays and shows that the other one has not answered yet. */
  private agree() {
    if (!this.question || this.question.isAnswered) return;
    this.question = { ...this.question, isAnswered: true };
    this.net.send({ t: 'joint', do: 'yes' });
  }

  update(dt: number) {
    if (!this.question) return;
    this.question.secondsLeft -= dt;
    if (this.question.secondsLeft <= 0) this.question = null;
  }

  /** Asks the server what could begin. Without the body of a member it is the one at the same screen, or the nearest. */
  askForList(id?: number) {
    this.net.send({ t: 'joint', do: 'list', id });
  }

  /** At one screen it begins at once, otherwise the member is asked. Without a wish the game chooses. */
  start(id: number, wish?: Wish) {
    this.net.send({ t: 'joint', do: 'start', id, ...wish });
  }

  /** Ends the one that is going on, for both. */
  end() {
    this.net.send({ t: 'skip' });
  }
}

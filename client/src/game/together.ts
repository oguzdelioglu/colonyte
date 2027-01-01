// Tasks for two: the question whether the player wants one with a member of the party, see shared/joint.ts.
import type { Net } from '../net/net.ts';
import type { Question } from './friends.ts';

export class Together {
  question: Question | null = null;
  private readonly net: Net;

  constructor(net: Net) {
    this.net = net;
    const close = () => {
      this.question = null;
    };
    net.listen('welcome', close);
    net.listen('duty', ({ mate }) => {
      if (mate !== undefined) close();
    });
    net.listen('jointnews', ({ k }) => {
      if (k === 'ready') this.question = this.question && { ...this.question, isOtherReady: true };
      else if (k !== 'asked') close();
    });
    net.listen('joint', ({ k, id, by, s }) => {
      this.question = {
        about: 'task',
        task: k,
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

  /** Asks the member with this body for a task for two. */
  ask(id: number) {
    this.net.send({ t: 'joint', do: 'ask', id });
  }
}

// The family of the player: who belongs to it, what its window shows, and the question whether the player would like to be
// in one. It also knows the families of all others who are here. The server keeps them, see shared/family.ts.
import type {
  FamilyCandidate,
  FamilyHere,
  FamilyNews,
  FamilyNow,
  FamilyView,
  Relative,
  Seal,
} from '../../../shared/family.ts';
import type { FamilyQuestion } from '../net/messages.ts';
import type { Net } from '../net/net.ts';
import type { Question } from './friends.ts';

/** The seal as others see it beside a name. */
export interface WornSeal extends Seal {
  level: number;
}

/** News after which there is nothing left to answer. */
const CLOSING: ReadonlySet<FamilyNews> = new Set(['founded', 'youJoined', 'gone', 'full']);

export class Family {
  now: FamilyNow | null = null;
  /** As the server has told it last, or null before it has. */
  view: FamilyView | null = null;
  question: Question | null = null;
  /** Players who can be asked into the family, or null while the answer is on its way. */
  candidates: FamilyCandidate[] | null = null;
  /** What has happened last, for the window of the family. */
  news: { k: FamilyNews; by: string } | null = null;
  /** The window is open and says what happens. */
  isInView = false;
  /** All families of which somebody is here. */
  here: readonly FamilyHere[] = [];
  /** Words the name of a family that the player founds together with this one. */
  nameWith: (mate: string, isChild: boolean) => string = (mate) => mate;
  private readonly seals = new Map<number, WornSeal>();
  private readonly net: Net;

  constructor(net: Net) {
    this.net = net;
    net.listen('welcome', () => this.reset());
    net.listen('family', ({ now, view }) => {
      this.now = now;
      if (view !== undefined) this.view = view;
      else this.view = now && this.view && { ...this.view, ...now };
    });
    net.listen('families', ({ l }) => this.setHere(l));
    net.listen('familypeople', ({ l }) => {
      this.candidates = l;
    });
    net.listen('familyask', (question) => this.ask(question));
    net.listen('familynews', ({ k, by }) => {
      this.news = { k, by };
      const { question } = this;
      if (!question) return;
      if (k === 'agreed') this.question = { ...question, isOtherReady: true };
      else if (CLOSING.has(k) || (k === 'declined' && by === question.by)) this.question = null;
    });
  }

  private reset() {
    this.now = null;
    this.view = null;
    this.question = null;
    this.candidates = null;
    this.setHere([]);
  }

  private setHere(families: readonly FamilyHere[]) {
    this.here = families;
    this.seals.clear();
    for (const [, emblem, color, level, beings] of families)
      for (const id of beings) this.seals.set(id, { emblem, color, level });
  }

  private ask({ by, s, name, emblem = 0, color = 0, offer, id, child, head }: FamilyQuestion) {
    const close = (answer: 'accept' | 'decline') => () => {
      this.question = null;
      this.net.send({ t: 'family', do: answer });
    };
    const agree = () => {
      if (!this.question || this.question.isAnswered) return;
      // the question stays and shows that the other one has not answered yet
      this.question = { ...this.question, isAnswered: true };
      const words = head && !name ? { name: this.nameWith(by, !!child) } : {};
      this.net.send({ t: 'family', do: 'accept', ...words });
    };
    this.question = {
      about: 'family',
      by,
      secondsLeft: s,
      seconds: s,
      accept: offer ? agree : close('accept'),
      decline: close('decline'),
      ...(name === undefined ? {} : { family: { name, emblem, color, isOwn: !!this.now } }),
      ...(offer ? { mate: id ?? 0 } : {}),
    };
  }

  update(dt: number) {
    if (!this.question) return;
    this.question.secondsLeft -= dt;
    if (this.question.secondsLeft <= 0) this.question = null;
  }

  /** The seal of the player with this body, or undefined for somebody without a family. */
  sealOf(id: number): WornSeal | undefined {
    return this.seals.get(id);
  }

  /** The member with this body, or undefined for everyone else. */
  relativeOf(id: number): Relative | undefined {
    return id > 0 ? this.now?.members.find((member) => member[2] === id) : undefined;
  }

  // ---- requests ----

  /** Asks for everything that the window shows. */
  open() {
    this.net.send({ t: 'family', do: 'open' });
  }

  found(name: string, seal: Seal) {
    this.net.send({ t: 'family', do: 'found', name, ...seal });
  }

  /** Only the head of the family can do this, as well as take others out. */
  change(name: string, seal: Seal) {
    this.net.send({ t: 'family', do: 'change', name, ...seal });
  }

  remove(n: number) {
    this.net.send({ t: 'family', do: 'remove', n });
  }

  askForCandidates() {
    this.net.send({ t: 'family', do: 'people' });
  }

  invite(id: number) {
    this.net.send({ t: 'family', do: 'invite', id });
  }

  leave() {
    this.net.send({ t: 'family', do: 'leave' });
  }
}

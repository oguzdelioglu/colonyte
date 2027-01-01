// Tasks for two players of a party. Whoever plays side by side for a while is asked, and may ask as well: when both agree,
// each of them gets a part of the same task. What they were doing before waits until it is over. The six tasks are in
// joint/, their rules in shared/joint.ts.

import { Mode } from '../shared/actions.ts';
import type { Job } from '../shared/constants.ts';
import { HORNET_JOINT_TASKS, JOINT, JOINT_TASKS, type JointNews, type JointTask } from '../shared/joint.ts';
import { pairOf } from './bonds.ts';
import type { Client } from './client.ts';
import { send } from './duty/assign.ts';
import { riskOf } from './duty/catalog.ts';
import { finish, resume } from './duty/completion.ts';
import { hasFinishedLessons, PLAIN } from './duty/lessons.ts';
import type { Duty } from './duty/types.ts';
import type { Entity } from './entity.ts';
import type { Game } from './game.ts';
import { Cluster } from './joint/cluster.ts';
import { Decoy } from './joint/decoy.ts';
import { Find } from './joint/find.ts';
import { Harvest } from './joint/harvest.ts';
import { Mouth } from './joint/mouth.ts';
import { Relay } from './joint/relay.ts';
import { type Joint, otherSeat, type Pair, SEATS, type Seat } from './joint/types.ts';

interface Kind {
  new (game: Game, members: Pair): Joint;
  isPossible(game: Game, one: Entity, two: Entity): boolean;
}
const KINDS: Record<JointTask, Kind> = {
  relay: Relay,
  mouth: Mouth,
  find: Find,
  decoy: Decoy,
  cluster: Cluster,
  harvest: Harvest,
};

/** The accounts of two players. They stay when a body is gone. */
type Accounts = readonly [string, string];

interface Question {
  k: JointTask;
  members: Pair;
  accounts: Accounts;
  agreed: Set<Entity>;
  until: number;
  /** whoever has asked with the button; null: the game has asked both */
  asker: Entity | null;
}

/** A task that is going on. */
interface Running {
  joint: Joint;
  /** in the order of the seats */
  accounts: Accounts;
  endsAt: number;
  /** how long each of them has been away, in seconds */
  absent: [number, number];
}

/** How often two players have been asked, and when they can be asked again. */
interface Rhythm {
  /** seconds side by side since the last task */
  beside: number;
  nextAt: number;
  refusals: number;
  /** the last tasks of the two, newest first */
  recent: JointTask[];
}

/** Pauses after a task, after a refusal, and after several in a row, in seconds. */
const PAUSE = { task: 240, refusal: 360, refusals: 720 } as const;
/** Time between two questions that a player asks with the button, in seconds. */
const ASK_INTERVAL = 20;
/** A lost connection ends the task after this time, in seconds. */
const MOST_ABSENT = 15;
/** Whoever has done nothing for this long is not asked, in seconds. */
const ACTIVE_SECONDS = 45;
/** Tasks that are not repeated, as long as there are others. */
const DIFFERENT_TASKS = 2;
/** Who is weaker than this needs something else first. */
const MIN_HEALTH = 35;
const MIN_ENERGY = 22;
/** Radius of the place where an enemy is, in cm. */
const FOE_RADIUS = 20;
/** The page hears of a new place when it is this far from the last one, in cm. */
const MOVED = 6;

const BUSY_MODES = new Set<number>([Mode.cell, Mode.held, Mode.cling, Mode.grapple]);

export class Joints {
  private readonly game: Game;
  private running: Running[] = [];
  private questions: Question[] = [];
  private readonly rhythms = new Map<string, Rhythm>();
  private readonly askedAt = new Map<string, number>();

  constructor(game: Game) {
    this.game = game;
  }

  // ---- requests of a player ----

  request({ entity }: Client, message: Record<string, unknown>) {
    if (!entity?.owner) return;
    if (message.do === 'ask') this.askFor(entity, Number(message.id));
    else if (message.do === 'yes') this.agree(entity);
    else if (message.do === 'no') this.refuse(entity);
  }

  private askFor(entity: Entity, id: number) {
    const { time, byId, parties } = this.game;
    const mate = byId.get(id);
    const account = entity.owner!.id;
    if (!mate?.client || !parties.areMates(entity, mate)) return;
    // the other one has asked already: that is a yes
    const open = this.questionOf(entity);
    if (open?.members.includes(mate)) {
      this.agree(entity);
      return;
    }
    if (time - (this.askedAt.get(account) ?? -ASK_INTERVAL) < ASK_INTERVAL || open) return;
    if (!this.isFree(entity) || !this.isFree(mate)) tell(entity, 'busy', mate);
    else if (!this.game.bonds.besideOf(entity).includes(mate)) tell(entity, 'apart', mate);
    else {
      this.askedAt.set(account, time);
      this.ask(this.choose(entity, mate), [entity, mate], entity);
    }
  }

  private agree(entity: Entity) {
    const question = this.questionOf(entity);
    if (!question) return;
    question.agreed.add(entity);
    const mate = question.members[0] === entity ? question.members[1] : question.members[0];
    if (question.agreed.has(mate)) this.begin(question);
    else tell(mate, 'ready', entity);
  }

  private refuse(entity: Entity) {
    const question = this.questionOf(entity);
    if (!question) return;
    this.close(question);
    this.noteRefusal(question);
    const mate = question.members[0] === entity ? question.members[1] : question.members[0];
    tell(mate, 'declined', entity);
  }

  /** The player gives the task up: with the key that skips a task. */
  leave(entity: Entity) {
    const running = this.runningOf(entity);
    if (running) this.cancel(running, 'left', entity);
  }

  /** Whether somebody is asked, or is doing a task for two right now. */
  isBusy(entity: Entity): boolean {
    return !!this.questionOf(entity) || !!this.runningOf(entity);
  }

  // ---- questions ----

  private questionOf = (entity: Entity) => this.questions.find(({ members }) => members.includes(entity));
  private runningOf = (entity: Entity) => this.running.find(({ joint }) => joint.members.includes(entity));

  private rhythmOf(accounts: Accounts): Rhythm {
    const key = pairOf(...accounts).join(' ');
    let rhythm = this.rhythms.get(key);
    if (!rhythm) {
      rhythm = { beside: 0, nextAt: 0, refusals: 0, recent: [] };
      this.rhythms.set(key, rhythm);
    }
    return rhythm;
  }

  private ask(k: JointTask, members: Pair, asker: Entity | null = null) {
    this.questions.push({
      k,
      members,
      asker,
      accounts: accountsOf(members),
      agreed: new Set(asker ? [asker] : []),
      until: this.game.time + JOINT.answer,
    });
    for (const seat of SEATS) {
      const member = members[seat];
      const mate = members[otherSeat(seat)];
      if (member === asker) tell(member, 'asked', mate);
      else member.client?.event({ t: 'joint', k, id: mate.id, by: mate.name, s: JOINT.answer });
    }
  }

  private close(question: Question) {
    this.questions = this.questions.filter((other) => other !== question);
  }

  private noteRefusal({ accounts }: Question) {
    const rhythm = this.rhythmOf(accounts);
    rhythm.refusals++;
    rhythm.beside = 0;
    rhythm.nextAt = this.game.time + (rhythm.refusals > 1 ? PAUSE.refusals : PAUSE.refusal);
  }

  private reviewQuestions() {
    const { time } = this.game;
    for (const question of [...this.questions]) {
      const [one, two] = question.members;
      const isLost = question.members.some((member) => member.gone || !member.client || !member.alive);
      if (time < question.until && !isLost) continue;
      this.close(question);
      this.noteRefusal(question);
      if (question.agreed.has(one)) tell(one, 'silent', two);
      else if (question.agreed.has(two)) tell(two, 'silent', one);
      // the page closes the question by itself
      if (isLost) for (const member of question.members) tell(member, 'silent', member === one ? two : one);
    }
  }

  /** Whether somebody has nothing more important to do. */
  private isFree(entity: Entity): boolean {
    const { client, duty, body } = entity;
    if (!client || !entity.isOnFeet || BUSY_MODES.has(body.mode)) return false;
    if (!duty || duty.who !== undefined || duty.mate !== undefined || !hasFinishedLessons(entity)) return false;
    // a race that is going on
    return duty.ttl === undefined && !this.questionOf(entity);
  }

  private canBeAsked(entity: Entity): boolean {
    const isActive = this.game.time - entity.client!.activeAt < ACTIVE_SECONDS;
    const hasChoice = entity.offers.length > 0 && this.game.time < entity.offerEndsAt;
    return isActive && !hasChoice && entity.hp >= MIN_HEALTH && entity.energy >= MIN_ENERGY && this.isFree(entity);
  }

  /** Once per second: who has been together for long enough to be asked? */
  private suggest() {
    const { game } = this;
    if (game.events.current) return;
    for (const here of game.parties.groups()) {
      for (const one of here) {
        for (const two of game.bonds.besideOf(one)) {
          if (one.id > two.id || !this.canBeAsked(one) || !this.canBeAsked(two)) continue;
          const rhythm = this.rhythmOf(accountsOf([one, two]));
          rhythm.beside++;
          if (rhythm.beside < JOINT.beside || game.time < rhythm.nextAt) continue;
          this.ask(this.choose(one, two), [one, two]);
        }
      }
    }
  }

  /**
   * What the two could do right now, and have not just done. The first time it is the relay race. There is always
   * something: the cluster is for the time when nobody can fly.
   */
  private choose(one: Entity, two: Entity): JointTask {
    const { recent } = this.rhythmOf(accountsOf([one, two]));
    const tasks = one.isHornet ? HORNET_JOINT_TASKS : JOINT_TASKS;
    const possible = tasks.filter((k) => KINDS[k].isPossible(this.game, one, two));
    if (!recent.length && possible.includes('relay')) return 'relay';
    const others = possible.filter((k) => !recent.slice(0, DIFFERENT_TASKS).includes(k));
    return this.game.rng.pick(others.length ? others : possible);
  }

  // ---- beginning and end ----

  private begin({ k, members }: Question) {
    for (const question of [...this.questions]) {
      if (question.members.some((member) => members.includes(member))) this.close(question);
    }
    const [one, two] = members;
    if (!members.every((member) => this.isFree(member)) || !KINDS[k].isPossible(this.game, one, two)) {
      for (const member of members) tell(member, 'impossible', member === one ? two : one);
      return;
    }
    this.start(k, members);
  }

  /** Gives both the task, without asking. */
  start(k: JointTask, members: Pair) {
    const { game } = this;
    const joint = new KINDS[k](game, members);
    const accounts = accountsOf(joint.members);
    const rhythm = this.rhythmOf(accounts);
    rhythm.refusals = 0;
    rhythm.recent = [k, ...rhythm.recent.filter((past) => past !== k)];
    const running: Running = { joint, accounts, endsAt: game.time + JOINT.limit, absent: [0, 0] };
    this.running.push(running);
    for (const seat of SEATS) this.assign(running, seat);
  }

  /** The duty of one of the two. The one from before is kept, so that it goes on afterwards. */
  private assign({ joint }: Running, seat: Seat) {
    const entity = joint.members[seat];
    const { foe, ...assignment } = joint.partOf(seat);
    entity.offers = [];
    entity.duty = {
      k: joint.k,
      goal: joint.goal,
      n: joint.n,
      job: jobOf(joint, seat),
      step: PLAIN,
      mate: joint.members[otherSeat(seat)].id,
      ...assignment,
      ...whereabouts(foe),
      course: joint.course,
      ttl: joint.ttl,
      risk: riskOf(joint.k),
      back: entity.duty,
    };
    send(this.game, entity);
  }

  private end(running: Running) {
    this.running = this.running.filter((other) => other !== running);
    running.joint.end();
    const rhythm = this.rhythmOf(running.accounts);
    rhythm.beside = 0;
    rhythm.nextAt = this.game.time + PAUSE.task;
  }

  private complete(running: Running) {
    this.end(running);
    const { members } = running.joint;
    this.game.bonds.countTask(...members);
    for (const member of members) finish(this.game, member, member.duty!);
  }

  /** `by`: whoever has ended it, who knows why. */
  private cancel(running: Running, news: JointNews, by?: Entity) {
    this.end(running);
    const { members } = running.joint;
    for (const seat of SEATS) {
      const member = members[seat];
      if (member !== by) tell(member, news, members[otherSeat(seat)]);
      // without a connection the stored life has lost the task already, see adopt() in duty/lessons.ts
      if (member.duty?.mate !== undefined) resume(this.game, member, member.duty);
    }
  }

  // ---- while it is going on ----

  /** In every tick. */
  tick() {
    for (const running of [...this.running]) {
      if (running.absent.some(Boolean)) continue;
      running.joint.step();
      this.refresh(running);
    }
  }

  /** Once per second. */
  step() {
    for (const running of [...this.running]) this.review(running);
    this.reviewQuestions();
    this.suggest();
  }

  private review(running: Running) {
    const { joint, accounts, absent, endsAt } = running;
    for (const seat of SEATS) {
      const entity = this.game.owned.get(accounts[seat]);
      if (!entity?.client || !entity.alive) absent[seat]++;
      else {
        absent[seat] = 0;
        this.takeSeat(running, seat, entity);
      }
    }
    const [one, two] = joint.members;
    if (!one.alive || !two.alive || absent.some((seconds) => seconds > MOST_ABSENT)) this.cancel(running, 'gone');
    else if (absent.some(Boolean)) return;
    else if (!this.game.parties.areMates(one, two)) this.cancel(running, 'left');
    else if (this.game.time > endsAt) this.cancel(running, 'over');
    else if (!joint.review()) this.cancel(running, 'impossible');
    else this.refresh(running, true);
  }

  /** Somebody who is back after a lost connection has a new body, and goes on where the old one was. */
  private takeSeat(running: Running, seat: Seat, entity: Entity) {
    const { members } = running.joint;
    if (members[seat] === entity && entity.duty?.mate !== undefined) return;
    members[seat] = entity;
    this.assign(running, seat);
  }

  onDeed(entity: Entity, deed: string, amount: number) {
    const running = this.runningOf(entity);
    if (!running || running.absent.some(Boolean)) return;
    const { joint } = running;
    joint.onDeed(joint.members[0] === entity ? 0 : 1, deed, amount);
    this.refresh(running);
  }

  /**
   * Brings the duties of both up to date, and tells the pages when something has changed. `withPlaces`: also when only
   * the enemy has moved. Where the other one is, the page knows by itself.
   */
  private refresh(running: Running, withPlaces = false) {
    const { joint } = running;
    if (joint.isDone) {
      this.complete(running);
      return;
    }
    for (const seat of SEATS) {
      const member = joint.members[seat];
      const { duty } = member;
      if (duty?.mate === undefined) continue;
      const { part, at, foe } = joint.partOf(seat);
      const mate = joint.members[otherSeat(seat)].id;
      const place = foe ? whereabouts(foe) : { at, foe: undefined };
      const isNews =
        duty.part !== part ||
        duty.mate !== mate ||
        duty.foe?.[0] !== foe?.id ||
        reported(duty.n, joint.goal) !== reported(joint.n, joint.goal) ||
        (duty.ttl === undefined) !== (joint.ttl === undefined) ||
        (withPlaces && hasMoved(duty.at, place.at));
      Object.assign(duty, { n: joint.n, ttl: joint.ttl, part, mate });
      if (!isNews) continue;
      Object.assign(duty, place, { job: jobOf(joint, seat) });
      send(this.game, member);
    }
  }
}

const accountsOf = ([one, two]: Pair): Accounts => [one.owner!.id, two.owner!.id];

/** Hornets learn to fight with everything they do. */
const jobOf = (joint: Joint, seat: Seat): Job => (joint.members[seat].isHornet ? 'guard' : joint.jobOf(seat));

/** Who the enemy is, and where. */
const whereabouts = (foe: Entity | undefined): Pick<Duty, 'at' | 'foe'> =>
  foe ? { at: [foe.body.x, foe.body.y, foe.body.z, FOE_RADIUS], foe: [foe.id, foe.foeKind] } : {};

/** Progress is reported in steps of this size: every ring, every second, every tenth of a part. */
const reported = (n: number, goal: number) => Math.floor(n * (goal > 3 ? 1 : 10) + 1e-6);

function hasMoved(before: Duty['at'], after: Duty['at']): boolean {
  if (!before || !after) return before !== after;
  return Math.hypot(before[0] - after[0], before[1] - after[1], before[2] - after[2]) > MOVED;
}

const tell = ({ client }: Entity, k: JointNews, mate: Entity) => client?.event({ t: 'jointnews', k, by: mate.name });

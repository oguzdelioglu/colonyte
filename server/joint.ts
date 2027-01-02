// Tasks for two players of a party. They choose one from a list, and whoever plays side by side for a while is asked: when
// both agree, each of them gets a part of the same task. What they were doing before waits until it is over. The tasks are
// in joint/, their rules in shared/joint.ts.

import type { Job } from '../shared/constants.ts';
import { JOINT, type JointNews, type JointTask } from '../shared/joint.ts';
import { pairOf } from './bonds.ts';
import type { Client } from './client.ts';
import { send } from './duty/assign.ts';
import { riskOf } from './duty/catalog.ts';
import { finish, resume } from './duty/completion.ts';
import { hasFinishedLessons, PLAIN } from './duty/lessons.ts';
import type { Duty } from './duty/types.ts';
import type { Entity } from './entity.ts';
import type { Game } from './game.ts';
import { canBegin, createJoint, describePossibilities, hindranceOf, possibleTasks } from './joint/kinds.ts';
import { type Joint, otherSeat, type Pair, SEATS, type Seat } from './joint/types.ts';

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
    if (message.do === 'yes') this.agree(entity);
    else if (message.do === 'no') this.refuse(entity);
    else {
      const mate = this.findMate(entity, Number(message.id) || 0);
      if (message.do === 'list') entity.client!.raw({ t: 'joints', ...describePossibilities(this.game, entity, mate) });
      else if (mate) this.want(entity, mate, message.k as JointTask | undefined);
    }
  }

  /** The member of the party with this body. Without one it is whoever sits at the same screen, or is the nearest. */
  private findMate(entity: Entity, id: number): Entity | undefined {
    const { parties } = this.game;
    const mates = parties.matesHere(entity).filter(({ kind }) => kind === entity.kind);
    if (id) return mates.find((mate) => mate.id === id);
    const distance = (mate: Entity) =>
      parties.areAtOneScreen(entity, mate) ? -1 : entity.distanceSquaredTo(mate.body);
    return mates.sort((one, other) => distance(one) - distance(other))[0];
  }

  /** A player has chosen a task for the two. Without `chosen` the game chooses. */
  private want(entity: Entity, mate: Entity, chosen: JointTask | undefined) {
    const { game } = this;
    const members: Pair = [entity, mate];
    const open = this.questionOf(entity);
    if (open && open.asker !== entity && open.members.includes(mate)) {
      if (!chosen || open.k === chosen) {
        this.agree(entity);
        return;
      }
      // another wish takes the place of the question
      this.close(open);
    }
    if (members.some((member) => hindranceOf(member))) tell(entity, 'busy', mate);
    else if (chosen && !canBegin(game, chosen, members)) tell(entity, 'impossible', mate);
    else if (game.parties.areAtOneScreen(entity, mate)) this.begin(chosen ?? this.choose(members), members);
    else if (this.questionOf(entity)) tell(entity, 'wait', mate);
    else if (this.questionOf(mate)) tell(entity, 'busy', mate);
    else if (this.mayAsk(entity)) this.ask(chosen ?? this.choose(members), members, entity);
    else tell(entity, 'wait', mate);
  }

  private mayAsk(entity: Entity): boolean {
    const { time } = this.game;
    const account = entity.owner!.id;
    if (time - (this.askedAt.get(account) ?? -ASK_INTERVAL) < ASK_INTERVAL) return false;
    this.askedAt.set(account, time);
    return true;
  }

  private agree(entity: Entity) {
    const question = this.questionOf(entity);
    if (!question) return;
    question.agreed.add(entity);
    const mate = question.members[0] === entity ? question.members[1] : question.members[0];
    if (question.agreed.has(mate)) this.begin(question.k, question.members);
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

  /** Whether the game may ask somebody of its own accord. */
  private canBeAsked(entity: Entity): boolean {
    const isActive = this.game.time - entity.client!.activeAt < ACTIVE_SECONDS;
    const hasChoice = entity.offers.length > 0 && this.game.time < entity.offerEndsAt;
    if (!isActive || hasChoice || entity.hp < MIN_HEALTH || entity.energy < MIN_ENERGY) return false;
    return hasFinishedLessons(entity) && !hindranceOf(entity) && !this.questionOf(entity);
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
          this.ask(this.choose([one, two]), [one, two]);
        }
      }
    }
  }

  /**
   * What the two could do right now, and have not just done. The first time it is the relay race. There is always
   * something: the cluster is for the time when nobody can fly.
   */
  private choose(members: Pair): JointTask {
    const { recent } = this.rhythmOf(accountsOf(members));
    const possible = possibleTasks(this.game, members);
    if (!recent.length && possible.includes('relay')) return 'relay';
    const others = possible.filter((k) => !recent.slice(0, DIFFERENT_TASKS).includes(k));
    return this.game.rng.pick(others.length ? others : possible);
  }

  // ---- beginning and end ----

  private begin(k: JointTask, members: Pair) {
    for (const question of [...this.questions]) {
      if (question.members.some((member) => members.includes(member))) this.close(question);
    }
    const [one, two] = members;
    if (members.some((member) => hindranceOf(member)) || !canBegin(this.game, k, members)) {
      for (const member of members) tell(member, 'impossible', member === one ? two : one);
      return;
    }
    this.start(k, members);
  }

  /** Gives both the task, without asking. */
  start(k: JointTask, members: Pair) {
    const { game } = this;
    const joint = createJoint(game, k, members);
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
      n: joint.progressOf(seat),
      rival: joint.rivalOf(seat),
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
    running.joint.conclude();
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

  /** For tests, so that nobody has to wait for the end of a contest. */
  setTimeLeft(entity: Entity, seconds: number) {
    const joint = this.runningOf(entity)?.joint;
    if (joint?.ttl !== undefined) joint.ttl = seconds;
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
      const n = joint.progressOf(seat);
      const rival = joint.rivalOf(seat);
      const isNews =
        duty.part !== part ||
        duty.mate !== mate ||
        duty.foe?.[0] !== foe?.id ||
        reported(duty.n, joint.grain) !== reported(n, joint.grain) ||
        reported(duty.rival ?? 0, joint.grain) !== reported(rival ?? 0, joint.grain) ||
        (duty.ttl === undefined) !== (joint.ttl === undefined) ||
        (withPlaces && hasMoved(duty.at, place.at));
      Object.assign(duty, { n, rival, ttl: joint.ttl, part, mate });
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

const reported = (n: number, grain: number) => Math.floor(n / grain + 1e-6);

function hasMoved(before: Duty['at'], after: Duty['at']): boolean {
  if (!before || !after) return before !== after;
  return Math.hypot(before[0] - after[0], before[1] - after[1], before[2] - after[2]) > MOVED;
}

const tell = ({ client }: Entity, k: JointNews, mate: Entity) => client?.event({ t: 'jointnews', k, by: mate.name });

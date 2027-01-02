// Work that the members of a party share: everyone has the same task, whatever one of them does counts for all, and whoever
// takes part gets the whole reward. Those who sit at one screen share it from the start, every other party can switch it on.
//
// - Everyone keeps a duty of their own, because the nearest animal or the right cell is not the same for all of them. What
//   they have in common is copied from one to the others with every step.
// - The first steps of a life, and eating, nobody can do for somebody else. Whoever knows more than another one accompanies
//   that one, so that the lessons of all end together.
import { TEAM } from '../../shared/rules.ts';
import type { Entity } from '../entity.ts';
import type { Game } from '../game.ts';
import { chooseWork, nextDuty, remember, send } from './assign.ts';
import { canBeShared, goalForTeam, isForAnyone } from './catalog.ts';
import { reward } from './completion.ts';
import { possible } from './conditions.ts';
import { lessonIndex, lessonsOf, makeLesson, markLessonsFinished, openLessons, PLAIN, takeAlong } from './lessons.ts';
import { offer } from './offers.ts';
import { type Duty, ESCORT, isComplete, isInterruption, isPause, isShared, progressTowards } from './types.ts';

interface Team {
  /** Who is here, by account, in the order of the party. */
  members: Map<string, Entity>;
  /** Who was here a moment ago, after a death or without a connection, and since when, in seconds of game time. */
  missing: Map<string, number>;
  /** What they share, with the goal for all of them. Null: right now everyone is on their own. */
  work: Duty | null;
  /** Who does it, by account. All others accompany one of them, or do something else. */
  workers: Map<string, Entity>;
  /** What each account has done for it, as a share of the goal. */
  shares: Map<string, number>;
  /** The age and the place of one of them decide about the next task: they take turns. */
  turns: number;
  /** Who does not want to accompany anybody until the lessons are over. */
  loners: Set<string>;
}

/** What somebody could do next. */
interface Place {
  entity: Entity;
  /** the lessons that are still to come, and the first of them that is possible now */
  open: number[];
  next: number | undefined;
}

/** The place of somebody who is gone for a moment is kept for so long, in seconds. */
const PATIENCE = 30;

/** The own work of somebody, which an urgent duty or a task for two may have interrupted. */
export const workOf = ({ duty }: Entity): Duty | null => (duty && isInterruption(duty) ? (duty.back ?? null) : duty);

function setWork(entity: Entity, work: Duty | null) {
  if (entity.duty && isInterruption(entity.duty)) entity.duty.back = work;
  else entity.duty = work;
}

/** Nothing to do for a moment. `name`: what was done before. */
const makePause = (name: string, left: number[]): Duty => ({ k: name, goal: 0, n: 0, job: '', step: PLAIN, left });

const accountOf = (entity: Entity) => entity.owner!.id;
const byAccount = (places: readonly Place[]) => new Map(places.map(({ entity }) => [accountOf(entity), entity]));
const nameOfLesson = ({ entity, next }: Place) => (next === undefined ? '' : lessonsOf(entity)[next]!.k);
/** Still in the cell, on the way out or hungry. */
const isOnTheirOwn = (place: Place) =>
  place.next === undefined ? isHatching(workOf(place.entity)) : !canBeShared(nameOfLesson(place));
const isHatching = (work: Duty | null) => work?.k === 'emerge' && !isComplete(work);
/** Whoever has just left or begun another life is still among the members until the next look at the party. */
const isHere = ({ client, owner }: Entity) => !!client && !!owner;
/** What the others can join: the shared work, or the lessons of a beginner. */
const isOpenToOthers = (work: Duty | null) => !!work && (isShared(work) || work.step !== PLAIN);
/**
 * Somebody has nothing to do, because the work was finished while the connection was broken for a moment. Or somebody
 * accompanies one who is gone, although there is another one to join.
 */
function isLeftBehind(here: readonly Entity[]): boolean {
  const works = here.map(workOf);
  if (works.some((work) => !work || isPause(work))) return true;
  const isAlone = (work: Duty | null) => work?.k === ESCORT && !here.some(({ id }) => id === work.with);
  return works.some(isOpenToOthers) && works.some(isAlone);
}
const isNear = (one: Entity, other: Entity) =>
  (one.inside > 0.5 && other.inside > 0.5) || one.distanceSquaredTo(other.body) < TEAM.near * TEAM.near;

export class Teams {
  private readonly game: Game;
  private readonly teams = new Map<string, Team>();
  private readonly teamOf = new WeakMap<Entity, Team>();

  constructor(game: Game) {
    this.game = game;
  }

  // ---- who shares with whom ----

  /** Once per second, and when somebody arrives. */
  step() {
    const groups = this.game.parties.sharing();
    for (const [key, team] of this.teams) if (!groups.has(key)) this.dissolve(key, team);
    for (const [key, accounts] of groups) this.gather(key, accounts);
  }

  has(entity: Entity): boolean {
    return this.teamOf.has(entity);
  }

  private gather(key: string, accounts: readonly string[]) {
    const here = new Map<string, Entity>();
    for (const account of accounts) {
      const entity = this.game.owned.get(account);
      if (entity?.client && entity.alive) here.set(account, entity);
    }
    const team = this.teams.get(key);
    if (!team) {
      if (here.size > 1) this.begin(key, here);
      return;
    }
    const isLess = this.noteMissing(team, accounts, here);
    const isMore = [...here].some(([account, entity]) => team.members.get(account) !== entity);
    team.members = here;
    for (const [account, entity] of here) {
      team.missing.delete(account);
      this.teamOf.set(entity, team);
    }
    if (here.size + team.missing.size < 2) this.dissolve(key, team);
    else if (isLess || isMore || isLeftBehind([...here.values()])) this.assign(team);
  }

  /** Lets go of those who are not here any more. Returns whether the others have to do without them from now on. */
  private noteMissing(team: Team, accounts: readonly string[], here: Map<string, Entity>): boolean {
    const { time } = this.game;
    for (const [account, entity] of team.members) {
      if (here.get(account) === entity) continue;
      this.release(entity);
      team.missing.set(account, time);
    }
    const before = team.missing.size;
    for (const [account, since] of team.missing)
      if (!accounts.includes(account) || time - since > PATIENCE) team.missing.delete(account);
    return team.missing.size < before;
  }

  /** What the first one is doing becomes the work of all. */
  private begin(key: string, members: Map<string, Entity>) {
    const [host] = members.values();
    const work = workOf(host!);
    const isFitting = work && work.k !== ESCORT && canBeShared(work.k) && !isComplete(work);
    const team: Team = {
      members,
      missing: new Map(),
      work: isFitting ? { ...work, solo: work.goal } : null,
      workers: new Map(),
      shares: new Map(),
      turns: 0,
      loners: new Set(),
    };
    this.teams.set(key, team);
    for (const entity of members.values()) this.teamOf.set(entity, team);
    this.assign(team);
  }

  private dissolve(key: string, team: Team) {
    this.teams.delete(key);
    for (const entity of team.members.values()) this.release(entity);
  }

  /** Somebody goes on alone, with what is left of the work for one. */
  private release(entity: Entity) {
    this.teamOf.delete(entity);
    const work = workOf(entity);
    if (!work || !(isShared(work) || work.k === ESCORT || isPause(work))) return;
    const own = takeAlong(entity, work);
    setWork(entity, own);
    if (entity.gone || !entity.client || !entity.alive) return;
    if (!entity.duty) nextDuty(this.game, entity);
    else this.tell(entity);
  }

  // ---- what everyone does next ----

  /** Gives everyone something to do. What is going on stays, as long as it is still the right thing. */
  private assign(team: Team, previous?: string) {
    const places = [...team.members.values()].filter(isHere).map((entity) => this.placeOf(entity));
    for (const { entity, open } of places) if (!open.length) markLessonsFinished(entity);
    const alone = places.filter(isOnTheirOwn);
    const others = places.filter((place) => !alone.includes(place));
    for (const place of alone) this.giveOwnLesson(place);
    const learners = others.filter(({ next }) => next !== undefined);
    const beginner = alone.find(({ next }) => next !== undefined);
    if (learners.length) this.teach(team, learners, others);
    else if (beginner && others.every(({ open }) => !open.length)) {
      this.share(team, null, [], others);
      for (const place of others) this.accompany(team, place, beginner.entity);
    } else this.employ(team, others, previous);
    // the one who was missing at the end is not here any more
    const [worker] = team.workers.values();
    if (worker && team.work && isComplete(team.work)) this.finish(worker, workOf(worker)!);
  }

  private placeOf(entity: Entity): Place {
    const open = openLessons(entity, workOf(entity));
    const next = open.find((index) => possible(this.game, entity, lessonsOf(entity)[index]!.k));
    return { entity, open, next };
  }

  private giveOwnLesson({ entity, open, next }: Place) {
    if (next === undefined) return;
    const lesson = makeLesson(
      entity,
      next,
      open.filter((index) => index !== next),
    );
    const work = workOf(entity);
    if (work?.step === lesson.step && !isComplete(work)) return;
    setWork(entity, lesson);
    this.tell(entity);
  }

  /** The lesson of the one who has most of them ahead. Whoever is not there yet, or knows it already, comes along. */
  private teach(team: Team, learners: readonly Place[], others: readonly Place[]) {
    const pupil = learners.reduce((most, place) => (place.open.length > most.open.length ? place : most));
    const lesson = makeLesson(pupil.entity, pupil.next!);
    const isGoingOn = team.work?.step === lesson.step && !isComplete(team.work);
    const sharers = learners.filter(({ next }) => next === pupil.next);
    this.share(team, isGoingOn ? team.work : lesson, sharers, others);
    for (const place of others) if (!sharers.includes(place)) this.accompany(team, place, pupil.entity);
  }

  /** Ordinary work for everyone. */
  private employ(team: Team, others: readonly Place[], previous?: string) {
    team.loners.clear();
    if (!others.length) {
      this.share(team, null, [], others);
      return;
    }
    // while the work is chosen it has to suit all of them
    team.workers = byAccount(others);
    const isGoingOn = previous === undefined && team.work?.step === PLAIN && !isComplete(team.work);
    const work = isGoingOn ? team.work! : this.chooseFor(team, previous);
    const able = others.filter(({ entity }) => !isForAnyone(work.k) || possible(this.game, entity, work.k));
    const workers = able.length ? able : others;
    this.share(team, work, workers, others);
    for (const place of others) if (!workers.includes(place)) this.accompany(team, place, workers[0]!.entity);
  }

  private chooseFor(team: Team, previous?: string): Duty {
    const workers = [...team.workers.values()];
    // prey has to be brought home by the one who carries it
    const carrier = workers.find(({ prey }) => prey > 0);
    const work = chooseWork(this.game, carrier ?? workers[team.turns++ % workers.length]!, previous);
    this.noteChoice(team, work);
    return work;
  }

  /** Nobody in the team gets the same again at once. */
  private noteChoice({ members }: Team, { k, zone }: Duty) {
    for (const member of members.values()) {
      remember(member, k);
      if (zone !== undefined) member.lastZone = zone;
    }
  }

  /** Gives this work to the workers. Null: there is none to share at the moment. */
  private share(team: Team, work: Duty | null, workers: readonly Place[], others: readonly Place[]) {
    if (work !== team.work || !work) team.shares.clear();
    team.workers = byAccount(workers);
    team.work = work && this.sizeFor(work, [...team.workers.values()]);
    if (!team.work) return;
    const lesson = lessonIndex(others[0]!.entity, team.work);
    for (const { entity, open } of workers)
      setWork(entity, { ...team.work, at: undefined, left: open.filter((index) => index !== lesson) });
    for (const { entity } of workers) this.tell(entity);
  }

  /** The bar stays where it is when somebody comes or goes. Only a place has to be seen by everyone who is here. */
  private sizeFor(work: Duty, workers: readonly Entity[]): Duty {
    const { solo = work.goal } = work;
    const goal = goalForTeam(work.k, solo, workers.length);
    if (work.k !== 'visit') return { ...work, solo, goal, n: progressTowards(goal, work) };
    const seen = workers.map(({ id }) => id).filter((id) => work.seen?.includes(id));
    return { ...work, solo, goal, seen, n: seen.length };
  }

  /** Beside somebody whose work nobody can share. */
  private accompany(team: Team, { entity, open }: Place, friend: Entity) {
    const work = workOf(friend)!;
    const own = workOf(entity);
    if (!team.loners.has(accountOf(entity))) {
      const { k, step, goal, n, job, risk } = work;
      const their: Duty['their'] = [k, step];
      setWork(entity, { k: ESCORT, goal, n, job, risk, step: PLAIN, left: open, with: friend.id, their });
    } else if (!own || isShared(own) || own.k === ESCORT || isComplete(own)) {
      setWork(entity, { ...chooseWork(this.game, entity), left: open });
    } else return;
    this.tell(entity);
  }

  /** The page hears of it, unless something more important is on its card. */
  private tell(entity: Entity) {
    if (entity.duty && !isInterruption(entity.duty)) send(this.game, entity);
  }

  /** Everybody who works on it, or comes along, has nothing to do for a moment. `lesson`: done, or not wanted any more. */
  private clear(team: Team, lesson = -1) {
    for (const member of team.members.values()) {
      const work = workOf(member);
      if (!work || !(isShared(work) || work.k === ESCORT)) continue;
      const open = openLessons(member, work).filter((index) => index !== lesson);
      setWork(member, makePause(work.k, open));
    }
    team.work = null;
    team.shares.clear();
  }

  // ---- questions of the other parts ----

  /** Everybody who works on the same as this one; only the entity itself when nothing is shared. */
  workersWith(entity: Entity): readonly Entity[] {
    const team = this.teamOf.get(entity);
    if (!team || !isWorker(team, entity)) return [entity];
    return [...team.workers.values()].filter((worker) => worker === entity || (worker.alive && !!worker.client));
  }

  /** Whether the work can be given to somebody. What is shared has to suit everyone. */
  suits(entity: Entity, name: string): boolean {
    const workers = this.workersWith(entity);
    const canDo = (worker: Entity) => possible(this.game, worker, name);
    if (workers.length < 2) return canDo(entity);
    return canBeShared(name) && (isForAnyone(name) ? workers.some(canDo) : workers.every(canDo));
  }

  /** The scene that somebody has begun is that of everybody who works on the same, see scenes.ts. */
  tie(entity: Entity, duty: Duty, scene: number) {
    duty.scene = scene;
    const team = this.teamOf.get(entity);
    if (!team?.work || !isShared(duty)) return;
    team.work.scene = scene;
    for (const worker of team.workers.values()) {
      const work = workOf(worker);
      if (work && isShared(work)) work.scene = scene;
    }
  }

  /** The same work for all who share it: there is more of it. */
  enlarge(entity: Entity, duty: Duty): Duty {
    const workers = this.workersWith(entity);
    return workers.length < 2 ? duty : this.sizeFor(duty, workers);
  }

  /** For the page: number in the party and share of the goal, for everyone who works on it. */
  sharesOf(entity: Entity, duty: Duty): [n: number, share: number][] | undefined {
    const team = this.teamOf.get(entity);
    if (!team?.work || !(isShared(duty) || duty.k === ESCORT)) return undefined;
    return [...team.workers.keys()].map((account) => [
      this.game.parties.numberOf(account),
      +(team.shares.get(account) ?? 0).toFixed(3),
    ]);
  }

  // ---- while they work ----

  /** Somebody has got ahead. */
  advance(entity: Entity, duty: Duty, gained: number) {
    const team = this.teamOf.get(entity);
    if (!team?.work || !isShared(duty)) return;
    const account = accountOf(entity);
    team.shares.set(account, (team.shares.get(account) ?? 0) + gained / duty.goal);
    for (const member of team.members.values()) {
      const work = workOf(member);
      if (!work || !(isShared(work) || work.k === ESCORT)) continue;
      work.n = duty.n;
      if (isShared(work)) work.seen = duty.seen;
    }
    Object.assign(team.work, { n: duty.n, seen: duty.seen });
  }

  /** Tells everyone on whose card it is how far they are. */
  report(entity: Entity, duty: Duty) {
    const team = this.teamOf.get(entity);
    if (!team || !isShared(duty)) this.tell(entity);
    else for (const member of team.members.values()) if (isOnCard(member)) this.tell(member);
  }

  /** The shared work is done: everyone who took part gets the whole reward. Returns false when it was not shared. */
  finish(entity: Entity, duty: Duty): boolean {
    const team = this.teamOf.get(entity);
    if (!team || !isShared(duty)) return false;
    const takers = [...team.members.values()].filter((member) => {
      const work = workOf(member);
      return !!work && (isShared(work) || work.k === ESCORT);
    });
    const earners = takers.filter((member) => this.hasTakenPart(team, member));
    for (const member of takers) {
      if (earners.includes(member)) reward(this.game, member, workOf(member)!, true);
      else member.client?.event({ t: 'teamnews', k: 'missed', by: entity.name });
    }
    for (const [index, one] of earners.entries())
      for (const other of earners.slice(index + 1)) this.game.bonds.countShared(one, other);
    this.clear(team, lessonIndex(entity, duty));
    this.assign(team, duty.k);
    this.offer(team);
    return true;
  }

  private hasTakenPart({ shares, members }: Team, entity: Entity): boolean {
    if (!this.isActive(entity)) return false;
    if (shares.has(accountOf(entity))) return true;
    return [...members].some(([account, other]) => shares.has(account) && isNear(entity, other));
  }

  private isActive({ client }: Entity): boolean {
    return !!client && this.game.time - client.activeAt <= TEAM.active;
  }

  /** Somebody has finished what nobody could share: whoever was beside that one has helped. */
  thank(entity: Entity) {
    const team = this.teamOf.get(entity);
    if (!team) return;
    for (const member of team.members.values()) {
      const work = workOf(member);
      if (work?.k !== ESCORT || work.with !== entity.id) continue;
      if (this.isActive(member) && isNear(member, entity)) reward(this.game, member, work, true);
    }
  }

  private offer({ workers }: Team) {
    const chooser = [...workers.values()].find(({ duty }) => duty && !isInterruption(duty));
    if (chooser) offer(this.game, chooser);
  }

  // ---- other work ----

  /**
   * Somebody is done with their own work, or the work of all has become impossible. `lessons`: those that are still to
   * come. Returns false when nothing is shared.
   */
  provide(entity: Entity, lessons: readonly number[], previous = ''): boolean {
    const team = this.teamOf.get(entity);
    if (!team) return false;
    const work = workOf(entity);
    const isOfAll = !!work && isShared(work);
    if (isOfAll) this.clear(team);
    else setWork(entity, makePause(previous, [...lessons]));
    this.assign(team, isOfAll ? previous : undefined);
    return true;
  }

  /** Somebody does not want this work: then nobody has to do it. Returns false when it is not shared. */
  skip(entity: Entity, duty: Duty): boolean {
    const team = this.teamOf.get(entity);
    if (!team) return false;
    if (duty.k === ESCORT) {
      team.loners.add(accountOf(entity));
      setWork(entity, { ...chooseWork(this.game, entity), left: duty.left ?? [] });
      this.tell(entity);
      offer(this.game, entity);
      return true;
    }
    if (!isShared(duty)) return false;
    this.clear(team, lessonIndex(entity, duty));
    this.announce(team, entity, 'skipped');
    this.assign(team, duty.k);
    this.offer(team);
    return true;
  }

  /** Somebody has chosen this work for all of them. Returns false when nothing is shared. */
  select(entity: Entity, duty: Duty): boolean {
    const team = this.teamOf.get(entity);
    if (!team?.work || !isWorker(team, entity) || duty.step !== PLAIN || !canBeShared(duty.k)) return false;
    this.clear(team);
    this.noteChoice(team, duty);
    team.work = { ...duty, goal: duty.solo ?? duty.goal, solo: duty.solo ?? duty.goal };
    this.announce(team, entity, 'chosen');
    this.assign(team);
    return true;
  }

  /** Somebody is already at a later lesson. Returns the duty that stands for it, if it can be shared now. */
  jump(entity: Entity, current: Duty, lesson: number, laterOf: (member: Entity) => number[]): Duty | null {
    const team = this.teamOf.get(entity);
    if (!team) return null;
    const members = isShared(current) && current.step !== PLAIN ? this.workersWith(entity) : [entity];
    for (const member of members) setWork(member, makePause(current.k, [lesson, ...laterOf(member)]));
    if (isShared(current)) this.clear(team);
    this.assign(team);
    const work = workOf(entity);
    return work && lessonIndex(entity, work) === lesson ? work : null;
  }

  private announce({ members }: Team, by: Entity, k: 'skipped' | 'chosen') {
    for (const member of members.values()) {
      if (member === by) continue;
      // what was offered to this one is not open any more
      const hadChoice = member.offers.length > 0;
      member.offers = [];
      if (hadChoice) member.client?.event({ t: 'offer', s: 0, cur: 0, l: [] });
      member.client?.event({ t: 'teamnews', k, by: by.name });
    }
  }
}

const isWorker = ({ workers }: Team, entity: Entity) => workers.get(accountOf(entity)) === entity;

/** Whether the page shows the shared work, or that of somebody whom the player accompanies. */
const isOnCard = ({ duty }: Entity) => !!duty && (isShared(duty) || duty.k === ESCORT);

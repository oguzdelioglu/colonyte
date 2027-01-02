// The livelier tasks that are going on: each of them is a scene, see scenes/. It begins when somebody gets the task, belongs
// to everyone who shares the work, and ends when nobody has the task any more. While its player has something more urgent to
// do, it waits.
import { isSceneTask, type SceneTask } from '../shared/scenes.ts';
import { send } from './duty/assign.ts';
import { workOf } from './duty/team.ts';
import type { Duty } from './duty/types.ts';
import { hasMoved, whereabouts } from './duty/whereabouts.ts';
import type { Entity } from './entity.ts';
import type { Game } from './game.ts';
import { Beetles } from './scenes/beetle.ts';
import { Breeze } from './scenes/breeze.ts';
import { Butterfly } from './scenes/butterfly.ts';
import { Cobweb } from './scenes/cobweb.ts';
import { Hungry } from './scenes/hungry.ts';
import { Inspect } from './scenes/inspect.ts';
import { Lights } from './scenes/lights.ts';
import { MothHunt } from './scenes/mothhunt.ts';
import { Scout } from './scenes/scout.ts';
import { Shift } from './scenes/shift.ts';
import { Stray } from './scenes/stray.ts';
import type { Assignment, Scene, Setting } from './scenes/types.ts';
import { Young } from './scenes/young.ts';

const KINDS: Record<SceneTask, new (setting: Setting) => Scene> = {
  breeze: Breeze,
  hungry: Hungry,
  shift: Shift,
  inspect: Inspect,
  beetle: Beetles,
  butterfly: Butterfly,
  young: Young,
  stray: Stray,
  cobweb: Cobweb,
  scout: Scout,
  mothhunt: MothHunt,
  lights: Lights,
};

/** The page counts the seconds by itself. It hears of them when there are more of them than it knows. */
const MORE_SECONDS = 1;

const idsOf = ({ guests }: Assignment) => guests?.map(({ id }) => id);

export class Scenes {
  private readonly game: Game;
  private readonly scenes = new Map<number, Scene>();
  private nextId = 1;

  constructor(game: Game) {
    this.game = game;
  }

  /** In every tick. */
  tick() {
    if (!this.scenes.size) return;
    this.gather();
    for (const scene of [...this.scenes.values()]) {
      if (!scene.isWanted) this.end(scene);
      else if (scene.workers.length) this.advance(scene);
    }
  }

  /** Once per second. */
  review() {
    for (const scene of this.scenes.values()) {
      if (!scene.workers.length) continue;
      scene.isPossible = scene.review();
      for (const worker of scene.workers) this.refresh(scene, worker, true);
    }
  }

  private advance(scene: Scene) {
    scene.step();
    for (const worker of scene.workers) this.refresh(scene, worker);
  }

  /** Finds out who is at which scene. */
  private gather() {
    const workers = new Map<Scene, Entity[]>();
    for (const scene of this.scenes.values()) scene.isWanted = false;
    for (const { entity } of this.game.clients) {
      const work = entity && workOf(entity);
      const scene = work && this.sceneOf(work);
      if (!scene) continue;
      scene.isWanted = true;
      if (entity.duty === work) workers.set(scene, [...(workers.get(scene) ?? []), entity]);
    }
    for (const scene of this.scenes.values()) scene.workers = workers.get(scene) ?? [];
  }

  private sceneOf = ({ scene }: Duty) => (scene === undefined ? undefined : this.scenes.get(scene));

  private begin(worker: Entity, duty: Duty): Scene {
    const scene = new KINDS[duty.k as SceneTask]({ game: this.game, id: this.nextId++, duty, worker });
    this.scenes.set(scene.id, scene);
    this.game.teams.tie(worker, duty, scene.id);
    return scene;
  }

  private end(scene: Scene) {
    this.scenes.delete(scene.id);
    scene.end();
  }

  /** Whether the task can be finished as far as its scene is concerned. */
  isPossible(duty: Duty): boolean {
    return this.sceneOf(duty)?.isPossible ?? true;
  }

  onDeed(worker: Entity, duty: Duty, deed: string, amount: number) {
    this.sceneOf(duty)?.onDeed(worker, deed, amount);
  }

  /** Writes into the duty what its owner has to do right now. Whoever gets the task first begins the scene. */
  describe(worker: Entity, duty: Duty) {
    if (!isSceneTask(duty.k)) return;
    const scene = this.sceneOf(duty) ?? this.begin(worker, duty);
    const assignment = scene.partOf(worker);
    const { part, at, foe, cell, cut, ttl = scene.ttl } = assignment;
    Object.assign(duty, { part, at, cell, cut, guests: idsOf(assignment), foe: undefined, ttl }, whereabouts(foe));
  }

  /** Tells the page when something has changed. `withPlaces`: also when only the being that it is about has moved. */
  private refresh(scene: Scene, worker: Entity, withPlaces = false) {
    const { duty } = worker;
    if (duty?.scene !== scene.id) return;
    const assignment = scene.partOf(worker);
    const { part, at, foe, cell, cut, ttl = scene.ttl } = assignment;
    const isOther =
      duty.part !== part ||
      duty.foe?.[0] !== foe?.id ||
      duty.cell !== cell ||
      duty.cut?.length !== cut?.length ||
      duty.guests?.join() !== idsOf(assignment)?.join();
    const isSomewhereElse = foe ? withPlaces && hasMoved(duty.at, whereabouts(foe).at) : hasMoved(duty.at, at);
    const hasOtherClock =
      (duty.ttl === undefined) !== (ttl === undefined) || (ttl ?? 0) - (duty.ttl ?? 0) > MORE_SECONDS;
    duty.ttl = ttl;
    if (isOther || isSomewhereElse || hasOtherClock) send(this.game, worker);
  }
}

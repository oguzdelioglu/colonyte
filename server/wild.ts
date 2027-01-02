// The animals of the wild: crab spider, mantis, dragonfly, lizard, wax moth, ant, caterpillar (grub) and mouse. Beetles and
// butterflies come only for a task, see ./scenes/.
// Every attack is announced first (warning time) and then aims at the place where the player is at that moment: a dash
// to the side avoids it and gives a short chance to strike back.
// Animals without a player nearby sleep; bot bees are not hunted as hard as players.
// The behaviour of each animal is in a file of its own in ./wild/.
import { Act, Mode } from '../shared/actions.ts';
import { Kind } from '../shared/constants.ts';
import { GROUNDS, WILD } from '../shared/wild.ts';
import type { Entity } from './entity.ts';
import type { Game } from './game.ts';
import { ambush } from './wild/ambusher.ts';
import { crawlLikeAnt, onAntHurt } from './wild/ant.ts';
import { isPreyOf, loseTarget } from './wild/attack.ts';
import type { Beast } from './wild/beast.ts';
import { runLikeBeetle } from './wild/beetle.ts';
import { flyLikeDragonfly, onDragonflyHurt } from './wild/dragonfly.ts';
import { flyLikeButterfly, flyLikeMoth } from './wild/flutter.ts';
import { crawlLikeGrub } from './wild/grub.ts';
import { liveLikeLizard, onLizardHurt } from './wild/lizard.ts';
import { crawlLikeMoth, onMothHurt } from './wild/moth.ts';
import { driveOff, liveLikeMouse, onMouseHurt } from './wild/mouse.ts';
import { turnTo } from './wild/movement.ts';
import { findPlace, isPlayerNear, type Place, takeFlowerColor } from './wild/placement.ts';

import { Zone } from './zones.ts';

export { dodged, evading } from './wild/attack.ts';
export type { Beast } from './wild/beast.ts';

/** Animals only move while a player is within this distance (cm). */
const AWAKE_RADIUS = 340;
/** Animals out of season disappear once no player is within this distance (cm). */
const RETREAT_RADIUS = 160;
/** An animal that has been hurt stays angry for this long (s). */
const ANGER_SECONDS = 8;
/** Key of the moth night in the table of the next births. */
const MOTH_VISIT = 'moth';
/** These guests decide for themselves how long they stay. */
const STUBBORN_GUESTS: readonly number[] = [Kind.moth, Kind.mouse];

const birthKey = (zone: number, kind: number) => `${zone}:${kind}`;

export class Wild {
  game: Game;
  list: Beast[] = [];
  /** Whether animals settle on their own. */
  settles: boolean;
  /** Game time of the earliest next birth, by zone and kind. */
  private nextBirth = new Map<string, number>();

  constructor(game: Game, on: boolean) {
    this.game = game;
    this.settles = on;
  }

  // ---- access ----
  // what belongs to the task of somebody is nobody else's business, see scenes/
  countAlive(kind: number, zone = -1) {
    let count = 0;
    for (const { animal, zone: own } of this.list)
      if (animal.kind === kind && animal.alive && !animal.isGuest && (zone < 0 || own === zone)) count++;
    return count;
  }

  /** The nearest living animal of this kind or these kinds. */
  nearest(kind: number | number[], entity: Entity, max = 1e9): Entity | null {
    const kinds = Array.isArray(kind) ? kind : [kind];
    let nearest: Entity | null = null;
    let nearestSquared = max * max;
    for (const beast of this.list) {
      if (!kinds.includes(beast.animal.kind) || !beast.animal.alive || beast.animal.isGuest) continue;
      const squared = beast.animal.distanceSquaredTo(entity.body);
      if (squared < nearestSquared) {
        nearestSquared = squared;
        nearest = beast.animal;
      }
    }
    return nearest;
  }

  beastOf(entity: Entity) {
    return this.list.find((beast) => beast.animal === entity) ?? null;
  }

  // ---- population ----
  /**
   * Puts an animal into the zone; null if there is no free place out of sight. Guests come and go with a world event or a
   * task, which may know a place for them.
   */
  spawn(kind: number, zone: number, guest = false, place: Place | null = findPlace(this, kind, zone)): Beast | null {
    const { rng } = this.game;
    const spec = WILD[kind]!;
    if (!place) return null;
    const [x, y, z] = place.position;
    const [nx, ny, nz] = place.normal;
    const animal = this.game.spawn(kind);
    animal.hp = spec.hp;
    const mode = place.isInAir ? Mode.fly : Mode.walk;
    Object.assign(animal.body, { x, y, z, nx, ny, nz, mode, hx: 0, hy: 0, hz: 1, tag: 0 });
    const angle = rng.range(0, 6.28);
    turnTo(animal, Math.cos(angle), 0, Math.sin(angle), 1);
    const beast: Beast = {
      animal,
      spec,
      zone,
      state: kind === Kind.mouse ? 'enter' : 'rest',
      stateTimeLeft: rng.range(2, 8),
      attackCooldown: 1.5,
      target: null,
      goalX: 0,
      goalY: 0,
      goalZ: 0,
      homeX: x,
      homeY: y,
      homeZ: z,
      seat: place.flower,
      guest,
      angerLeft: 0,
      phase: rng.range(0, 6.28),
      progress: 0,
      leap: null,
      leaps: 0,
    };
    if (place.flower >= 0) takeFlowerColor(this.game.world, beast);
    this.list.push(beast);
    return beast;
  }

  remove(beast: Beast) {
    const index = this.list.indexOf(beast);
    if (index >= 0) this.list.splice(index, 1);
    if (beast.animal.alive) this.game.remove(beast.animal);
  }

  /** The animals that came with an event leave, or only those of one kind. */
  sendGuestsAway(kind = -1) {
    for (const beast of [...this.list]) {
      const own = beast.animal.kind;
      const isMeant = kind < 0 ? !STUBBORN_GUESTS.includes(own) : own === kind;
      if (beast.guest && !beast.animal.isGuest && isMeant) this.remove(beast);
    }
  }

  /** Every 2 seconds: animals in season settle, the dead are replaced after a while, those out of season leave. */
  private populate() {
    const { sky } = this.game;
    const { season } = sky.calendar;
    const isWinter = season > 2.9 || season < 0.1;
    this.clearList(isWinter);
    if (!this.settles || isWinter || sky.temp < 7) return;
    this.settleAnimals();
    this.inviteMoth();
  }

  private clearList(isWinter: boolean) {
    const { sky, rng, time } = this.game;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const beast = this.list[i]!;
      const { animal, guest, spec, zone } = beast;
      if (animal.gone) {
        this.list.splice(i, 1);
        continue;
      }
      if (!animal.alive) {
        this.list.splice(i, 1);
        if (!guest) this.nextBirth.set(birthKey(zone, animal.kind), time + rng.range(45, 90));
        continue;
      }
      if (guest) continue;
      const isOutOfSeason = isWinter || (!spec.night && sky.night > 0.75) || sky.temp < 6;
      const { x, y, z } = animal.body;
      if (isOutOfSeason && !isPlayerNear(this.game, x, y, z, RETREAT_RADIUS)) this.remove(beast);
    }
  }

  private settleAnimals() {
    const { sky, time } = this.game;
    const isStart = time < 4;
    let birthsLeft = 2;
    GROUNDS.forEach((ground, zone) => {
      for (const [kind, wanted] of ground.foes) {
        if (birthsLeft <= 0 || (!WILD[kind]!.night && sky.night > 0.6)) continue;
        if (this.countAlive(kind, zone) >= wanted || time < (this.nextBirth.get(birthKey(zone, kind)) ?? 0)) continue;
        if (isStart) this.fillZone(kind, zone, wanted);
        else if (this.spawn(kind, zone)) birthsLeft--;
      }
    });
  }

  private fillZone(kind: number, zone: number, wanted: number) {
    while (this.countAlive(kind, zone) < wanted) {
      if (!this.spawn(kind, zone)) return;
    }
  }

  /** At night a single wax moth gets into the hive now and then. */
  private inviteMoth() {
    const { clients, sky, time, rng } = this.game;
    if (!clients.size || sky.night <= 0.7 || this.countAlive(Kind.moth) >= 1) return;
    if (time <= (this.nextBirth.get(MOTH_VISIT) ?? 0)) return;
    this.nextBirth.set(MOTH_VISIT, time + rng.range(120, 220));
    this.spawn(Kind.moth, Zone.hive, true);
  }

  // ---- behaviour ----
  step(dt: number) {
    if (this.game.tick % 60 === 7) this.populate();
    if (!this.game.clients.size) return;
    for (const beast of [...this.list]) {
      const { body } = beast.animal;
      if (beast.animal.gone || !beast.animal.alive) continue;
      // a mouse plunders whether anybody is watching or not
      const isAwake = beast.animal.kind === Kind.mouse || isPlayerNear(this.game, body.x, body.y, body.z, AWAKE_RADIUS);
      if (!isAwake) {
        if (beast.state === 'leave') this.remove(beast);
        else this.sleep(beast);
        continue;
      }
      beast.attackCooldown = Math.max(0, beast.attackCooldown - dt);
      beast.stateTimeLeft -= dt;
      beast.angerLeft = Math.max(0, beast.angerLeft - dt);
      this.checkTarget(beast);
      this.act(beast, dt);
    }
  }

  private sleep(beast: Beast) {
    const { body } = beast.animal;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    if (beast.target) loseTarget(beast);
    if (beast.state === 'rest' || beast.state === 'go' || beast.state === 'steal') return;
    beast.state = 'rest';
    beast.animal.setAct(Act.none);
  }

  private checkTarget(beast: Beast) {
    if (!beast.target || (!beast.target.gone && isPreyOf(beast, beast.target))) return;
    loseTarget(beast);
    if (beast.state !== 'aim' && beast.state !== 'chase') return;
    beast.state = 'rest';
    beast.animal.setAct(Act.none);
  }

  private act(beast: Beast, dt: number) {
    switch (beast.animal.kind) {
      case Kind.crab:
      case Kind.mantis:
        ambush(this, beast, dt);
        break;
      case Kind.dragonfly:
        flyLikeDragonfly(this, beast, dt);
        break;
      case Kind.lizard:
        liveLikeLizard(this, beast, dt);
        break;
      case Kind.ant:
        crawlLikeAnt(this, beast, dt);
        break;
      case Kind.moth:
        if (beast.animal.body.mode === Mode.fly) flyLikeMoth(this, beast, dt);
        else crawlLikeMoth(this, beast, dt);
        break;
      case Kind.butterfly:
        flyLikeButterfly(this, beast, dt);
        break;
      case Kind.mouse:
        liveLikeMouse(this, beast, dt);
        break;
      case Kind.beetle:
        runLikeBeetle(this, beast, dt);
        break;
      default:
        crawlLikeGrub(this, beast, dt);
    }
  }

  /** An animal that has been hurt gets angry or runs away. */
  onHurt(entity: Entity, by: Entity | null) {
    const beast = this.beastOf(entity);
    if (!beast) return;
    beast.angerLeft = ANGER_SECONDS;
    if (entity.kind === Kind.dragonfly) onDragonflyHurt(this, beast);
    else if (entity.kind === Kind.lizard) onLizardHurt(beast);
    else if (entity.kind === Kind.ant && by) onAntHurt(beast);
    else if (entity.kind === Kind.moth) onMothHurt(beast);
    else if (entity.kind === Kind.mouse) onMouseHurt(this, beast);
  }

  /** An animal that is too large to be killed has had enough. */
  driveOff(entity: Entity) {
    const beast = this.beastOf(entity);
    if (beast) driveOff(beast);
  }
}

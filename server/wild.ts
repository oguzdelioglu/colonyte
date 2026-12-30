// The animals of the wild: crab spider, mantis, dragonfly, lizard, wax moth, ant and caterpillar (grub).
// Every attack is announced first (warning time) and then aims at the place where the player is at that moment: a dash
// to the side avoids it and gives a short chance to strike back.
// Animals without a player nearby sleep; bot bees are not hunted as hard as players.
// The behaviour of each animal is in a file of its own in ./wild/.
import { Act, Mode } from '../shared/actions.ts';
import { Kind } from '../shared/constants.ts';
import { GROUNDS, WILD } from '../shared/wild.ts';
import type { Ent } from './ent.ts';
import type { Game } from './game.ts';
import { ambush } from './wild/ambusher.ts';
import { crawlLikeAnt, onAntHurt } from './wild/ant.ts';
import { isPreyOf, loseTarget } from './wild/attack.ts';
import type { Beast } from './wild/beast.ts';
import { flyLikeDragonfly, onDragonflyHurt } from './wild/dragonfly.ts';
import { crawlLikeGrub } from './wild/grub.ts';
import { liveLikeLizard, onLizardHurt } from './wild/lizard.ts';
import { crawlLikeMoth, onMothHurt } from './wild/moth.ts';
import { turnTo } from './wild/movement.ts';
import { findPlace, isPlayerNear, takeFlowerColor } from './wild/placement.ts';

export { dodged, evading } from './wild/attack.ts';
export type { Beast } from './wild/beast.ts';

/** Animals only move while a player is within this distance (cm). */
const AWAKE_RADIUS = 340;
/** Animals out of season disappear once no player is within this distance (cm). */
const RETREAT_RADIUS = 160;
/** An animal that has been hurt stays angry for this long (s). */
const ANGER_SECONDS = 8;
/** Zone number of the hive (see ZONE_KEYS). */
const HIVE_ZONE = 8;
/** Key of the moth night in the table of the next births. */
const MOTH_VISIT = 'moth';

const birthKey = (zone: number, kind: number) => `${zone}:${kind}`;

export class Wild {
  g: Game;
  list: Beast[] = [];
  /** Whether animals settle on their own. */
  on: boolean;
  /** Game time of the earliest next birth, by zone and kind. */
  private nextBirth = new Map<string, number>();

  constructor(g: Game, on: boolean) {
    this.g = g;
    this.on = on;
  }

  // ---- access ----
  alive(kind: number, zone = -1) {
    let count = 0;
    for (const beast of this.list)
      if (beast.e.kind === kind && beast.e.alive && (zone < 0 || beast.zone === zone)) count++;
    return count;
  }

  /** The nearest living animal of this kind or these kinds. */
  nearest(kind: number | number[], e: Ent, max = 1e9): Ent | null {
    const kinds = Array.isArray(kind) ? kind : [kind];
    let nearest: Ent | null = null;
    let nearestSquared = max * max;
    for (const beast of this.list) {
      if (!kinds.includes(beast.e.kind) || !beast.e.alive) continue;
      const squared = beast.e.dist2(e.body);
      if (squared < nearestSquared) {
        nearestSquared = squared;
        nearest = beast.e;
      }
    }
    return nearest;
  }

  of(e: Ent) {
    return this.list.find((beast) => beast.e === e) ?? null;
  }

  // ---- population ----
  /** Puts an animal into the zone; null if there is no free place out of sight. Guests come and go with a world event. */
  spawn(kind: number, zone: number, guest = false): Beast | null {
    const { rng } = this.g;
    const spec = WILD[kind]!;
    const place = findPlace(this, kind, zone);
    if (!place) return null;
    const [x, y, z] = place.position;
    const [nx, ny, nz] = place.normal;
    const animal = this.g.spawn(kind);
    animal.hp = spec.hp;
    const mode = kind === Kind.dragonfly ? Mode.fly : Mode.walk;
    Object.assign(animal.body, { x, y, z, nx, ny, nz, mode, hx: 0, hy: 0, hz: 1, tag: 0 });
    const angle = rng.range(0, 6.28);
    turnTo(animal, Math.cos(angle), 0, Math.sin(angle), 1);
    const beast: Beast = {
      e: animal,
      s: spec,
      zone,
      st: 'rest',
      t: rng.range(2, 8),
      cool: 1.5,
      target: null,
      px: 0,
      py: 0,
      pz: 0,
      hx: x,
      hy: y,
      hz: z,
      ref: place.flower,
      guest,
      mad: 0,
      a: rng.range(0, 6.28),
      hot: 0,
    };
    if (place.flower >= 0) takeFlowerColor(this.g.world, beast);
    this.list.push(beast);
    return beast;
  }

  remove(b: Beast) {
    const index = this.list.indexOf(b);
    if (index >= 0) this.list.splice(index, 1);
    if (b.e.alive) this.g.remove(b.e);
  }

  /** Every 2 seconds: animals in season settle, the dead are replaced after a while, those out of season leave. */
  private populate() {
    const { sky } = this.g;
    const { season } = sky.cal;
    const isWinter = season > 2.9 || season < 0.1;
    this.clearList(isWinter);
    if (!this.on || isWinter || sky.temp < 7) return;
    this.settleAnimals();
    this.inviteMoth();
  }

  private clearList(isWinter: boolean) {
    const { sky, rng, time } = this.g;
    for (let i = this.list.length - 1; i >= 0; i--) {
      const beast = this.list[i]!;
      const { e: animal, guest, s: spec, zone } = beast;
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
      if (isOutOfSeason && !isPlayerNear(this.g, x, y, z, RETREAT_RADIUS)) this.remove(beast);
    }
  }

  private settleAnimals() {
    const { sky, time } = this.g;
    const isStart = time < 4;
    let birthsLeft = 2;
    GROUNDS.forEach((ground, zone) => {
      for (const [kind, wanted] of ground.foes) {
        if (birthsLeft <= 0 || (!WILD[kind]!.night && sky.night > 0.6)) continue;
        if (this.alive(kind, zone) >= wanted || time < (this.nextBirth.get(birthKey(zone, kind)) ?? 0)) continue;
        if (isStart) this.fillZone(kind, zone, wanted);
        else if (this.spawn(kind, zone)) birthsLeft--;
      }
    });
  }

  private fillZone(kind: number, zone: number, wanted: number) {
    while (this.alive(kind, zone) < wanted) {
      if (!this.spawn(kind, zone)) return;
    }
  }

  /** At night a single wax moth gets into the hive now and then. */
  private inviteMoth() {
    const { clients, sky, time, rng } = this.g;
    if (!clients.size || sky.night <= 0.7 || this.alive(Kind.moth) >= 1) return;
    if (time <= (this.nextBirth.get(MOTH_VISIT) ?? 0)) return;
    this.nextBirth.set(MOTH_VISIT, time + rng.range(120, 220));
    this.spawn(Kind.moth, HIVE_ZONE, true);
  }

  // ---- behaviour ----
  step(dt: number) {
    if (this.g.tick % 60 === 7) this.populate();
    if (!this.g.clients.size) return;
    for (const beast of [...this.list]) {
      const { body } = beast.e;
      if (beast.e.gone || !beast.e.alive) continue;
      if (!isPlayerNear(this.g, body.x, body.y, body.z, AWAKE_RADIUS)) {
        this.sleep(beast);
        continue;
      }
      beast.cool = Math.max(0, beast.cool - dt);
      beast.t -= dt;
      beast.mad = Math.max(0, beast.mad - dt);
      this.checkTarget(beast);
      this.act(beast, dt);
    }
  }

  private sleep(beast: Beast) {
    const { body } = beast.e;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    if (beast.target) loseTarget(beast);
    if (beast.st === 'rest' || beast.st === 'go' || beast.st === 'steal') return;
    beast.st = 'rest';
    beast.e.setAct(Act.none);
  }

  private checkTarget(beast: Beast) {
    if (!beast.target || (!beast.target.gone && isPreyOf(beast, beast.target))) return;
    loseTarget(beast);
    if (beast.st !== 'aim' && beast.st !== 'chase') return;
    beast.st = 'rest';
    beast.e.setAct(Act.none);
  }

  private act(beast: Beast, dt: number) {
    switch (beast.e.kind) {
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
        crawlLikeMoth(this, beast, dt);
        break;
      default:
        crawlLikeGrub(this, beast, dt);
    }
  }

  /** An animal that has been hurt gets angry or runs away. */
  onHurt(e: Ent, by: Ent | null) {
    const beast = this.of(e);
    if (!beast) return;
    beast.mad = ANGER_SECONDS;
    if (e.kind === Kind.dragonfly) onDragonflyHurt(this, beast);
    else if (e.kind === Kind.lizard) onLizardHurt(beast);
    else if (e.kind === Kind.ant && by) onAntHurt(beast);
    else if (e.kind === Kind.moth) onMothHurt(beast);
  }
}

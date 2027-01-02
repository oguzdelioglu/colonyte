// The waggle dance tells the others where food is: the direction relative to the sun, and the distance by its duration.
import { Act, Mode } from '../../shared/actions.ts';
import { Button } from '../../shared/constants.ts';
import { DANCE } from '../../shared/move.ts';
import { bearing, sunDir } from '../../shared/seasons.ts';
import { COMB, COMB_BOTTOM, FLOWERS, HIVE, Surface } from '../../shared/world.ts';
import type { Entity, Site } from '../entity.ts';
import type { Game } from '../game.ts';

/** The dancer needs this much room to the edge of the comb, in cm. */
const DANCE_MARGIN = 4.5;
/** Bees within this distance notice the dance, players only when they follow closely, in cm. */
const AUDIENCE_DISTANCE = 14;
const FOLLOW_DISTANCE = 4.2;
const MAX_BOT_FOLLOWERS = 3;
/** The dance counts for a duty after this many circuits. */
const COUNTED_CIRCUIT = 2;
/** Experience for a circuit, for everybody who learns the place, and for learning it. */
const CIRCUIT_XP = 1;
const LISTENER_XP = 1.5;
const LESSON_XP = 1;
/** One place pays for this many circuits, and once for each listener. Another flight to the flowers makes it worth telling again. */
const PAID_CIRCUITS = 3;
/** Walking off ends the dance, but not in the first moment, in seconds. */
const MIN_DANCE_SECONDS = 0.6;

/** What a place has paid already: circuits, and the listeners by account or number. Gathering makes a new site. */
interface Told {
  circuits: number;
  listeners: Set<string | number>;
}
const toldSites = new WeakMap<Site, Told>();
/** A place that is given to somebody who knows none: its flowers have more than this, and so much was gathered there. */
const GOOD_SITE = { nectar: 0.5, yield: 5 } as const;

/** Flowers that are worth a dance, for somebody who knows none. Null: nothing is in bloom. */
export function goodSite({ world, flora, rng }: Game): Site | null {
  const flowers = world.flowers.filter(
    ({ id, species }) => world.open[species] && FLOWERS[species]!.nectar > 0 && flora.nectar[id]! > GOOD_SITE.nectar,
  );
  if (!flowers.length) return null;
  const { x, z, species } = rng.pick(flowers);
  return { x, z, sp: species, q: GOOD_SITE.yield };
}

function toldAbout(site: Site): Told {
  let told = toldSites.get(site);
  if (!told) {
    told = { circuits: 0, listeners: new Set() };
    toldSites.set(site, told);
  }
  return told;
}

/** During a dance the velocity of the body holds other values: vx the angle to the sun, vy the time, vz the length of a run. */
export function startDance(game: Game, entity: Entity) {
  const { body, site } = entity;
  if (!site || body.tag !== Surface.comb || body.mode !== Mode.walk || Math.abs(body.nx) < 0.8) {
    entity.client?.notify('nodance', entity);
    return;
  }
  if (!hasRoomToDance(game, entity)) {
    entity.client?.notify('danceroom', entity);
    return;
  }
  const [sunX, , sunZ] = sunDir(game.sky.calendar.day);
  const x = site.x - HIVE.x;
  const z = site.z - HIVE.z;
  body.mode = Mode.dance;
  body.vx = bearing(x, z) - bearing(sunX, sunZ);
  body.vy = 0;
  body.vz = DANCE.dur(Math.hypot(x, z));
  entity.circuits = 0;
  entity.setAct(Act.waggle);
}

function hasRoomToDance({ world }: Game, { body }: Entity): boolean {
  const height = body.y - world.hiveY;
  return (
    height <= COMB.top - DANCE_MARGIN &&
    height >= COMB_BOTTOM + DANCE_MARGIN &&
    Math.abs(body.z - HIVE.z) <= COMB.halfZ - DANCE_MARGIN
  );
}

export function continueDance(game: Game, entity: Entity) {
  const { body, site } = entity;
  if (!site || wantsToStop(entity)) {
    body.mode = Mode.walk;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    entity.setAct(Act.none);
    return;
  }
  const circuitSeconds = body.vz + DANCE.back;
  const isWaggling = body.vy % circuitSeconds < body.vz;
  const act = isWaggling ? Act.waggle : Act.danceTurn;
  if (entity.act !== act) entity.setAct(act);
  const circuits = Math.floor(body.vy / circuitSeconds);
  if (circuits <= entity.circuits) return;
  entity.circuits = circuits;
  const told = toldAbout(site);
  const knewBefore = told.listeners.size;
  const followers = tellAudience(game, entity, site, circuits);
  const pay = (told.circuits < PAID_CIRCUITS ? CIRCUIT_XP : 0) + (told.listeners.size - knewBefore) * LISTENER_XP;
  told.circuits++;
  if (pay) game.gain(entity, 'forager', pay);
  if (circuits === COUNTED_CIRCUIT) game.count(entity, 'dance', 1);
  if (followers) entity.client?.event({ t: 'followers', n: followers });
}

function wantsToStop(entity: Entity): boolean {
  if (entity.hp <= 0 || entity.pressed(Button.dance) || entity.pressed(Button.up)) return true;
  if (!entity.client) return false;
  const { wx, wy, wz } = entity.input;
  return Math.hypot(wx, wy, wz) > 0.6 && entity.body.vy > MIN_DANCE_SECONDS;
}

/** Tells the bees around about the site and returns how many listened. */
function tellAudience(game: Game, dancer: Entity, site: Site, circuits: number): number {
  const { body } = dancer;
  const { listeners } = toldAbout(site);
  let followers = 0;
  for (const other of game.near(body.x, body.y, body.z, AUDIENCE_DISTANCE)) {
    if (!canWatch(dancer, other)) continue;
    if (other.client) {
      if (other.distanceSquaredTo(body) >= FOLLOW_DISTANCE * FOLLOW_DISTANCE) continue;
      followers++;
      other.client.event({
        t: 'dance',
        by: dancer.name,
        x: Math.round(site.x),
        z: Math.round(site.z),
        sp: site.sp,
        k: circuits,
      });
      const account = other.owner?.id ?? other.id;
      if (!listeners.has(account)) game.gain(other, 'forager', LESSON_XP);
      listeners.add(account);
      game.count(other, 'follow', 1);
    } else if (other.bot?.role === 'forager' && followers < MAX_BOT_FOLLOWERS && !other.bot.tip) {
      other.bot.tip = { ...site };
      other.bot.visits = 0;
      listeners.add(other.id);
      followers++;
    }
  }
  return followers;
}

/** On the same side of the comb. */
const canWatch = (dancer: Entity, other: Entity) =>
  other !== dancer &&
  other.isBee &&
  other.isOnFeet &&
  other.body.tag === Surface.comb &&
  other.body.nx * dancer.body.nx >= 0.5;

// The waggle dance tells the others where food is: the direction relative to the sun, and the distance by its duration.
import { Act, Mode } from '../../shared/actions.ts';
import { Btn } from '../../shared/constants.ts';
import { DANCE } from '../../shared/move.ts';
import { bearing, sunDir } from '../../shared/seasons.ts';
import { COMB, COMB_BOTTOM, HIVE, Surf } from '../../shared/world.ts';
import type { Ent, Site } from '../ent.ts';
import type { Game } from '../game.ts';

/** The dancer needs this much room to the edge of the comb, in cm. */
const DANCE_MARGIN = 4.5;
/** Bees within this distance notice the dance, players only when they follow closely, in cm. */
const AUDIENCE_DISTANCE = 14;
const FOLLOW_DISTANCE = 4.2;
const MAX_BOT_FOLLOWERS = 3;
/** The dance counts for a duty after this many circuits. */
const COUNTED_CIRCUIT = 2;
/** Walking off ends the dance, but not in the first moment, in seconds. */
const MIN_DANCE_SECONDS = 0.6;

/** During a dance the velocity of the body holds other values: vx the angle to the sun, vy the time, vz the length of a run. */
export function startDance(game: Game, ent: Ent) {
  const { body, site } = ent;
  if (!site || body.tag !== Surf.comb || body.mode !== Mode.walk || Math.abs(body.nx) < 0.8) {
    ent.client?.notify('nodance', ent);
    return;
  }
  if (!hasRoomToDance(game, ent)) {
    ent.client?.notify('danceroom', ent);
    return;
  }
  const [sunX, , sunZ] = sunDir(game.sky.cal.day);
  const x = site.x - HIVE.x;
  const z = site.z - HIVE.z;
  body.mode = Mode.dance;
  body.vx = bearing(x, z) - bearing(sunX, sunZ);
  body.vy = 0;
  body.vz = DANCE.dur(Math.hypot(x, z));
  ent.circuits = 0;
  ent.setAct(Act.waggle);
}

function hasRoomToDance({ world }: Game, { body }: Ent): boolean {
  const height = body.y - world.hiveY;
  return (
    height <= COMB.top - DANCE_MARGIN &&
    height >= COMB_BOTTOM + DANCE_MARGIN &&
    Math.abs(body.z - HIVE.z) <= COMB.halfZ - DANCE_MARGIN
  );
}

export function continueDance(game: Game, ent: Ent) {
  const { body, site } = ent;
  if (!site || wantsToStop(ent)) {
    body.mode = Mode.walk;
    body.vx = 0;
    body.vy = 0;
    body.vz = 0;
    ent.setAct(Act.none);
    return;
  }
  const circuitSeconds = body.vz + DANCE.back;
  const isWaggling = body.vy % circuitSeconds < body.vz;
  const act = isWaggling ? Act.waggle : Act.danceTurn;
  if (ent.act !== act) ent.setAct(act);
  const circuits = Math.floor(body.vy / circuitSeconds);
  if (circuits <= ent.circuits) return;
  ent.circuits = circuits;
  const followers = tellAudience(game, ent, site, circuits);
  game.gain(ent, 'forager', 1 + followers * 1.5);
  if (circuits === COUNTED_CIRCUIT) game.count(ent, 'dance', 1);
  if (followers) ent.client?.event({ t: 'followers', n: followers });
}

function wantsToStop(ent: Ent): boolean {
  if (ent.hp <= 0 || ent.pressed(Btn.dance) || ent.pressed(Btn.up)) return true;
  if (!ent.client) return false;
  const { wx, wy, wz } = ent.input;
  return Math.hypot(wx, wy, wz) > 0.6 && ent.body.vy > MIN_DANCE_SECONDS;
}

/** Tells the bees around about the site and returns how many listened. */
function tellAudience(game: Game, dancer: Ent, site: Site, circuits: number): number {
  const { body } = dancer;
  let followers = 0;
  for (const other of game.near(body.x, body.y, body.z, AUDIENCE_DISTANCE)) {
    if (!canWatch(dancer, other)) continue;
    if (other.client) {
      if (other.dist2(body) >= FOLLOW_DISTANCE * FOLLOW_DISTANCE) continue;
      followers++;
      other.client.event({
        t: 'dance',
        by: dancer.name,
        x: Math.round(site.x),
        z: Math.round(site.z),
        sp: site.sp,
        k: circuits,
      });
      game.gain(other, 'forager', 1);
      game.count(other, 'follow', 1);
    } else if (other.bot?.role === 'forager' && followers < MAX_BOT_FOLLOWERS && !other.bot.tip) {
      other.bot.tip = { ...site };
      other.bot.visits = 0;
      followers++;
    }
  }
  return followers;
}

/** On the same side of the comb. */
const canWatch = (dancer: Ent, other: Ent) =>
  other !== dancer && other.isBee && other.up && other.body.tag === Surf.comb && other.body.nx * dancer.body.nx >= 0.5;

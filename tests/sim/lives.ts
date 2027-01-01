// What a lineage is worth. First a thousand fights between bees and hornets with and without a full tree of inheritance:
// the tree may make a player a quarter to three tenths stronger, and no more. Then twenty lives in a row at the pace of an
// average and of a fast player: there has to be something to gain in every one of them.
// node tests/sim/lives.ts [fights]   two tables, exit code 1 if a number is out of bounds
import type { Entity } from '../../server/entity.ts';
import type { Game } from '../../server/game.ts';
import { bequeath, inherit } from '../../server/legacy.ts';
import { applyLineage, levelOf, lineageOf } from '../../server/lineage.ts';
import { BEE_DAY_S, Button, JOBS, jobForAge, Kind, LIFE_DAYS } from '../../shared/constants.ts';
import {
  abilityPlaces,
  allPoints,
  BRANCH_POINTS,
  BRANCHES_OF,
  earnedAbilities,
  type Side,
  sideOf,
  type Tree,
} from '../../shared/lineage.ts';
import { titleFor } from '../../shared/ranking.ts';
import { Rng } from '../../shared/rng.ts';
import { createGame, faceTowards, makeExperienced, Player, placeInAir } from '../unit/helpers.ts';

const DEFAULT_FIGHTS = 1000;
const TICKS_PER_SECOND = 30;
const FIGHT_TICKS = 8 * TICKS_PER_SECOND;
/** After this many ticks the two stand differently. */
const TICKS_PER_TURN = 15;
const FULL_HEALTH = 100;
/** How much stronger a full tree may make a player, and how far apart two players with full trees may be. */
const STRONGER = [1.25, 1.3] as const;
const EVEN = 0.02;

/** Experience per hour: the median of the players of the real game, and the fast ones. */
const PACES = { average: 224, fast: 700 } as const;
const LIVES = 20;

// ---- fights ----

const FULL_TREE: Record<Side, Tree> = {
  bee: Object.fromEntries(BRANCHES_OF.bee.map((branch) => [branch, BRANCH_POINTS])),
  hornet: Object.fromEntries(BRANCHES_OF.hornet.map((branch) => [branch, BRANCH_POINTS])),
};

/** Damage that both have done to each other. */
interface Blows {
  byBee: number;
  byHornet: number;
}

function enter(game: Game, kind: number, isGrown: boolean): Player {
  const player = new Player(game).join({ kind, name: kind === Kind.bee ? 'Bee' : 'Hornet' });
  const { entity } = player;
  if (kind === Kind.bee) game.emerge(entity);
  makeExperienced(entity);
  entity.duty = null;
  const side = sideOf(kind);
  if (isGrown) lineageOf(entity.owner!.profile)[side] = FULL_TREE[side];
  applyLineage(entity);
  return player;
}

/** Both strike as often as they can for a while and circle each other. Wounds are counted and heal at once. */
function spar(game: Game, [bee, hornet]: readonly [Player, Player], rng: Rng): Blows {
  const blows: Blows = { byBee: 0, byHornet: 0 };
  const age = rng.range(5, 40);
  for (let tick = 0; tick < FIGHT_TICKS; tick++) {
    if (tick % TICKS_PER_TURN === 0) {
      for (const { entity } of [bee, hornet]) {
        Object.assign(entity, { age, energy: 95, heat: 37, venom: 0, stun: 0 });
        for (const job of JOBS) entity.xp[job] = 0;
      }
      circle(bee.entity, hornet.entity, rng);
    }
    for (const player of [bee, hornet]) {
      player.input.btn = Button.attack;
      player.sendInput(tick);
    }
    game.step();
    blows.byHornet += FULL_HEALTH - bee.entity.hp;
    blows.byBee += FULL_HEALTH - hornet.entity.hp;
    bee.entity.hp = FULL_HEALTH;
    hornet.entity.hp = FULL_HEALTH;
  }
  return blows;
}

/** The bee is somewhere around the hornet, which does not always see it coming. */
function circle(bee: Entity, hornet: Entity, rng: Rng) {
  const angle = rng.range(0, 2 * Math.PI);
  placeInAir(hornet, 0, 150, 300);
  placeInAir(bee, Math.cos(angle) * 1.1, 150, 300 + Math.sin(angle) * 1.1);
  faceTowards(hornet, bee);
  if (rng.chance(0.4)) Object.assign(hornet.body, { hx: -hornet.body.hx, hz: -hornet.body.hz });
  faceTowards(bee, hornet);
}

/**
 * The strength of a fighter: how much harm it does for the harm it takes. The fights are the same for each pair, only the
 * trees differ.
 */
function compareFighters(fights: number): boolean {
  const each = Math.ceil(fights / 4);
  const measure = (isBeeGrown: boolean, isHornetGrown: boolean) => {
    const game = createGame({ bees: 0 });
    const pair = [enter(game, Kind.bee, isBeeGrown), enter(game, Kind.hornet, isHornetGrown)] as const;
    const rng = new Rng(11);
    const total: Blows = { byBee: 0, byHornet: 0 };
    for (let fight = 0; fight < each; fight++) {
      const { byBee, byHornet } = spar(game, pair, rng);
      total.byBee += byBee;
      total.byHornet += byHornet;
    }
    return total;
  };
  const pairs = {
    'neither has a tree': measure(false, false),
    'the bee has a full tree': measure(true, false),
    'the hornet has a full tree': measure(false, true),
    'both have a full tree': measure(true, true),
  };
  const seconds = (each * FIGHT_TICKS) / TICKS_PER_SECOND;
  console.table(
    Object.entries(pairs).map(([pair, { byBee, byHornet }]) => ({
      pair,
      fights: each,
      'damage per second by the bee': +(byBee / seconds).toFixed(2),
      'by the hornet': +(byHornet / seconds).toFixed(2),
    })),
  );
  const [plain, bee, hornet, both] = Object.values(pairs).map(({ byBee, byHornet }) => byBee / byHornet);
  const strengths = [bee! / plain!, plain! / hornet!];
  const balance = both! / plain!;
  console.log(`A full tree makes a bee ${percent(strengths[0]!)} and a hornet ${percent(strengths[1]!)} stronger.`);
  console.log(`Between two full trees the difference is ${percent(balance)}.`);
  return (
    strengths.every((strength) => strength >= STRONGER[0] && strength <= STRONGER[1]) && Math.abs(balance - 1) < EVEN
  );
}

const percent = (factor: number) => `${Math.round((factor - 1) * 100)} %`;

// ---- lives ----

/** Lives through the days of a bee at a steady pace, with the jobs of its age. Returns the minutes of its abilities. */
function live(game: Game, bee: Entity, perHour: number): number[] {
  const MINUTES_PER_STEP = 1;
  const abilities: number[] = [];
  const minutes = (LIFE_DAYS * BEE_DAY_S) / 60;
  for (let minute = MINUTES_PER_STEP; minute <= minutes; minute += MINUTES_PER_STEP) {
    bee.age = (minute * 60) / BEE_DAY_S;
    game.gain(bee, jobForAge(bee.age), (perHour / 60) * MINUTES_PER_STEP);
    while (abilities.length < earnedAbilities(bee.experience, levelOf(bee.owner!.profile))) abilities.push(minute);
  }
  return abilities;
}

/** Returns whether every life has brought something. */
function followLineage(name: string, perHour: number): boolean {
  const game = createGame({ bees: 0 });
  const player = new Player(game).join();
  const { profile } = player.entity.owner!;
  const rows = [];
  let before = { level: 0, mastery: 0 };
  let isGrowing = true;
  for (let life = 1; life <= LIVES; life++) {
    const bee = game.spawn(Kind.bee);
    bee.owner = player.entity.owner;
    inherit(bee, profile);
    const inherited = JOBS.reduce((sum, job) => sum + bee.xp[job], 0);
    const abilities = live(game, bee, perHour);
    bequeath(profile, bee, null);
    bee.owner = null;
    game.remove(bee);
    const level = levelOf(profile);
    const mastery = JOBS.reduce((sum, job) => sum + bee.level(job), 0);
    if (level <= before.level || mastery < before.mastery) isGrowing = false;
    before = { level, mastery };
    const points = Math.round(JOBS.reduce((sum, job) => sum + (profile.meta.tally!.all.xp[job] ?? 0), 0) * 10);
    rows.push({
      life,
      hours: +((life * LIFE_DAYS * BEE_DAY_S) / 3600).toFixed(1),
      points,
      title: titleFor(points),
      level,
      'points in the tree': allPoints(level, 'bee'),
      'inherited experience': Math.round(inherited),
      'mastery of all jobs': mastery,
      'places for abilities': abilityPlaces(level),
      'abilities at minute': abilities.join(' '),
    });
  }
  console.log(`\n${name} player: ${perHour * 10} points per hour`);
  console.table(rows.filter(({ life }) => life <= 5 || life % 5 === 0));
  return isGrowing;
}

const areFightsFair = compareFighters(Number(process.argv[2] ?? DEFAULT_FIGHTS));
const isGrowing = Object.entries(PACES).map(([name, perHour]) => followLineage(name, perHour));
if (!areFightsFair) console.error('A full tree is not worth what it should be.');
if (isGrowing.includes(false)) console.error('A life has brought nothing.');
if (!areFightsFair || isGrowing.includes(false)) process.exit(1);

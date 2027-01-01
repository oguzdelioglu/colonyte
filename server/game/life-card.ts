import { JOBS } from '../../shared/constants.ts';
import { POINTS_PER_XP } from '../../shared/ranking.ts';
import type { Results } from '../../shared/records.ts';
import type { Entity } from '../entity.ts';
import { keyOf } from './friends.ts';

const countOf = ({ stat }: Entity, name: string) => +(stat[name] ?? 0).toFixed(0);
const ageOf = ({ age }: Entity) => +age.toFixed(1);

/** What this life has reached, for the comparison with the records of the player. */
export function resultsOf(entity: Entity): Results {
  return {
    age: ageOf(entity),
    duty: countOf(entity, 'duty'),
    flowers: countOf(entity, 'flowers'),
    feed: countOf(entity, 'feed'),
    prey: countOf(entity, 'prey'),
    hunt: countOf(entity, 'hunt'),
  };
}

/** The card that sums up a life. */
export function makeLifeCard(entity: Entity, killer: Entity | null, generation: number) {
  const statistic = (name: string) => countOf(entity, name);
  const mainJob = JOBS.reduce((best, job) => (entity.xp[job] > entity.xp[best] ? job : best));
  return {
    name: entity.name,
    kind: entity.kind,
    cause: entity.cause || 'age',
    by: killer?.name ?? '',
    // whose name it is, in case that player wants to be forgotten
    ...(killer?.owner && { key: keyOf(killer) }),
    age: ageOf(entity),
    full: entity.age >= entity.lifeDays,
    pts: Math.round(entity.experience * POINTS_PER_XP),
    gen: generation,
    job: mainJob,
    lv: JOBS.map((job) => entity.level(job)),
    flowers: statistic('flowers'),
    nectar: statistic('nectar'),
    pollen: statistic('pollen'),
    fed: statistic('feed'),
    clean: statistic('clean'),
    built: statistic('build'),
    honey: statistic('honey'),
    dances: statistic('dance'),
    rescues: statistic('rescue'),
    balls: statistic('ball'),
    prey: statistic('prey'),
    km: +((entity.stat.dist ?? 0) / 1000).toFixed(2),
    trait: entity.trait,
    perks: entity.perks,
    hunts: statistic('hunt'),
    life: (entity.owner?.profile.meta.lives ?? 0) + 1,
    date: Math.round(Date.now() / 1000),
    style: entity.style,
  };
}

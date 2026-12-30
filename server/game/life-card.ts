import { JOBS, LIFE_DAYS } from '../../shared/constants.ts';
import type { Entity } from '../entity.ts';

/** The card that sums up a life. */
export function makeLifeCard(entity: Entity, killer: Entity | null, generation: number) {
  const statistic = (name: string) => +(entity.stat[name] ?? 0).toFixed(0);
  const mainJob = JOBS.reduce((best, job) => (entity.xp[job] > entity.xp[best] ? job : best));
  return {
    name: entity.name,
    kind: entity.kind,
    cause: entity.cause || 'age',
    by: killer?.name ?? '',
    age: +entity.age.toFixed(1),
    full: entity.age >= LIFE_DAYS,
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
  };
}

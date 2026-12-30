import { JOBS, LIFE_DAYS } from '../../shared/constants.ts';
import type { Ent } from '../ent.ts';

/** The card that sums up a life. */
export function makeLifeCard(ent: Ent, killer: Ent | null, generation: number) {
  const statistic = (name: string) => +(ent.stat[name] ?? 0).toFixed(0);
  const mainJob = JOBS.reduce((best, job) => (ent.xp[job] > ent.xp[best] ? job : best));
  return {
    name: ent.name,
    kind: ent.kind,
    cause: ent.cause || 'age',
    by: killer?.name ?? '',
    age: +ent.age.toFixed(1),
    full: ent.age >= LIFE_DAYS,
    gen: generation,
    job: mainJob,
    lv: JOBS.map((job) => ent.level(job)),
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
    km: +((ent.stat.dist ?? 0) / 1000).toFixed(2),
    trait: ent.trait,
    perks: ent.perks,
    hunts: statistic('hunt'),
    life: (ent.owner?.profile.meta.lives ?? 0) + 1,
    date: Math.round(Date.now() / 1000),
  };
}

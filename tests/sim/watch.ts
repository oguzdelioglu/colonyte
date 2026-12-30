// Botlu dünyayı hızlandırılmış izler: rol ve durum dağılımı, iş sayaçları, ölümler.
// node tests/sim/watch.ts [saniye] [mevsim] [gün 0..1] [tohum]
import { Game } from '../../server/game.ts';
import { AUTUMN_S, DAY_S, SPRING_S, SUMMER_S, WINTER_S } from '../../shared/constants.ts';
import { HIVE } from '../../shared/world.ts';
export function epochFor(season: number, day: number) {
  const len = [SPRING_S, SUMMER_S, AUTUMN_S, WINTER_S];
  const start = [WINTER_S, WINTER_S + SPRING_S, WINTER_S + SPRING_S + SUMMER_S, 0];
  const s = Math.floor(season);
  let t = 7200 + 14400 * 1000 + start[s]! + (season - s) * len[s]!;
  t += ((((day - ((t / DAY_S) % 1)) % 1) + 1) % 1) * DAY_S;
  return t;
}
if (import.meta.main) {
  const [, , sec = '300', season = '1.2', day = '0.35', seed = '1'] = process.argv;
  const g = new Game({ seed: Number(seed), epoch: epochFor(Number(season), Number(day)) });
  const t0 = performance.now();
  const deaths: Record<string, number> = {};
  const stuck: Record<string, number> = {};
  const die = g.die.bind(g);
  g.die = (o, by) => {
    if (o.alive) {
      const k = `${o.kind}:${o.bot?.role ?? 'oyuncu'}:${o.cause}`;
      deaths[k] = (deaths[k] ?? 0) + 1;
    }
    die(o, by);
  };
  const tot: Record<string, number> = {};
  const cnt = g.count.bind(g);
  g.count = (e, k, v) => {
    tot[k] = (tot[k] ?? 0) + v;
    cnt(e, k, v);
  };
  const N = Number(sec) * 30;
  const every = Math.floor(N / 6);
  for (let i = 1; i <= N; i++) {
    g.step();
    if (i % every === 0) {
      const st: Record<string, number> = {};
      for (const e of g.ents)
        if (e.bot) {
          const b = e.body;
          const w = e.inside > 0.5 ? 'iç' : 'dış';
          const k = `${e.bot.role}/${e.bot.state}/${w}/k${b.mode}`;
          st[k] = (st[k] ?? 0) + 1;
        }
      console.log(
        `— ${(i / 30).toFixed(0)} sn, mevsim ${g.sky.cal.season.toFixed(2)} gün ${g.sky.cal.day.toFixed(2)} hava ${g.sky.name} ${g.sky.temp.toFixed(0)}°C, kovan ${g.colony.temp.toFixed(1)}`,
      );
      console.log(
        '  ',
        Object.entries(st)
          .sort()
          .map(([k, v]) => `${k}:${v}`)
          .join('  '),
      );
    }
  }
  console.log('sayaçlar', Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, +v.toFixed(1)])));
  console.log('ölümler', deaths, stuck);
  console.log('tik ort', ((performance.now() - t0) / N).toFixed(3), 'ms');
  const far = g.ents.filter((e) => e.isBee && Math.hypot(e.body.x - HIVE.x, e.body.z - HIVE.z) > 900).length;
  console.log('uzakta', far, 'yuva', g.nest, 'koloni', g.colony.summary());
}

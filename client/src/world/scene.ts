// Dünyanın görünen hâli: zaman, mevsim ve havaya göre ışık; bütün dış mekân çizicileri burada birleşir.

import { type Calendar, calendar } from '../../../shared/seasons.ts';
import type { World } from '../../../shared/world.ts';
import { gl, type UniVal } from '../engine/gl.ts';
import type { Mat4, V3 } from '../engine/math.ts';
import { clamp, damp, lerp, smooth } from '../engine/math.ts';
import type { Camera } from '../engine/pipeline.ts';
import { EnvMap } from '../engine/pmrem.ts';
import type { Quality } from '../engine/quality.ts';
import { Comb } from './comb.ts';
import { Shared } from './common.ts';
import { Critters } from './critters.ts';
import { Flowers } from './flowers.ts';
import { Foliage } from './foliage.ts';
import { Grass } from './grass.ts';
import { HIVE_SKY } from './hive-light.ts';
import { Motes } from './motes.ts';
import { Props } from './props.ts';
import { type Atmosphere, atmosphere, envSky, Sky } from './sky.ts';
import { Terrain } from './terrain.ts';
import { Water } from './water.ts';

export interface Weather {
  cloud: number;
  rain: number;
  fog: number;
  windX: number;
  windZ: number;
  snow: number;
}
export class Scene {
  shared: Shared;
  terrain = new Terrain();
  grass: Grass;
  flowers: Flowers;
  props: Props;
  foliage: Foliage;
  water: Water;
  motes: Motes;
  comb: Comb;
  critters: Critters;
  combBytes: Uint8Array | null = null; /** kamera göreli arı gölgeleri */
  blobs: number[] = [];
  private dt = 0;
  flowerBytes: Uint8Array | null = null;
  sky = new Sky();
  env = new EnvMap(envSky);
  hive = new EnvMap(HIVE_SKY);
  at: Atmosphere;
  cal: Calendar;
  q: Quality;
  world: World;
  /** Yumuşatılmış hava. */ wx: Weather = { cloud: 0.2, rain: 0, fog: 0, windX: 0, windZ: 0, snow: 0 };
  wind: [number, number, number, number] = [0.4, 0.4, 0, 0];
  private bakeT = 0;
  private hiveStep = false;
  time = 0;
  inside = 0; /** test ve fotoğraf kipi için sabit saat/mevsim */
  force: { day?: number; season?: number } = {};
  u: Record<string, UniVal> = {};
  constructor(world: World, q: Quality, epoch: number) {
    this.world = world;
    this.q = q;
    this.shared = new Shared(world);
    this.grass = new Grass(q);
    this.flowers = new Flowers(world, q);
    this.props = new Props(world, q);
    this.foliage = new Foliage(world, q);
    this.water = new Water(world);
    this.motes = new Motes(q);
    this.comb = new Comb(world, q.heroLod > 1);
    this.critters = new Critters(world, q);
    this.cal = calendar(epoch);
    this.at = atmosphere(this.cal.day, 0.2, 0, this.cal.season, 0);
    this.env.bake({ uSky: this.at.sky });
    this.hive.bake({ uHiveSky: [0.8, 0.85, 0.8, 0.6] });
  }
  tick(dt: number, epoch: number, w: Weather, inside: number) {
    this.time += dt;
    this.dt = dt;
    this.inside = inside;
    const c = (this.cal = { ...calendar(epoch), ...this.force });
    this.world.setSeason(c.season);
    const k = damp(0.35, dt);
    const x = this.wx;
    for (const f of ['cloud', 'rain', 'fog', 'windX', 'windZ', 'snow'] as const) x[f] += (w[f] - x[f]) * k;
    this.at = atmosphere(c.day, x.cloud, x.rain, c.season, this.time);
    this.at.fogDensity *= 1 + x.fog * 2.4;
    const sp = Math.hypot(x.windX, x.windZ);
    this.wind = [x.windX / 9, clamp(sp / 9, 0.05, 1.4), x.windZ / 9, 0];
    const s = c.season;
    const fresh =
      s < 1
        ? lerp(0.75, 1, smooth(0, 0.35, s))
        : s < 2
          ? lerp(1, 0.35, smooth(1.1, 1.95, s))
          : s < 3
            ? lerp(0.4, 0.55, s - 2)
            : 0.5;
    const autumn = smooth(2.05, 2.55, s) * smooth(4.02, 3.7, s);
    this.shared.u.uSea = [fresh, autumn, x.snow, clamp(x.rain * 1.2)];
    this.foliage.fall = s < 1 ? smooth(0.32, 0.02, s) : smooth(2.35, 2.95, s) * 0.97;
    this.water.ice = smooth(3.12, 3.3, s) * smooth(3.98, 3.86, s);
    const day = 1 - this.at.night;
    const dry = 1 - clamp(x.rain * 3);
    const m = this.motes.amt;
    m.pollen = dry * (s < 3 ? 0.75 : 0.12) * (0.25 + 0.75 * day);
    m.seeds = dry * smooth(0.45, 0.7, s) * smooth(1.5, 1.2, s) * day;
    m.rain = x.snow > 0.3 ? 0 : clamp(x.rain * 1.3);
    m.snow = s > 2.95 ? clamp(x.rain * 1.4) : 0;
    m.leaves = smooth(2.1, 2.45, s) * smooth(3.02, 2.85, s) * (0.3 + sp / 14);
    m.flies = dry * smooth(0.9, 1.1, s) * smooth(1.95, 1.7, s) * smooth(0.75, 0.95, this.at.night);
    this.motes.tick(dt, this.wind);
    // yansıma atlası arka planda, kare başına bir adımda tazelenir
    this.bakeT -= dt;
    if (this.bakeT < 0) {
      if (!this.hiveStep) {
        if (this.env.advance({ uSky: this.at.sky })) {
          this.hiveStep = true;
        }
      } else if (this.hive.advance({ uHiveSky: this.hiveLight() })) {
        this.hiveStep = false;
        this.bakeT = 1.2;
      }
    }
    this.u = { ...this.shared.u, uEnv: this.env.tex, uEnvHive: this.hive.tex };
  }
  private hiveLight() {
    const a = this.at;
    const d = 1 - a.night;
    return [lerp(0.03, 0.95, d) * (0.6 + a.sunCol[0] * 0.08), lerp(0.05, 0.92, d), lerp(0.09, 0.82, d), 0.6];
  }
  /** Kare başında görünen parçaları seçer. focus: oyuncunun arısı (dünya). */
  private focus = [0, 0, 0, 1];
  /** Kovanın içinde, ağız kadrajda değil: yalnız kovan çizilir. */ shut = false;
  prepare(cam: Camera, focus: V3, big: number, push: number, wide: number, h: number, dt: number) {
    this.focus = [focus.x - cam.pos.x, focus.y - cam.pos.y, focus.z - cam.pos.z, big];
    this.flowers.sync(this.flowerBytes, this.cal.season, dt);
    this.shut = this.props.select(
      cam,
      this.world.inHive(focus.x, focus.y, focus.z),
    ); /* yuvadayken kütüğün kendisi ve dışarısı görünür kalır */
    if (this.shut) return;
    this.flowers.select(cam, h);
    this.foliage.select(cam, this.at.light);
    this.grass.select(
      cam,
      this.world.height(cam.pos.x, cam.pos.z),
      this.focus.slice(0, 3) as [number, number, number],
      push,
      wide,
    );
  }
  shadow(m: Mat4, i: number, c: V3, R: number) {
    if (this.shut) return;
    this.grass.shadow(m, i, this.u);
    this.flowers.shadow(m, i, this.u);
    this.props.shadow(m, i, c, R);
    this.foliage.shadow(m, i, this.u);
    this.critters.shadow(m, i, c, R);
  }
  opaque(cam: Camera) {
    if (this.combBytes) this.comb.draw(cam, this.u, this.combBytes, this.blobs, this.dt);
    this.props.draw(this.u, this.blobs);
    if (this.shut) {
      this.critters.opaque(this.u, true);
      return;
    }
    this.flowers.draw(this.u, this.focus);
    this.grass.draw(this.u);
    this.terrain.draw(cam, this.u);
    this.foliage.draw(this.u, this.focus);
    this.critters.opaque(this.u);
  }
  background(cam: Camera) {
    if (this.shut) return;
    this.sky.draw(this.at, cam.rays());
    this.water.draw(cam, this.u);
  }
  transparent(cam: Camera) {
    if (this.inside > 0.7) return;
    this.critters.transparent(cam, this.u, this.cal.day);
    this.motes.draw(this.u, this.foliage.atlas);
  }
}
void gl;

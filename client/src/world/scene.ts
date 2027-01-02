// The visible world: light by time, season and weather; here all parts of the landscape and the hive come together.
import { STOREYS } from '../../../shared/nest.ts';
import { type Calendar, calendar } from '../../../shared/seasons.ts';
import type { World } from '../../../shared/world.ts';
import type { UniVal } from '../engine/gl.ts';
import { clamp, damp, lerp, type Mat4, smooth, type V3 } from '../engine/math.ts';
import type { Camera } from '../engine/pipeline.ts';
import { EnvMap } from '../engine/pmrem.ts';
import type { Quality } from '../engine/quality.ts';
import { Comb } from './comb.ts';
import { Shared } from './common.ts';
import { Critters } from './critters.ts';
import { Flowers } from './flowers.ts';
import { Foliage } from './foliage.ts';
import type { Glade } from './grass/shader.ts';
import { Grass } from './grass.ts';
import { HIVE_SKY } from './hive-light.ts';
import { Motes } from './motes.ts';
import { Props } from './props.ts';
import { type Atmosphere, atmosphere, envSky, Sky } from './sky.ts';
import { SwarmCloud } from './swarm-cloud.ts';
import { Terrain } from './terrain.ts';
import { Water } from './water.ts';

/** Cloud, rain, fog and snow: 0..1; wind: speed along x and z. */
export interface Weather {
  cloud: number;
  rain: number;
  fog: number;
  windX: number;
  windZ: number;
  snow: number;
}

const WEATHER_KEYS = ['cloud', 'rain', 'fog', 'windX', 'windZ', 'snow'] as const;

/** Wind speed that counts as 1 in the shaders. */
const WIND_UNIT = 9;

/** How quickly the cells of the hornets follow a change of the nest, per second. */
const NEST_CHANGE = 0.5;

/** Seconds between two updates of the reflections. */
const REFLECTION_INTERVAL = 1.2;

/** Freshness of the green. season: 0 spring, 1 summer, 2 autumn, 3 winter, with fractions. */
function freshness(season: number): number {
  if (season < 1) return lerp(0.75, 1, smooth(0, 0.35, season));
  if (season < 2) return lerp(1, 0.35, smooth(1.1, 1.95, season));
  return season < 3 ? lerp(0.4, 0.55, season - 2) : 0.5;
}

/** Share of fallen leaves: they grow in spring and fall in autumn. */
function fallenLeaves(season: number): number {
  return season < 1 ? smooth(0.32, 0.02, season) : smooth(2.35, 2.95, season) * 0.97;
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
  swarm: SwarmCloud;
  /** state of every cell, from the server */
  combBytes: Uint8Array | null = null;
  /** contact shadows of the bees: x, y, z relative to the camera, and radius */
  blobs: number[] = [];
  /** duration of the current frame */
  private dt = 0;
  /** nectar and pollen of every flower, from the server */
  flowerBytes: Uint8Array | null = null;
  sky = new Sky();
  /** reflections of the landscape */
  env = new EnvMap(envSky);
  /** reflections inside the hive */
  hive = new EnvMap(HIVE_SKY);
  atmosphere: Atmosphere;
  calendar: Calendar;
  quality: Quality;
  world: World;
  /** smoothed weather */
  weather: Weather = { cloud: 0.2, rain: 0, fog: 0, windX: 0, windZ: 0, snow: 0 };
  /** x, strength, z, unused; as in the shaders */
  wind: [number, number, number, number] = [0.4, 0.4, 0, 0];
  private untilReflection = 0;
  /** the two reflection maps take turns; true: it is the turn of the hive */
  private hiveReflectionNext = false;
  time = 0;
  /** how far the camera is inside the hive, 0..1 */
  inside = 0;
  /** fixed time of day and season, for tests and photos */
  force: { day?: number; season?: number } = {};
  /** uniforms for all programs of the world */
  uniforms: Record<string, UniVal> = {};
  /** bee relative to the camera, body scale */
  private focus = [0, 0, 0, 1];
  /** How much snow lies in the entrance of the hive, 0..1, from the server. */
  drift = 0;
  /** The nest of the hornets, from the server: its storeys (0: there is none), and 0..1 of the next one. */
  nest: { storey: number; growth: number } | null = null;
  private showsNest = false;
  /** Places with short grass, see game/glades.ts. */
  glades: readonly Glade[] = [];
  /** The camera is inside the hive and the entrance is not in the picture: only the hive is drawn. */
  isWorldHidden = false;

  constructor(world: World, q: Quality, epoch: number) {
    this.world = world;
    this.quality = q;
    this.shared = new Shared(world);
    this.grass = new Grass(q);
    this.flowers = new Flowers(world, q);
    this.props = new Props(world, q);
    this.foliage = new Foliage(world, q);
    this.water = new Water(world);
    this.motes = new Motes(q);
    this.comb = new Comb(world, q.heroLod > 1);
    this.critters = new Critters(world, q);
    this.swarm = new SwarmCloud(q);
    this.calendar = calendar(epoch);
    this.atmosphere = atmosphere(this.calendar.day, 0.2, 0, this.calendar.season, 0);
    this.env.bake({ uSky: this.atmosphere.sky });
    this.hive.bake({ uHiveSky: [0.8, 0.85, 0.8, 0.6] });
  }

  /** epoch: time of the server; weather: the current one, which this scene approaches slowly. */
  tick(dt: number, epoch: number, weather: Weather, inside: number) {
    this.time += dt;
    this.dt = dt;
    this.inside = inside;
    this.calendar = { ...calendar(epoch), ...this.force };
    this.world.setSeason(this.calendar.season);
    this.updateWeather(weather, dt);
    this.updateSeason();
    this.props.drift += (this.drift - this.props.drift) * damp(1.5, dt);
    this.updateNest(dt);
    this.updateMotes();
    this.motes.tick(dt, this.wind);
    this.updateReflections(dt);
    this.uniforms = { ...this.shared.uniforms, uEnv: this.env.tex, uEnvHive: this.hive.tex };
  }

  /** The cells of the hornets follow the size of the nest. Those of a nest that has ended stay, and are empty. */
  private updateNest(dt: number) {
    if (!this.nest) return;
    const { storey, growth } = this.nest;
    const { brood } = this.props;
    const step = this.showsNest ? damp(NEST_CHANGE, dt) : 1;
    const reach = Math.min(1, (storey - 1 + growth) / (STOREYS.length - 1));
    if (storey) brood[0]! += (reach - brood[0]!) * step;
    brood[1]! += ((storey ? 1 : 0) - brood[1]!) * step;
    this.showsNest = true;
  }

  private updateWeather(target: Weather, dt: number) {
    const step = damp(0.35, dt);
    const current = this.weather;
    for (const key of WEATHER_KEYS) current[key] += (target[key] - current[key]) * step;
    this.atmosphere = atmosphere(this.calendar.day, current.cloud, current.rain, this.calendar.season, this.time);
    this.atmosphere.fogDensity *= 1 + current.fog * 2.4;
    const speed = Math.hypot(current.windX, current.windZ);
    this.wind = [current.windX / WIND_UNIT, clamp(speed / WIND_UNIT, 0.05, 1.4), current.windZ / WIND_UNIT, 0];
  }

  /** Colours of the plants, falling leaves and ice. */
  private updateSeason() {
    const season = this.calendar.season;
    const autumn = smooth(2.05, 2.55, season) * smooth(4.02, 3.7, season);
    this.shared.uniforms.uSea = [freshness(season), autumn, this.weather.snow, clamp(this.weather.rain * 1.2)];
    this.foliage.fall = fallenLeaves(season);
    this.water.ice = smooth(3.12, 3.3, season) * smooth(3.98, 3.86, season);
  }

  /** What floats in the air now. */
  private updateMotes() {
    const season = this.calendar.season;
    const weather = this.weather;
    const windSpeed = Math.hypot(weather.windX, weather.windZ);
    const daylight = 1 - this.atmosphere.night;
    const dry = 1 - clamp(weather.rain * 3);
    const amounts = this.motes.amounts;
    amounts.pollen = dry * (season < 3 ? 0.75 : 0.12) * (0.25 + 0.75 * daylight);
    amounts.seeds = dry * smooth(0.45, 0.7, season) * smooth(1.5, 1.2, season) * daylight;
    amounts.rain = weather.snow > 0.3 ? 0 : clamp(weather.rain * 1.3);
    amounts.snow = season > 2.95 ? clamp(weather.rain * 1.4) : 0;
    amounts.leaves = smooth(2.1, 2.45, season) * smooth(3.02, 2.85, season) * (0.3 + windSpeed / 14);
    amounts.flies =
      dry * smooth(0.9, 1.1, season) * smooth(1.95, 1.7, season) * smooth(0.75, 0.95, this.atmosphere.night);
  }

  /** Renews the reflection maps in the background, one small step per frame. */
  private updateReflections(dt: number) {
    this.untilReflection -= dt;
    if (this.untilReflection >= 0) return;
    if (!this.hiveReflectionNext) {
      if (this.env.advance({ uSky: this.atmosphere.sky })) this.hiveReflectionNext = true;
    } else if (this.hive.advance({ uHiveSky: this.hiveLight() })) {
      this.hiveReflectionNext = false;
      this.untilReflection = REFLECTION_INTERVAL;
    }
  }

  /** Daylight at the entrance of the hive (rgb) and warmth of the wax. */
  private hiveLight() {
    const daylight = 1 - this.atmosphere.night;
    return [
      lerp(0.03, 0.95, daylight) * (0.6 + this.atmosphere.sunColor[0] * 0.08),
      lerp(0.05, 0.92, daylight),
      lerp(0.09, 0.82, daylight),
      0.6,
    ];
  }

  /**
   * Selects what is visible in this frame.
   * focus: the bee of the player in the world; bodyScale: its size; push: radius in which it pushes blades of grass
   * aside; clearWidth: half width of the line of sight that stays clear; pictureHeight: in pixels.
   */
  prepare(
    cam: Camera,
    focus: V3,
    bodyScale: number,
    push: number,
    clearWidth: number,
    pictureHeight: number,
    dt: number,
  ) {
    this.focus = [focus.x - cam.pos.x, focus.y - cam.pos.y, focus.z - cam.pos.z, bodyScale];
    this.flowers.sync(this.flowerBytes, this.calendar.season, dt);
    // from inside the hornet log, the log itself and the landscape stay visible
    this.isWorldHidden = this.props.select(cam, this.world.inHive(focus.x, focus.y, focus.z));
    if (this.isWorldHidden) return;
    this.flowers.select(cam, pictureHeight);
    this.foliage.select(cam, this.atmosphere.light);
    const ground = this.world.height(cam.pos.x, cam.pos.z);
    const bee = this.focus.slice(0, 3) as [number, number, number];
    this.grass.select(cam, ground, bee, push, clearWidth, this.glades);
  }

  /** Draws a shadow cascade, which covers a sphere. */
  shadow(lightMatrix: Mat4, cascade: number, center: V3, radius: number) {
    if (this.isWorldHidden) return;
    this.grass.shadow(lightMatrix, cascade, this.uniforms);
    this.flowers.shadow(lightMatrix, cascade, this.uniforms);
    this.props.shadow(lightMatrix, cascade, center, radius);
    this.foliage.shadow(lightMatrix, cascade, this.uniforms);
    this.critters.shadow(lightMatrix, cascade, center, radius);
  }

  opaque(cam: Camera) {
    if (this.combBytes) this.comb.draw(cam, this.uniforms, this.combBytes, this.blobs, this.dt);
    this.props.draw(this.uniforms, this.blobs, this.focus);
    if (this.isWorldHidden) {
      this.critters.opaque(this.uniforms, true);
      return;
    }
    this.flowers.draw(this.uniforms, this.focus, this.atmosphere.night);
    this.grass.draw(this.uniforms);
    this.terrain.draw(cam, this.uniforms);
    this.foliage.draw(this.uniforms, this.focus);
    this.critters.opaque(this.uniforms);
  }

  background(cam: Camera) {
    if (this.isWorldHidden) return;
    this.sky.draw(this.atmosphere, cam.rays());
    this.water.draw(cam, this.uniforms);
  }

  transparent(cam: Camera) {
    if (this.inside > 0.7) return;
    this.critters.transparent(cam, this.uniforms, this.calendar.day);
    this.swarm.draw(cam, this.uniforms);
    this.motes.draw(this.uniforms, this.foliage.atlas);
  }
}

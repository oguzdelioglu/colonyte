// Light of the sky by time of day, weather and season.
import { sunDir } from '../../../../shared/seasons.ts';
import { clamp, lerp, smooth, V3 } from '../../engine/math.ts';

type RGB = [number, number, number];

/** From this share of night on, the moon gives the light. It is bright enough to fly by. */
const MOONLIGHT_FROM = 0.72;
const MOONLIGHT: RGB = [0.56, 0.77, 1.18];

/** Lowest height of the direction of the sunlight, so that shadows do not get endlessly long. */
const LOWEST_LIGHT = 0.07;

/** Strength of the light from the surroundings, by day and at night: under a tree the night must not be black. */
const AMBIENT_STRENGTH = { day: 0.6, night: 0.95 } as const;

/** Period of the clock in the shaders in seconds. */
const CLOCK_PERIOD = 3600;

const LEAF_GREEN: RGB = [0.1, 0.145, 0.04];

export interface Atmosphere {
  /** direction to the sun, also when it is below the horizon */
  sun: V3;
  /** direction to the light that casts shadows: sun or moon */
  light: V3;
  /** colour of the light that casts shadows */
  sunColor: RGB;
  rimColor: RGB;
  /** ambient light */
  ambient: RGB;
  fog: RGB;
  fogDensity: number;
  /** the uniform uSky, 8 × 4 numbers */
  sky: Float32Array;
  /** 0 day … 1 night */
  night: number;
  /** strength of the light from the surroundings */
  reflectionStrength: number;
  exposure: number;
}

const mix3 = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const scale3 = (a: RGB, s: number): RGB => [a[0] * s, a[1] * s, a[2] * s];

/** Direction to the sun. day: 0 midnight, 0.5 noon. */
export function sunDirection(day: number): V3 {
  const [x, y, z] = sunDir(day);
  return new V3(x, y, z);
}

/** Colour of the leaves in the distance. season: 0 spring, 1 summer, 2 autumn, 3 winter. */
function leafColor(season: number): RGB {
  const autumn = smooth(1.4, 2.2, season) * smooth(3.4, 2.7, season);
  const winter = smooth(2.75, 3.05, season);
  if (winter > 0) return mix3(LEAF_GREEN, [0.3, 0.31, 0.32], winter);
  return mix3(LEAF_GREEN, [0.22, 0.13, 0.035], autumn);
}

/** Direction of the light that casts shadows. */
function lightDirection(sun: V3, moon: V3, night: number): V3 {
  if (night > MOONLIGHT_FROM) return moon;
  return sun.y < LOWEST_LIGHT ? new V3(sun.x, LOWEST_LIGHT, sun.z).normalize() : sun;
}

/** Colour of the light that casts shadows; between sunset and moonlight it fades out. */
function lightColor(sunlight: RGB, night: number, overcast: number): RGB {
  if (night > MOONLIGHT_FROM) return scale3(MOONLIGHT, smooth(MOONLIGHT_FROM, 1, night) * lerp(1, 0.3, overcast));
  if (night > 0.45) return scale3(sunlight, smooth(MOONLIGHT_FROM, 0.45, night));
  return sunlight;
}

/** cloud and wet (rain): 0..1; season: 0 spring, 1 summer, 2 autumn, 3 winter, with fractions. */
export function atmosphere(day: number, cloud: number, wet: number, season: number, time: number): Atmosphere {
  const sun = sunDirection(day);
  const sunHeight = sun.y;
  const daylight = smooth(-0.08, 0.16, sunHeight);
  // golden light around sunrise and sunset
  const golden = smooth(-0.1, 0.06, sunHeight) * smooth(0.52, 0.1, sunHeight);
  const night = 1 - smooth(-0.2, 0.06, sunHeight);
  const overcast = clamp(cloud * 1.15 - 0.35);

  const clearSunlight = mix3([5.4, 4.6, 3.4], [6.0, 3.1, 1.3], golden);
  const sunlight = scale3(clearSunlight, daylight * lerp(1.1, 0.12, overcast));

  const dim = lerp(1, 0.6, overcast) * lerp(1, 0.8, wet);
  const dayZenith = mix3(mix3([0.2, 0.4, 0.78], [0.24, 0.34, 0.6], golden), [0.38, 0.43, 0.48], overcast);
  const dayHorizon = mix3(mix3([0.7, 0.8, 0.86], [1.12, 0.76, 0.42], golden), [0.6, 0.63, 0.64], overcast);
  const zenith = mix3(scale3(dayZenith, dim), [0.017, 0.029, 0.066], night);
  const horizon = mix3(scale3(dayHorizon, dim), [0.046, 0.068, 0.112], night);

  const leaf = leafColor(season);
  const leafLight = lerp(0.1, 1, 1 - night) * dim;
  const farTrees = mix3(scale3(leaf, leafLight * 1.5), horizon, 0.22);
  const nearTrees = scale3(leaf, leafLight * 1.05);
  const ground = scale3(leaf, leafLight * 0.95);

  const moon = new V3(-sun.x * 0.8, Math.max(0.42, -sun.y * 0.9), -sun.z).normalize();
  const sunColor = lightColor(sunlight, night, overcast);
  const reflectionStrength = lerp(AMBIENT_STRENGTH.day, AMBIENT_STRENGTH.night, night);
  const ambient: RGB = [
    (zenith[0] * 0.55 + horizon[0] * 0.38 + ground[0] * 0.3) * reflectionStrength,
    (zenith[1] * 0.55 + horizon[1] * 0.38 + ground[1] * 0.3) * reflectionStrength,
    (zenith[2] * 0.55 + horizon[2] * 0.34 + ground[2] * 0.2) * reflectionStrength,
  ];
  const greenHorizon: RGB = [horizon[0] * 0.7, horizon[1] * 0.84, horizon[2] * 0.8];
  const fog = scale3(mix3(mix3(horizon, greenHorizon, 0.7), farTrees, 0.3), 0.86);
  const morningFog = smooth(0.24, 0.29, day) * smooth(0.36, 0.3, day);

  const sky = new Float32Array(32);
  sky.set([...zenith, clamp(cloud)], 0);
  sky.set([...horizon, wet], 4);
  sky.set([...ground, 0], 8);
  sky.set([sun.x, sun.y, sun.z, night], 12);
  sky.set([...scale3(sunColor, night > MOONLIGHT_FROM ? 0 : 0.62), 0], 16);
  sky.set([...farTrees, time % CLOCK_PERIOD], 20);
  sky.set([...nearTrees, 0], 24);
  sky.set([moon.x, moon.y, moon.z, 0], 28);

  const dayRim = scale3(mix3([3.1, 2.5, 1.65], [3.6, 2.1, 1.0], golden), daylight * lerp(1, 0.35, overcast));
  return {
    sun,
    light: lightDirection(sun, moon, night),
    sunColor,
    rimColor: mix3(dayRim, [0.16, 0.23, 0.4], night),
    ambient,
    fog,
    fogDensity: lerp(0.00032, 0.0024, clamp(wet * 0.8 + morningFog * 0.7)),
    sky,
    night,
    reflectionStrength,
    exposure: lerp(0.86, 1.9, smooth(0.4, 1, night)),
  };
}

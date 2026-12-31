// The sky in GLSL. The same base colour feeds the reflection atlas and the visible background.
import { FOG, NOISE } from '../../engine/light.ts';

export const SKY_GLSL = `
// 0 zenith + clouds, 1 horizon + haze, 2 ground, 3 sun direction + night, 4 sun colour, 5 far trees + time, 6 near
// trees, 7 moon direction
uniform vec4 uSky[8];

vec3 skyBase(vec3 d) {
  vec3 S = uSky[3].xyz;
  float up = max(d.y, 0.),
    h = pow(1. - up, 3.6);
  vec3 c = mix(uSky[0].rgb, uSky[1].rgb, h);
  float g = max(dot(d, S), 0.);
  // glow around the sun, weaker under clouds
  c += uSky[4].rgb * (.10 * pow(g, 5.) + .22 * pow(g, 40.)) * (1. - .5 * uSky[0].w);
  return c;
}`;

/** The surroundings as seen by reflections: soft sky, tree line, large lights and some variation. */
export const ENVIRONMENT_SKY = `
${SKY_GLSL}

vec3 sky(vec3 d) {
  vec3 S = uSky[3].xyz,
    c = skyBase(vec3(d.x, abs(d.y) * .9 + .02, d.z));
  float day = 1. - uSky[3].w;
  // ground, trees and sky blend into each other around the horizon
  vec3 low = uSky[2].rgb,
    mid = mix(uSky[6].rgb * 2.2, uSky[1].rgb, .45);
  c = mix(low, mid, smoothstep(-.5, .16, d.y)) * step(d.y, .16)
    + step(.16, d.y) * mix(mid, c, smoothstep(.16, .5, d.y));
  // the sun
  float k = max(dot(d, S), 0.);
  c += uSky[4].rgb * (smoothstep(.90, .975, k) * 4.6 + pow(k, 6.) * .34) * smoothstep(-.12, .05, S.y + .02);
  // bright patch of sky opposite the sun
  vec3 O = normalize(vec3(-S.x, max(S.y, .45), -S.z));
  c += uSky[0].rgb * smoothstep(.88, .965, dot(d, O)) * 4.5 * day;
  // the moon
  c += vec3(.10, .13, .20) * smoothstep(.93, .99, dot(d, uSky[7].xyz)) * 5. * uSky[3].w;
  // slow variation, so that reflections are not uniform
  c *= .82 + .36 * smoothstep(-.3, .6, sin(d.x * 9.) * sin(d.z * 8. + 1.) * sin(d.y * 7.));
  return c;
}`;

export const BACKGROUND_FRAGMENT = `
in vec2 u;
out vec4 o;
uniform mat3 uRay;
uniform float uTree;
${NOISE}
${SKY_GLSL}
${FOG}

// Outline of a tree line at an angle. s: seed, f: frequency.
float ridge(float a, float s, float f) {
  return fbm2(vec2(a * f + s * 7.3, s * 3.1));
}

void main() {
  vec3 d = normalize(uRay * vec3(u * 2. - 1., 1.));
  vec3 c = skyBase(d);
  float day = 1. - uSky[3].w,
    t = uSky[5].w;
  vec3 S = uSky[3].xyz;
  // clouds and stars
  if (d.y > .02) {
    vec2 q = d.xz / (d.y + .16) * 1.15 + t * vec2(.0042, .0021);
    float n = fbm2(q * 1.6),
      m = fbm2(q * 4.7 + 3.);
    float cov = uSky[0].w,
      a = smoothstep(.86 - cov * .62, 1.02 - cov * .40, n + .26 * m);
    float lit = smoothstep(.2, .9, fbm2(q * 1.6 + S.xz * .25) - n + .5);
    vec3 cl = mix(uSky[1].rgb * .72, uSky[1].rgb * .65 + uSky[4].rgb * .22 + vec3(.05), lit);
    c = mix(c, cl, a * smoothstep(.02, .22, d.y) * .92);
    float st = step(.9975, hash3(floor(d * 190.))) * uSky[3].w * (1. - a);
    c += st * vec3(.7, .8, 1.) * (.3 + .7 * hash3(floor(d * 190.) + 9.)) * .55
      * (.6 + .4 * sin(t * 3. + hash3(floor(d * 190.) + 4.) * 40.));
  }
  // disc and glow of the sun
  float g = dot(d, S);
  c += uSky[4].rgb * (smoothstep(.99955, .9998, g) * 26. + pow(max(g, 0.), 900.) * 2.4)
    * smoothstep(-.06, .02, S.y);
  // the moon
  float mo = dot(d, uSky[7].xyz);
  c += vec3(.75, .85, 1.) * (smoothstep(.99945, .99965, mo) * 1.6 + pow(max(mo, 0.), 300.) * .16)
    * uSky[3].w;
  // three rows of trees, from far to near
  float az = atan(d.z, d.x);
  if (uTree > 0.) {
    for (int i = 0; i < 3; i++) {
      float f = float(i),
        base = mix(.115, .045, f * .5) * uTree,
        h = base * (.55 + 1.1 * ridge(az, f + 2., 5. + f * 3.))
          + .012 * uTree * vnoise(vec2(az * (42. + f * 30.), f * 9. + 1.));
      float e = smoothstep(h + .018, h - .018, d.y);
      vec3 tc = mix(uSky[5].rgb, uSky[6].rgb, f * .5);
      tc *= .75 + .6 * vnoise(vec2(az * (26. + f * 20.), d.y * 60. + f * 7.));
      tc += uSky[4].rgb * .05
        * pow(max(dot(normalize(vec3(d.x, 0., d.z)), normalize(vec3(S.x, 1e-3, S.z))), 0.), 4.);
      tc = mix(tc, fogColor(d), 1. - exp(-uFogP.x * mix(2300., 1000., f * .5)));
      c = mix(c, tc, e);
    }
  }
  // haze at the horizon
  c = mix(c, fogColor(d), (1. - smoothstep(-.02, .10, d.y)) * .35 * uFogP.w);
  // the wall of the storm front stands up to a good height
  float band = smoothstep(.62, .05, d.y + .10 * vnoise(vec2(az * 5., uCam.w * .06)) - .05);
  c = mix(c, frontColor() * (.8 + .5 * vnoise(vec2(az * 9. + uCam.w * .05, d.y * 14.))), band * .92 * uEnvK.w);
  o = vec4(c, 1.);
}`;

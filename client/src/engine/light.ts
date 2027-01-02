// Pieces of GLSL for the lighting, shared by all shaders of the game: shadow, fog, reflection, noise and environment.
import { HIVE } from '../../../shared/world/landmarks.ts';
import { ATLAS } from './pmrem.ts';

/** Cascaded shadow of the sun. The cascades lie side by side in one atlas. */
export const SHADOW = `
uniform sampler2DShadow uShadowMap;

// Share of sunlight (0..1) at p from cascade i: the mean of five filtered samples.
float shCas(int i, vec3 p) {
  vec3 s = (uShadow[i] * vec4(p, 1.)).xyz;
  if (s.z >= 1.) return 1.;
  float n = uSplit.w;
  vec2 tx = vec2(uMisc.w / n, uMisc.w);
  // keeps the samples inside the part of the atlas that belongs to this cascade
  vec2 lo = vec2(float(i) / n, 0.) + tx * 1.5;
  vec2 hi = vec2(float(i + 1) / n, 1.) - tx * 1.5;
  float t = 0.;
  t += texture(uShadowMap, vec3(clamp(s.xy, lo, hi), s.z));
  t += texture(uShadowMap, vec3(clamp(s.xy + tx * vec2(1.2, .5), lo, hi), s.z));
  t += texture(uShadowMap, vec3(clamp(s.xy + tx * vec2(-.5, 1.2), lo, hi), s.z));
  t += texture(uShadowMap, vec3(clamp(s.xy + tx * vec2(-1.2, -.5), lo, hi), s.z));
  t += texture(uShadowMap, vec3(clamp(s.xy + tx * vec2(.5, -1.2), lo, hi), s.z));
  return t * .2;
}

// Is p inside cascade i, away from its border?
bool shIn(int i, vec3 p) {
  vec3 s = (uShadow[i] * vec4(p, 1.)).xyz;
  vec2 q = vec2(s.x * uSplit.w - float(i), s.y);
  return q.x > .02 && q.x < .98 && q.y > .02 && q.y < .98 && s.z < 1.;
}

// Share of sunlight at a position relative to the camera. The world normal n shifts the position,
// so that a surface does not shade itself.
float sunShadow(vec3 rel, vec3 n) {
  int c = int(uSplit.w);
  for (int i = 0; i < 3; i++) {
    if (i >= c) break;
    vec3 p = rel + n * uSplit[i] * 1.6;
    if (shIn(i, p)) {
      float s = shCas(i, p);
      // the nearest cascade contains no trees: their shadow comes from the farthest one
      if (i == 0 && c > 2) s = min(s, shCas(2, rel + n * uSplit[2] * 1.6));
      return s;
    }
  }
  return 1.;
}`;

/** Fog, and the highlight of the task area. */
export const FOG = `
// Colour of the haze in direction d, brighter towards the sun.
vec3 fogColor(vec3 d) {
  float s = pow(max(dot(d, uSunDir.xyz), 0.), 8.);
  return uFogCol.rgb + uSunCol.rgb * s * .09;
}

// Area of the current task: meadow, flowers, stones and trees pulse together, and rings run from the centre to
// the edge. The colour is blended, not added, so that it reads equally well on sunlit grass and in the shade.
vec3 goalTint(vec3 c, vec3 rel) {
  vec3 d = rel + uCam.xyz - uGoal.xyz;
  float r = length(d.xz);
  float R = uGoal.w;
  if (r > R * 1.3 + 2.) return c;
  // fades out above and below the area
  float hi = smoothstep(R * 1.2 + 16., R * .6 + 5., abs(d.y));
  float t = uCam.w;
  // pulse
  float b = .5 + .5 * sin(t * 4.2);
  float w = R * .055 + .35;
  // two rings, half a period apart
  float ring = 0.;
  for (int i = 0; i < 2; i++) {
    float k = fract(t * .42 + float(i) * .5);
    ring += exp(-pow((r - k * R * 1.08) / w, 2.)) * (1. - k * .75) * smoothstep(0., .12, k);
  }
  // filled area and its edge
  float fill = smoothstep(R * 1.02, R * .8, r) * (.07 + .30 * b * b);
  float edge = exp(-pow((r - R) / (w * .75), 2.)) * (.42 + .5 * b);
  float a = clamp(uGoalC.w * hi * (fill + ring * .55 + edge), 0., .88);
  // luminance
  float y = dot(c, vec3(.25, .6, .15));
  return mix(c, uGoalC.rgb * (.78 / max(uEnvK.z, .12) + y * .9), a);
}

// The storm front: everything behind it is swallowed by dark clouds. What is close stays visible, so that a bee that was
// caught still finds its way.
const vec2 FRONT_CENTRE = vec2(${HIVE.x.toFixed(1)}, ${HIVE.z.toFixed(1)});
vec3 frontColor() { return uFogCol.rgb * vec3(.30, .33, .40); }
vec3 stormFront(vec3 c, vec3 rel, float l) {
  float r = length(rel.xz + uCam.xz - FRONT_CENTRE);
  float wall = smoothstep(uFogCol.w - 40., uFogCol.w + 420., r) * smoothstep(20., 380., l);
  return mix(c, frontColor(), wall * .93 * uEnvK.w);
}

// Near a lamp everything shows the colours that the night has taken from it. What is bright already gets hardly brighter.
vec3 lampLit(vec3 c, vec3 rel) {
  float r = length(rel + uCam.xyz - uLamp.xyz) / uLamp.w;
  float near = max(1. - r * r, 0.);
  vec3 light = c * uLampC.rgb * uLampC.w * near * near;
  float most = .7 / max(uEnvK.z, .12);
  return c + light * most / (most + max(light.r, max(light.g, light.b)));
}

// Haze and storm. rel: position relative to the camera.
vec3 inFog(vec3 c, vec3 rel) {
  float l = length(rel);
  vec3 d = rel / max(l, 1e-4);
  // the fog gets thinner with height
  float h = max(uCam.y + rel.y * .5 - uFogP.z, 0.);
  float a = 1. - exp(-pow(l * uFogP.x, 1.35) * mix(.35, 1., exp(-h * uFogP.y)));
  c = mix(c, fogColor(d), clamp(a, 0., uFogP.w));
  return uEnvK.w > 0. ? stormFront(c, rel, l) : c;
}

// For bees: the highlight of the task does not colour them.
vec3 fogOnly(vec3 c, vec3 rel) {
  return inFog(uLampC.w > 0. ? lampLit(c, rel) : c, rel);
}

vec3 applyFog(vec3 c, vec3 rel) {
  if (uLampC.w > 0.) c = lampLit(c, rel);
  if (uGoalC.w > 0.) c = goalTint(c, rel);
  return inFog(c, rel);
}`;

/** Reflection model. */
export const PBR = `
#define PI 3.141592653589793
#define sat(a) clamp(a,0.,1.)
// Schlick reflectance of a dielectric; vh: cosine between view and half vector.
vec3 fresnel(float vh) {
  float f = exp2((-5.55473 * vh - 6.98316) * vh);
  return vec3(.04 * (1. - f) + f);
}

// GGX highlight. L: light, V: view, N: normal, r: roughness.
vec3 ggx(vec3 L, vec3 V, vec3 N, float r) {
  float a = r * r;
  float a2 = a * a;
  vec3 h = normalize(L + V);
  float nl = sat(dot(N, L));
  float nv = sat(dot(N, V));
  float nh = sat(dot(N, h));
  float vh = sat(dot(V, h));
  float vis = .5 / max(nl * sqrt(a2 + (1. - a2) * nv * nv) + nv * sqrt(a2 + (1. - a2) * nl * nl), 1e-6);
  float q = nh * nh * (a2 - 1.) + 1.;
  return fresnel(vh) * (vis * a2 / (PI * q * q));
}

// Scale and offset of the reflectance for light from all around (approximated table).
vec2 dfg(vec3 N, vec3 V, float r) {
  float nv = sat(dot(N, V));
  vec4 k = r * vec4(-1., -.0275, -.572, .022) + vec4(1., .0425, 1.04, -.04);
  float a = min(k.x * k.x, exp2(-9.28 * nv)) * k.x + k.y;
  return vec2(-1.04, 1.04) * a + k.zw;
}`;

export const NOISE = `
// Integer hash.
uint uh(uvec2 q) {
  q *= uvec2(1597334673U, 3812015801U);
  return (q.x ^ q.y) * 1597334673U;
}

// Random value 0..1 of the cell that contains p.
float hash2(vec2 p) {
  return float(uh(uvec2(ivec2(floor(p))))) * (1. / 4294967295.);
}

vec2 hash22(vec2 p) {
  uint n = uh(uvec2(ivec2(floor(p))));
  return vec2(float(n), float(n * 48271U)) * (1. / 4294967295.);
}

// Smooth value noise, 0..1.
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(hash2(i), hash2(i + vec2(1, 0)), f.x),
    mix(hash2(i + vec2(0, 1)), hash2(i + vec2(1, 1)), f.x),
    f.y);
}

// Four octaves of noise.
float fbm2(vec2 p) {
  float a = .5;
  float s = 0.;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = p * 2.03 + 17.1;
    a *= .5;
  }
  return s;
}

float hash3(vec3 p) {
  uvec3 q = uvec3(ivec3(floor(p))) * uvec3(1597334673U, 3812015801U, 2798796415U);
  uint n = (q.x ^ q.y ^ q.z) * 1597334673U;
  return float(n) * (1. / 4294967295.);
}

float vnoise3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(
      mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x),
      mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x),
      f.y),
    mix(
      mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x),
      mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x),
      f.y),
    f.z);
}

float fbm3(vec3 p) {
  return .5 * vnoise3(p)
    + .25 * vnoise3(p * 2.03 + 3.1)
    + .125 * vnoise3(p * 4.1 + 7.7)
    + .0625 * vnoise3(p * 8.3 + 1.3);
}`;

/** Light of the surroundings in the game: one atlas for the sky, one for the amber inside of the hive. */
export const ENV = `
${ATLAS}
uniform sampler2D uEnv, uEnvHive;

// Light from direction d at roughness r; inside > .5 reads the hive.
vec3 envAt(vec3 d, float r, float inside) {
  return inside > .5 ? envRead(uEnvHive, d, r) * uEnvK.y : envRead(uEnv, d, r) * uEnvK.x;
}`;

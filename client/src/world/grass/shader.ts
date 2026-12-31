// Shaders of grass and clover. The vertex shader places the plants; the CPU only selects the visible tiles.
import { FOG, PBR, SHADOW } from '../../engine/light.ts';
import { WIND, WORLD } from '../common/glsl.ts';

/** Side of a grass tile in world units (cm). */
export const TILE_SIZE = 16;

/** Length of the clear lane from a small animal towards the camera (cm). */
const GLADE_LANE = '45.';

/** A place where the grass is short, so that a small animal can be seen. x, y, z: the animal; strength: 0..1. */
export interface Glade {
  x: number;
  y: number;
  z: number;
  radius: number;
  strength: number;
}
export const MAX_GLADES = 6;

const SCATTER = `
layout(location = 0) in vec3 aB;
layout(location = 1) in vec2 aT;
uniform int uK;
uniform vec4 uG; // most blades per tile, distance of full density, range, altitude squared
uniform vec4 uBee; // bee relative to the camera, radius in which it pushes blades aside
uniform vec4 uFocus; // line from the camera to the bee that stays clear, half width
uniform vec4 uGlade[${MAX_GLADES}]; // animals relative to the camera, radius of the short grass around them
uniform float uGladeOn[${MAX_GLADES}]; // strength, 0 behind the last one
${WORLD}
${WIND}

// Integer hash.
uint uh1(uint x) {
  x ^= x >> 16;
  x *= 0x7feb352dU;
  x ^= x >> 15;
  x *= 0x846ca68bU;
  x ^= x >> 16;
  return x;
}
// Random numbers of the current plant.
uint gH;

float rnd() {
  gH = uh1(gH + 0x9e3779b9U);
  return float(gH >> 8) * (1. / 16777216.);
}

// World position of a blade; d: distance, s: how much it shrinks with the distance.
vec2 scatter(float fi, out float d, out float s) {
  uvec2 q = uvec2(ivec2(aT) + 16384);
  uint th = uh1(q.x * 73856093U ^ q.y * 19349663U);
  vec2 o = vec2(float(th & 65535U), float(th >> 16)) / 65536.;
  vec2 w = aT + fract(o + (fi + .5) * vec2(.7548776662, .5698402910)) * ${TILE_SIZE}.;
  gH = uh1(th ^ uint(fi) * 2654435761U);
  d = sqrt(dot(w - uCam.xz, w - uCam.xz) + uG.w);
  // the number of blades falls steadily with the distance
  float k = uG.x * min(1., uG.y / d);
  s = smoothstep(k, k * .76, fi) * smoothstep(uG.z, uG.z * .55, d);
  return w;
}

// Line of sight: a blade between the camera and the bee shortens until it is below the line or its tip is outside.
// b: root, lean: sideways offset per unit of height.
float clearTop(vec3 b, float H, vec2 lean) {
  float R = uFocus.w,
    l2 = max(dot(uFocus.xz, uFocus.xz), 1e-3),
    d = R / sqrt(l2),
    f = 1.;
  if (dot(b.xz, b.xz) > l2 * 2. + 500.) return H;
  for (int i = 0; i < 3; i++) {
    float s = .4 + .3 * float(i);
    vec2 q = b.xz + lean * (H * s * s);
    float t = clamp(dot(q, uFocus.xz) / l2, 0., 1.),
      k = smoothstep(.5 * R, 1.9 * R, length(q - uFocus.xz * t) * mix(1.5, 1., t)),
      room = uFocus.y * (uFocus.y < 0. ? min(t + d, 1.) : max(t - d, 0.)) - .75 * R - b.y;
    f = min(
      f,
      mix(1., max(clamp(room / H, .1, 1.), s - .3), (1. - k) * smoothstep(0., .5 * R, H * s - room))
    );
  }
  return H * f;
}

// Height of a plant near small animals: a flat bowl whose lowest point is just below the animal. The bowl is open
// towards the camera: there the plants stay below the line of sight.
float gladeTop(vec3 b, float H) {
  for (int i = 0; i < ${MAX_GLADES}; i++) {
    float on = uGladeOn[i];
    if (on <= 0.) break;
    vec4 g = uGlade[i];
    float away = max(length(g.xz), 1e-3),
      begin = 1. - min(1., ${GLADE_LANE} / away),
      t = clamp(dot(b.xz, g.xz) / (away * away), begin, 1.),
      near = (1. - t) / max(1. - begin, 1e-3),
      r = g.w * mix(1., .3, near),
      l = length(b.xz - g.xz * t);
    if (l >= r) continue;
    float top = max(g.y * t - b.y - .9, .3) + .22 * max(l - 2., 0.);
    H = mix(H, min(H, top), on * smoothstep(r, r * .6, l));
  }
  return H;
}
`;

export const BLADE_VERTEX = `${SCATTER}
out vec3 vP, vN, vC;
out float vT;
#ifdef DEPTH
uniform mat4 uLight;
#endif

void main() {
  float d, s;
  int id = gl_InstanceID % uK;
  vec2 w = scatter(float(id), d, s);
  gl_Position = vec4(2., 2., 2., 1.);
  if (s <= .01) return;
  vec4 B = biomeAt(w);
  float dens = smoothstep(.02, .14, B.r);
  float r0 = rnd(), r1 = rnd(), r2 = rnd(), r3 = rnd();
  if (r0 > dens) return;
  // g: ground; stalk: grass with a seed head, bud: small meadow flower
  vec4 cl = textureLod(uNoise, w * .0171, 0.),
    c2 = textureLod(uNoise, w * .071, 0.);
  vec3 g = groundAt(w);
  float stalk = step(.972, r1) * step(.3, B.r),
    bud = step(.935, r1) * (1. - step(.972, r1)) * step(.16, B.r) * step(uSea.y + uSea.z, .4)
      * step(.45, cl.b + cl.r * .6);
  // height, direction and lean
  float H = (5.5 + 8.5 * r2) * (.35 + .9 * B.r) * (.55 + .9 * cl.g) * mix(1., 1.9, stalk)
    * mix(1., 1.25, bud) * (1. - .45 * uSea.z) * mix(1., .8, uSea.y);
  H *= s;
  vec3 base = vec3(w.x - uCam.x, g.x - uCam.y, w.y - uCam.z);
  float an = (c2.r * 2. + r3 * .9) * 6.2831853 + cl.r * 4.;
  vec2 dir = vec2(cos(an), sin(an));
  float lean = (.18 + .55 * r1 * r1 + .25 * uSea.y + .35 * uSea.z) * mix(1., .35, stalk);
  // wind, and the bee pushes blades aside
  vec2 sw = swayAt(w) * (.30 + .25 * r2);
  vec3 bp = base - uBee.xyz;
  float pu = uBee.w > 0.
    ? smoothstep(uBee.w, 0., length(vec2(length(bp.xz), max(-bp.y - H, 0.) * .8)))
    : 0.;
  vec2 rel = dir * lean + sw + normalize(bp.xz + 1e-3) * pu * 1.1;
  H = gladeTop(base, clearTop(base, H, rel));
  // curve of the blade
  vec2 tip = rel * H;
  float drop = 1. - min(dot(tip, tip) / (H * H + 1e-3) * .42, .6);
  float t = aB.y;
  vec3 p1 = vec3(0., H * .62, 0.) + vec3(tip.x, 0., tip.y) * .16,
    p2 = vec3(tip.x, H * drop, tip.y);
  vec3 p = 2. * t * (1. - t) * p1 + t * t * p2,
    T = normalize(2. * (1. - t) * p1 + 2. * t * (p2 - p1) + vec3(0., 1e-3, 0.));
  // width: remaining blades get wider in the distance
  float wd = (.13 + .16 * r3) * mix(1., .30, stalk) * mix(.35, 1., smoothstep(1.5, 9., d))
    * pow(uG.x / max(uG.x * min(1., uG.y / d), 1.), .62);
  float prof = bud > .5
    ? (t > .84 ? mix(1.1, 2.6, r2) * sqrt(max(sin((t - .84) / .16 * 3.1416), 0.)) + .05 : .32)
    : stalk > .5
      ? (t > .72 ? 2.3 * sin((t - .72) / .28 * 3.1416) + .12 : .5)
      : min(1., (1. - t) * 1.9) * (.72 + .5 * t);
  // turn the flat side partly towards the camera
  vec3 V = normalize(base + p),
    W0 = normalize(cross(T, vec3(dir.x, .0, dir.y) + 1e-3)),
    W1 = normalize(cross(T, V)),
    W = normalize(mix(W0, W1 * sign(dot(W0, W1) + 1e-4), .45));
  vec3 q = base + p + W * aB.x * wd * prof;
  q.y -= .25;
  vP = q;
  vec3 N = normalize(cross(W, T));
  vN = normalize(N + W * aB.x * .75);
  vN = normalize(mix(vN, vec3(0., 1., 0.), .55 * smoothstep(25., 170., d)));
  vT = t;
  // colour
  vec3 m = meadow(w);
  vec3 col = m * (.72 + .62 * r2);
  col = mix(
    col,
    vec3(.205, .165, .062) * (.7 + .6 * r1),
    step(.86 - .35 * uSea.y - .12 * (1. - uSea.x), r3) * .85
  );
  col = mix(col, vec3(.24, .185, .085), stalk * .75 * smoothstep(.45, .8, t));
  col = mix(col, col * vec3(.75, .95, .8), B.b * .6);
  if (bud > .5 && t > .82)
    col = mix(
        mix(vec3(.62, .60, .56), vec3(.70, .46, .02), step(.45, c2.g)),
        vec3(.30, .20, .62),
        step(.62, cl.g + r3 * .2 - .1)
      ) * .9;
  col *= mix(.26 + .25 * smoothstep(30., 160., d), 1.18, smoothstep(0., .75, t));
  col = mix(col, vec3(.72, .78, .86), uSea.z * smoothstep(.25, .8, t + cl.b * .3 - .1));
  vC = col * (1. - .25 * uSea.w);
#ifdef DEPTH
  gl_Position = uLight * vec4(q, 1.);
#else
  gl_Position = uVP * vec4(q, 1.);
#endif
}`;

export const BLADE_FRAGMENT = `
in vec3 vP, vN, vC;
in float vT;
out vec4 o;
${SHADOW}
${FOG}
${PBR}

void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = -normalize(vP),
    L = uSunDir.xyz;
  float sh = sunShadow(vP, vec3(0., 1., 0.)),
    nl = dot(N, L);
  vec3 tr = vC * vec3(1.35, 1.2, .42);
  vec3 c = uSunCol.rgb * sh / PI
    * (vC * max(nl, 0.) * 1.05 + tr * max(-nl, 0.) * .85 + tr * pow(max(dot(-V, L), 0.), 5.) * .9);
  c += uAmb.rgb * vC * (.62 + .55 * N.y) * mix(.55, 1.15, vT) * 1.25;
  // shine
  vec3 h = normalize(L + V);
  c += uSunCol.rgb * sh * pow(max(dot(N, h), 0.), 38.) * .045 * (1. + 2. * uMisc.y);
  // bee vision
  if (uMisc.x > 0.) {
    float l = dot(c, vec3(.3, .6, .1));
    c = mix(c, vec3(l * .52, l * .62, l * .42), uMisc.x * .8);
  }
  o = vec4(applyFog(c, vP), 1.);
}`;

export const CLOVER_VERTEX = `${SCATTER}
out vec3 vP, vN, vC;
out vec2 vU;
out float vT;

void main() {
  float d, s;
  int id = gl_InstanceID % uK;
  vec2 w = scatter(float(id) + uG.x * 3., d, s);
  d = max(d, 1.);
  {
    float k = uG.x * min(1., uG.y / d);
    s = smoothstep(k, k * .7, float(id)) * smoothstep(uG.z, uG.z * .7, d);
  }
  gl_Position = vec4(2., 2., 2., 1.);
  if (s <= .01) return;
  vec4 B = biomeAt(w),
    cl = textureLod(uNoise, w * .0093 + .4, 0.);
  // clover grows in patches with short grass
  float want = smoothstep(.50, .72, cl.r + .45 * smoothstep(.55, .3, B.r)) * step(B.g, .45) * step(B.a, .3)
    * smoothstep(.04, .14, B.r);
  float r0 = rnd(), r1 = rnd(), r2 = rnd(), r3 = rnd();
  if (r0 > want) return;
  vec3 g = groundAt(w);
  float H = (1.6 + 3.6 * r1) * (.6 + .7 * B.r) * (1. - .75 * uSea.z);
  vec3 base = vec3(w.x - uCam.x, g.x - uCam.y, w.y - uCam.z);
  float full = H;
  H = gladeTop(base, clearTop(base, H, vec2(0.)));
  // short clover has small leaves, which do not cover an animal
  float sz = (.62 + .5 * r2) * s * H / full,
    an = r3 * 6.2831853 + aB.z * 2.0943951;
  vec2 dir = vec2(cos(an), sin(an)),
    sw = swayAt(w) * .35;
  vec3 bp = base - uBee.xyz;
  if (uBee.w > 0.)
    sw += normalize(bp.xz + 1e-3) * smoothstep(uBee.w, 0., length(vec2(length(bp.xz), max(-bp.y - H, 0.))))
      * .8;
  vec3 top = vec3((r1 - .5) * 2.2 + sw.x, H, (r2 - .5) * 2.2 + sw.y),
    p,
    N;
  // part 3 is the stalk, 0..2 are the leaflets
  if (aB.z > 2.5) {
    float t = aB.y;
    p = mix(vec3(0.), top, t);
    p.xz -= top.xz * (t - t * t) * .7;
    vec3 W = normalize(cross(vec3(0., 1., 0.), base));
    p += W * aB.x * .055;
    N = -normalize(base);
    vU = vec2(9.);
    vT = t;
  } else {
    float x = aB.x * .62 * sz * 1.5,
      l = aB.y * sz * 1.5;
    float up = .34 * l - .16 * l * l + abs(aB.x) * .13 * sz;
    vec2 sd = vec2(-dir.y, dir.x);
    p = top + vec3(dir.x * l + sd.x * x, up, dir.y * l + sd.y * x);
    N = normalize(vec3(-dir.x * .3 - sd.x * aB.x * .25, 1., -dir.y * .3 - sd.y * aB.x * .25));
    vU = vec2(aB.x, aB.y);
    vT = 1.;
  }
  vP = base + p;
  vN = N;
  vC = mix(vec3(.040, .105, .016), vec3(.082, .155, .026), r2)
    * mix(vec3(1.), vec3(1.5, .8, .6), uSea.y * r1) * (1. - .3 * uSea.w) * (.75 + .5 * r1);
  vC = mix(vC, vec3(.7, .76, .84), uSea.z * .7);
  gl_Position = uVP * vec4(vP, 1.);
}`;

export const CLOVER_FRAGMENT = `
in vec3 vP, vN, vC;
in vec2 vU;
in float vT;
out vec4 o;
${SHADOW}
${FOG}
${PBR}

void main() {
  vec3 al = vC;
  // heart shape, pale chevron and veins of a leaflet; the stalk has vU.x = 9
  if (vU.x < 8.) {
    float y = vU.y,
      x = abs(vU.x),
      w = sqrt(clamp(y * 1.25, 0., 1.)) * sqrt(clamp((1.04 - y) * 2.6, 0., 1.)) * .96
        - .10 * smoothstep(.12, 0., x) * smoothstep(.86, 1., y);
    if (x > w) discard;
    float ch = smoothstep(.09, .0, abs(y - .52 - .24 * (1. - x * 1.6) * .5 + x * .22));
    al = mix(al, al * 1.9 + vec3(.05, .07, .04), ch * .6);
    al *= .86 + .25 * smoothstep(.05, .0, x) + .12 * sin((y * 3. + x * 2.) * 22.) * .4;
  }
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = -normalize(vP),
    L = uSunDir.xyz;
  float sh = sunShadow(vP, vec3(0., 1., 0.)),
    nl = dot(N, L);
  vec3 c = uSunCol.rgb * sh / PI * (al * max(nl, 0.) + al * vec3(1.3, 1.2, .4) * max(-nl, 0.) * .8)
    + uAmb.rgb * al * (.7 + .5 * N.y) * mix(.4, 1.1, vT);
  vec3 h = normalize(L + V);
  c += uSunCol.rgb * sh * pow(max(dot(N, h), 0.), 24.) * .035;
  // bee vision
  if (uMisc.x > 0.) {
    float l = dot(c, vec3(.3, .6, .1));
    c = mix(c, vec3(l * .5, l * .6, l * .42), uMisc.x * .8);
  }
  o = vec4(applyFog(c, vP), 1.);
}`;

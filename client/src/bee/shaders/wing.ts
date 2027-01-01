// Wings: a beating wing is drawn as several faint copies. The colours of the membrane come from a thin film.
import { FOG, SHADOW } from '../../engine/light.ts';
import { ATLAS } from '../../engine/pmrem.ts';
import { colorsOf } from '../looks.ts';
import { SKIN } from './skin.ts';
import { glslColor, glslList } from './worn-flower.ts';

export const WING_V = `
${SKIN}
layout(location = 2) in vec2 aUv;
// row, wing (0..3), copy, number of copies
layout(location = 7) in ivec4 iW;
uniform vec3 uWingPos[4];
// shift of the copies between frames
uniform float uJit;
// length, width, width when folded
uniform vec3 uWingK;
out vec2 vU;
out vec3 vN, vP;
out float vA;
flat out int vHind;
// shimmer that a player wears, 0 for none
flat out int vShimmer;
flat out float vWear;
#ifndef GOLDEN
flat out float vIn;
#endif
// state of this wing: side (-1, 1), hind wing, folded, amplitude, tilt of the stroke, phase of the beat
float Side, Hind, Fold, Amp, Tilt, Phase;

// Position on the wing for u.x along it and u.y across it.
vec3 wpos(vec2 u) {
  float span = u.x;
  float chord = u.y;
  // the tip and the trailing edge follow later
  float ph = Phase - span * span * .42 - chord * span * .35;
  float L = mix(2.0, 1.42, Hind);
  float chordWidth = mix(.74, .58, Hind);
#ifndef GOLDEN
  L *= uWingK.x;
  chordWidth *= mix(uWingK.y, uWingK.z, Fold);
#endif
  // flat wing, then its arch
  float x = (chord - mix(.33, .32, Hind)) * chordWidth;
  float z = span * L;
  float camber = .05 * sin(3.14159 * chord) * span + .012 * sin(chord * 26.) * (1. - span) * span * 3.;
  float y = camber;
  // angles of the beat
  float pitch = .18 + .62 * cos(ph) * (.35 + .65 * span);
  float sweep = mix(.40, .66, Hind) + .20 * cos(ph);
  float flap = .52 + .70 * sin(ph);
#ifndef GOLDEN
  pitch = (.18 + Tilt * .5) + (pitch - .18) * mix(.6, 1., Amp);
  sweep += Tilt * .25;
  flap = .52 + (flap - .52) * Amp;
  // folded wings lie on the back
  pitch = mix(pitch, mix(.10, -.06, Hind) + .05 * sin(span * 3.) * (1. - Hind), Fold);
  sweep = mix(sweep, mix(1.27, 1.36, Hind), Fold);
  flap = mix(flap, mix(.17, .10, Hind) - .05 * span, Fold);
#endif
  // turned by pitch, sweep and flap
  float c = cos(pitch);
  float s = sin(pitch);
  vec3 p = vec3(x * c + y * s, -x * s + y * c, z);
  c = cos(sweep);
  s = sin(sweep);
  p = vec3(p.x * c + p.z * s, p.y, -p.x * s + p.z * c);
  c = cos(flap);
  s = sin(flap);
  p = vec3(p.x, p.y * c + p.z * s, -p.y * s + p.z * c);
  p.z *= Side;
  return p;
}

void main() {
  int row = iW.x;
  vec4 a = bt(0, row);
  vec4 b = bt(1, row);
  vec4 c = bt(2, row);
  vec4 w = bt(P_WING, row);
  vec3 hinge = uWingPos[iW.y];
  Hind = (iW.y & 1) == 0 ? 1. : 0.;
  Side = iW.y < 2 ? -1. : 1.;
  // the copies are spread over the time of one frame
  float k = (float(iW.z) + .5 + uJit) / float(iW.w) - .5;
  Phase = w.x + w.y * k - Hind * .18;
  Fold = w.z;
  Amp = w.w;
  Tilt = 0.;
  vWear = 0.;
#ifndef GOLDEN
  vec4 w2 = bt(P_WING2, row);
  Amp *= Side > 0. ? w2.x : w2.y;
  Tilt = w2.z;
  vWear = w2.w;
  vIn = bt(P_AIR, row).w;
  float see = bt(P_MISC, row).w;
#else
  float see = 1.;
#endif
  vU = aUv;
  vec3 p = wpos(aUv);
  // normal from two neighbouring points
  float e = .004;
  vec3 da = wpos(aUv + vec2(e, 0.)) - p;
  vec3 db = wpos(aUv + vec2(0., e)) - p;
  vN = normalize(xn(a, b, c, cross(da, db)));
  vP = xp(a, b, c, p + hinge);
  vA = see / float(iW.w);
  vHind = int(Hind);
  vShimmer = int(bt(P_LOOK, row).x + .5);
  gl_Position = uVP * vec4(vP, 1.);
}`;

export const WING_F = `
uniform sampler2DArray uWing;
in vec2 vU;
in vec3 vN, vP;
in float vA;
flat in int vHind;
flat in int vShimmer;
flat in float vWear;
out vec4 o;
// the two colours between which a shimmer changes
${glslList(
  'vec3',
  'SHIMMER_NEAR',
  colorsOf('shimmer').map(({ main }) => glslColor(main)),
)}
${glslList(
  'vec3',
  'SHIMMER_FAR',
  colorsOf('shimmer').map(({ second }) => glslColor(second)),
)}
#ifdef GOLDEN
vec3 env(vec3 d) {
  vec3 c = mix(vec3(.10, .13, .045), vec3(.42, .47, .30), smoothstep(-.5, .35, d.y));
  return mix(c, vec3(.9, 1.02, 1.12), smoothstep(.2, .9, d.y));
}

// strength of the highlights of sun and rim light
#define SUNK 1.
#define RIMK 1.
#else
${ATLAS}
${SHADOW}
${FOG}
flat in float vIn;
uniform sampler2D uEnv, uEnvHive;
uniform vec3 uWingTint;

vec3 env(vec3 d) {
  return vIn > .5 ? envRead(uEnvHive, d, .45) * uEnvK.y : envRead(uEnv, d, .45) * uEnvK.x;
}
#define SUNK (vIn>.5?0.:sunShadow(vP,vec3(0.))*min(uSunCol.g*.22,1.3))
#define RIMK (vIn>.5?.35:min(uRimCol.g*.3,1.))
#endif
void main() {
  // r: veins, g: noise of the membrane, b: area of the wing
  vec3 t = texture(uWing, vec3(vU, float(vHind))).rgb;
  float membrane = smoothstep(.4, .6, t.b);
  if (membrane + t.r < .02) discard;
#ifndef GOLDEN
  if (vWear > 0.) {
    // an old wing frays at the tip
    float n = .5 + .5 * sin(vU.y * 37. + sin(vU.y * 91.) * 1.7 + float(vHind) * 2.);
    if (vU.x > 1.02 - vWear * (.10 + .26 * n) - .05 * vWear * sin(vU.y * 210.)) discard;
  }
#endif
  vec3 N = normalize(vN);
  vec3 V = -normalize(vP);
  if (dot(N, V) < 0.) N = -N;
  N = normalize(N + (vec3(t.g, fract(t.g * 7.), t.g) - .5) * .10);
  float nv = max(dot(N, V), 0.02);
  float F = .04 + .96 * pow(1. - nv, 5.);
  vec3 R = reflect(-V, N);
  // colours of a thin film
  float thickness = (.55 + .9 * t.g + .35 * vU.y) * sqrt(1. - (1. - nv * nv) / 2.4);
  vec3 interference = .5 + .5 * cos(6.2831 * (thickness * vec3(1.55, 1.85, 2.25) * 1.7 + vec3(.5)));
  vec3 film = vec3(0.);
  if (vShimmer > 0) {
    film = mix(SHIMMER_NEAR[vShimmer - 1], SHIMMER_FAR[vShimmer - 1], smoothstep(.2, .8, interference.g));
    interference = film * (.5 + interference.b);
  }
  vec3 shine = env(R) * (F * 1.3 + .10) * mix(vec3(1.), interference * 1.7, .55);
  shine += vec3(1., .95, .85) * 2.4 * SUNK * pow(max(dot(R, uSunDir.xyz), 0.), 45.)
    * mix(vec3(1.), interference * 1.6, .5);
  shine += vec3(1., .82, .52) * 2.4 * RIMK * pow(max(dot(R, uRimDir.xyz), 0.), 30.)
    * mix(vec3(1.), interference * 1.6, .4);
  // light that shines through from behind
  float trans = pow(max(dot(-V, uRimDir.xyz), 0.), 2.);
  float membraneAlpha = (.17 + .11 * t.g + .25 * F) * membrane;
  vec3 membraneColor = vec3(.50, .40, .24) * (.55 + trans * 1.6);
  if (vShimmer > 0) {
    membraneColor = mix(membraneColor, film * (.55 + trans), .7);
    membraneAlpha = min(membraneAlpha * 1.5 + .07 * membrane, .75);
    // glitter: every small piece of the wing lights up at another angle
    vec2 piece = floor(vU * vec2(54., 24.));
    float turn = fract(sin(dot(piece, vec2(12.9898, 78.233))) * 43758.5453);
    shine += film * membrane * 1.6 * pow(max(sin(turn * 40. + R.x * 9. + R.y * 13. + R.z * 7.), 0.), 30.);
  }
  float veinAlpha = clamp(t.r * 1.6, 0., 1.) * .95;
  vec3 veinColor = vec3(.045, .018, .006) + vec3(.26, .10, .025) * (.08 + trans * .4);
#ifndef GOLDEN
  vec3 lit = vIn > .5 ? uAmb.rgb * 1.4 : (uAmb.rgb * 1.1 + uSunCol.rgb * .12);
  membraneColor *= uWingTint * lit;
  veinColor *= lit;
  membraneAlpha = mix(membraneAlpha, min(membraneAlpha * 2.2, .8) * membrane, uWingTint.r > 1.01 ? .5 : 0.);
#endif
  // membrane first, veins on top
  vec3 c = membraneColor * membraneAlpha + shine * membrane;
  float a = membraneAlpha;
  c = c * (1. - veinAlpha) + (veinColor + shine * .35) * veinAlpha;
  a = a * (1. - veinAlpha) + veinAlpha;
#ifndef GOLDEN
  if (vIn < .5) c = fogOnly(c, vP);
#endif
  o = vec4(c, a) * vA;
}`;

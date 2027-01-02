// Shaders of the spider webs.
import { THREAD_ANGLES } from '../../../../shared/world.ts';
import { FOG, SHADOW } from '../../engine/light.ts';
import { WIND } from '../common/glsl.ts';

/** Where the threads that hold a web are fastened to its rim, as a share of its radius. */
const HOLDS = THREAD_ANGLES.map((angle) => `vec2(${Math.cos(angle).toFixed(4)}, ${Math.sin(angle).toFixed(4)})`);

/** Threads never get thinner than one pixel on the screen; they become transparent instead. */
export const WEB_VERTEX = `
// aA: start (u, v), order in which the thread is spun, kind; aE: end (u, v); aW: centre and radius; aX: normal xz,
// number of the web, random value
layout(location = 0) in vec4 aA;
layout(location = 1) in vec4 aE;
layout(location = 2) in vec4 aW;
layout(location = 3) in vec4 aX;
uniform vec4 uPull;
uniform float uPxW, uMinW;
uniform float uGrow[10];
// The web of a task, see held-web.ts: its number, the thread that is due, how much that one and the others shine. Then how
// far each thread has swung down, and how far the web itself has fallen.
uniform vec4 uHeld;
uniform float uSwing[4];
uniform float uFall;
const vec2 HOLDS[4] = vec2[4](${HOLDS.join(', ')});
${WIND}
out vec3 vP;
out vec2 vS;
flat out vec4 vI;
// how much the thread shines, and how much of it is still to be seen
flat out vec2 vHeld;

// Where a thread no longer holds it, the web sinks in. What is fastened to the plants stays where it is.
vec2 sag(vec2 q) {
  float r = length(q) / aW.w,
    share = clamp((1.64 - r) / .64, 0., 1.);
  vec2 n = q / aW.w / max(r, 1.),
    s = vec2(0.);
  for (int i = 0; i < 4; i++) {
    vec2 d = n - HOLDS[i];
    s += min(uSwing[i], 1.3) * exp(-1.2 * dot(d, d)) * (vec2(0., -.15) - HOLDS[i] * .13);
  }
  return q + s * share * aW.w;
}

// World position of a point on the web. It sways and trembles where a prisoner pulls (uPull). k: 1 in the centre, 0
// at the rim.
vec3 at(vec2 q, out float k) {
  float r = length(q) / aW.w;
  k = max(0., 1. - r * r);
  vec3 N = vec3(aX.x, 0., aX.y),
    T = vec3(-aX.y, 0., aX.x);
  vec3 c = aW.xyz + T * q.x + vec3(0., q.y, 0.);
  vec2 s = swayAt(aW.xz);
  c += N * (dot(s, aX.xy) * .55 * k + .12 * sin(uCam.w * 2.3 + q.x * .6 + q.y * .4) * k);
  float pd = length(c - uPull.xyz);
  c += N * uPull.w * exp(-pd * pd * .12) * (.5 + .6 * sin(uCam.w * 31.)) * .45;
  c.y -= .05 * k * uPull.w * exp(-pd * pd * .05) * 3.;
  return c;
}

void main() {
  float side = float(gl_VertexID & 1) * 2. - 1.,
    e = float(gl_VertexID >> 1),
    k;
  int w = int(aX.z);
  float ord = aA.z;
  vI = vec4(aA.w, ord, aX.w, 0.);
  vS = vec2(side, e);
  // not spun yet
  if (ord > uGrow[w]) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }
  vec2 from = aA.xy,
    to = aE.xy;
  float fall = 0.,
    shine = 0.;
  if (aX.z == uHeld.x) {
    from = sag(from);
    to = sag(to);
    if (aA.w > 1.5) {
      int thread = int(aA.w - 1.5) % 4;
      float swing = uSwing[thread],
        len = distance(from, to);
      to = from + normalize(mix((to - from) / len, vec2(0., -1.), swing) + vec2(1e-4, 0.)) * len;
      shine = (thread == int(uHeld.y) ? uHeld.z : uHeld.w) * smoothstep(.2, 0., swing);
    }
    // the halves at the plants stay there
    if (aA.w < 5.5) fall = uFall;
  }
  vec3 a = at(from, k) - uCam.xyz,
    b = at(to, k) - uCam.xyz;
  // it folds up while it falls
  vec3 drop = vec3(0., -fall * fall * aW.w * 2.4, 0.),
    mid = aW.xyz - uCam.xyz;
  a = mix(a, vec3(mid.x, a.y, mid.z), fall * .6) + drop;
  b = mix(b, vec3(mid.x, b.y, mid.z), fall * .6) + drop;
  vec3 p = mix(a, b, e);
  vec4 A = uVP * vec4(a, 1.),
    B = uVP * vec4(b, 1.),
    C = mix(A, B, e);
  if (min(A.w, B.w) < .05) {
    gl_Position = vec4(2., 2., 2., 1.);
    return;
  }
  vec2 d = (B.xy / B.w - A.xy / A.w) * vec2(uPxW, 1.);
  d = normalize(d + 1e-6);
  // width in pixels
  float want = .026 * (1. + 2.2 * shine) * uProj[1][1] / C.w,
    wd = max(want, uMinW * (1. + .9 * shine));
  vI.w = clamp(want / wd, .2, 1.);
  vHeld = vec2(shine, smoothstep(1., .55, fall));
  C.xy += vec2(-d.y / uPxW, d.x) * side * wd * C.w;
  vP = p;
  gl_Position = C;
}`;

export const WEB_FRAGMENT = `
in vec3 vP;
in vec2 vS;
flat in vec4 vI;
flat in vec2 vHeld;
out vec4 o;
uniform float uDew;
${SHADOW}
${FOG}

void main() {
  float d = length(vP);
  vec3 V = -vP / d,
    L = uSunDir.xyz;
  float sh = sunShadow(vP, vec3(0.)),
    g = pow(max(dot(-V, L), 0.), 10.),
    h = fract(vI.y * 91.7 + vI.z * 7.3 + floor(vS.y * 9.) * .37),
    spark = step(.86, h) * smoothstep(.5, .0, abs(fract(vS.y * 9.) - .5));
  float a = (vI.x > .5 && vI.x < 1.5 ? .34 : .52) * vI.w * (1. - vS.x * vS.x * .6);
  vec3 c = vec3(.75, .8, .86) * (uAmb.rgb * 1.1 + uSunCol.rgb * sh * (.10 + 1.3 * g))
    + uSunCol.rgb * sh * spark * (uDew * 1.7 + .12);
  a += spark * uDew * .45 + g * sh * .3;
  // bee vision: webs shine
  if (uMisc.x > 0.) {
    c = mix(c, vec3(.75, .85, 1.5), uMisc.x * .8);
    a = mix(a, min(1., a * 1.9), uMisc.x);
  }
  c = mix(c, vec3(2.6, 1.5, .3), vHeld.x);
  a = mix(a, .95, vHeld.x * (1. - vS.x * vS.x * .5));
  a *= smoothstep(420., 240., d) * vHeld.y;
  if (a < .004) discard;
  c = applyFog(c, vP);
  o = vec4(c * a, a);
}`;

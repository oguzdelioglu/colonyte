// Shaders of the flowers. Every flower is an instance; its data is read from two small textures.
import {
  OPENING,
  PETAL_CLOSED_ANGLE,
  WITHERED_BLOOM,
  WITHERED_DROP,
  WITHERED_SIZE,
} from '../../../../shared/world/flowers.ts';
import { STEM_DEPTH } from '../../../../shared/world/sunflower.ts';
import { ENV, FOG, PBR, SHADOW } from '../../engine/light.ts';
import { CLEAR, WIND, WORLD } from '../common/glsl.ts';

/** Sideways movement of the head: height × this factor × sway of the species. */
export const HEAD_SWAY = 0.03;

/** Withered heads of the small flowers are not solid: they are as small as a bud. */
const WITHERED_BUD_SIZE = 0.22;

/** How much of their own colour the flowers give off in the middle of the night. */
const NIGHT_GLOW = 0.2;

const glsl = (value: number) => value.toFixed(3);

export const FLOWER_VERTEX = `
layout(location = 0) in vec3 aP;
layout(location = 1) in vec4 aN;
layout(location = 2) in vec4 aC;
layout(location = 3) in vec4 aQ; // fold, ultraviolet, position along the stem, part
layout(location = 7) in int iId;
uniform sampler2D uFl, uFs;
uniform vec4 uSp; // sway, straight stem, absolute size, radius where the petals are attached
uniform float uPx;
${WORLD}
${WIND}
out vec3 vP, vN, vC;
out float vTr, vUv, vH;
flat out float vPart, vNec;
#ifdef DEPTH
uniform mat4 uLight;
#endif

void main() {
  // A: root and species, Hd: head and radius, Nm: direction and seed, St: nectar, pollen, bloom
  vec4 A = texelFetch(uFl, ivec2(0, iId), 0),
    Hd = texelFetch(uFl, ivec2(1, iId), 0),
    Nm = texelFetch(uFl, ivec2(2, iId), 0),
    St = texelFetch(uFs, ivec2(0, iId), 0);
  float bl = St.b,
    sd = Nm.w,
    r = Hd.w,
    h = Hd.y - A.y;
  vec3 n = Nm.xyz;
  // the head sways, nods and sinks when the flower is withered
  vec2 sw = swayAt(A.xz) * uSp.x * h * ${HEAD_SWAY};
  vec3 dis = vec3(sw.x, 0., sw.y);
  n = normalize(n + dis / h * 1.6);
  vec3 head = Hd.xyz + dis - uCam.xyz,
    base = A.xyz - uCam.xyz;
  float gone = 1. - smoothstep(0., ${glsl(WITHERED_BLOOM)}, bl);
  head.y -= gone * h * ${glsl(WITHERED_DROP)};
  float an = sd * 6.2831853;
  vec3 X = normalize(cross(n, vec3(cos(an), .2, sin(an)))),
    Z = cross(X, n);
  int part = int(aQ.w + .5);
  vec3 q = aP, nn = aN.xyz, p, N;
  float dist = length(head);
  // stem and leaves follow a curve from the root to the head
  if (part >= 3) {
    float t = aQ.z, u = 1. - t;
    vec3 E = head - n * r * (1. - gone * uSp.y * ${glsl(1 - WITHERED_SIZE)}) * (uSp.y > .5 ? ${glsl(STEM_DEPTH)} : .02),
      p1 = base + vec3(0., h * .5, 0.),
      p2 = E - n * h * .30;
    vec3 c = uSp.y > .5
      ? mix(base, E, t)
      : u * u * u * base + 3. * u * u * t * p1 + 3. * u * t * t * p2 + t * t * t * E;
    vec3 T = uSp.y > .5
      ? normalize(E - base)
      : normalize(3. * u * u * (p1 - base) + 6. * u * t * (p2 - p1) + 3. * t * t * (E - p2));
    vec3 U = normalize(cross(T, vec3(.31, .17, .94))),
      W = cross(U, T);
    // stem: never thinner than about a pixel
    if (part == 4) {
      float k = max(1., dist * uPx * .0009 / max(length(aP), .02));
      p = c + (U * aP.x + W * aP.z) * k;
      N = U * nn.x + W * nn.z;
    } else {
      q *= h;
      float a2 = sd * 17.;
      q.xz = mat2(cos(a2), sin(a2), -sin(a2), cos(a2)) * q.xz;
      nn.xz = mat2(cos(a2), sin(a2), -sin(a2), cos(a2)) * nn.xz;
      // under snow the leaves lie flat; those of the sunflower are solid and stay
      p = c + q * (1. - .85 * uSea.z * (1. - uSp.y));
      N = nn;
    }
  } else {
    float S = uSp.z > .5 ? r / 1.4 : r;
    if (part == 0 && bl < .995 && uSp.z < .5) {
      // half-open flower: the petals close from their own base
      float th = (1. - smoothstep(${glsl(OPENING[0])}, ${glsl(OPENING[1])}, bl)) * mix(1.25, ${glsl(PETAL_CLOSED_ANGLE)}, step(.1, uSp.w)) * smoothstep(0., .35, aQ.x),
        ct = cos(th),
        st = sin(th),
        rr = length(q.xz),
        l = max(rr - uSp.w, 0.);
      vec2 e = q.xz / max(rr, 1e-4);
      float r2 = min(rr, uSp.w) + l * ct - q.y * st * .4,
        nr = dot(nn.xz, e);
      q = vec3(e.x * r2, l * st + q.y * ct, e.y * r2);
      nn.xz += e * (nr * ct - nn.y * st - nr);
      nn.y = nr * st + nn.y * ct;
    }
    float k = mix(1., uSp.y > .5 ? ${glsl(WITHERED_SIZE)} : ${glsl(WITHERED_BUD_SIZE)}, gone);
    // withered heads shrink, distant ones grow a little to stay visible
    float g2 = max(1., 1.1 * dist * uPx / max(r * 2., .01) * .5);
    S *= k * min(g2, 2.2);
    if (uSp.z > .5 && uSea.z > 0.) S *= 1. - .4 * uSea.z;
    p = head + (X * q.x + n * q.y + Z * q.z) * S;
    N = X * nn.x + n * nn.y + Z * nn.z;
  }
  // colour: variation, shade at the centre, withering, empty pollen, autumn and snow
  vC = aC.rgb * aC.rgb * (.62 + .22 * fract(sd * 7.31));
  if (part <= 1) vC *= mix(.42, 1., smoothstep(.05, .62, length(aP.xz) + max(aP.y, 0.) * .6));
  if (part <= 1) {
    vC = mix(vC, vec3(.10, .062, .024), gone * .92);
    if (part == 1) vC = mix(vC, vC * .55, (1. - St.g) * .5);
  } else vC = mix(vC, vec3(.13, .095, .035), max(uSea.y * .55, uSea.z * .8));
  vC = mix(vC, vec3(.72, .78, .86), uSea.z * smoothstep(.2, .8, N.y) * .8);
  vP = p;
  vN = N;
  vTr = aN.w;
  vUv = aQ.y;
  vPart = aQ.w;
  vNec = St.r * (1. - gone);
  vH = part >= 3 ? aQ.z : 1.;
#ifdef DEPTH
  gl_Position = uLight * vec4(p, 1.);
#else
  gl_Position = uVP * vec4(p, 1.);
#endif
}`;

export const FLOWER_FRAGMENT = `
in vec3 vP, vN, vC;
in float vTr, vUv, vH;
flat in float vPart, vNec;
out vec4 o;
uniform float uNight;
${CLEAR}
${SHADOW}
${FOG}
${PBR}
${ENV}

void main() {
  clearView(vP);
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = -normalize(vP),
    L = uSunDir.xyz;
  float nl = dot(N, L),
    // a petal is thin: the shadow is sampled on the side facing the sun, so a petal lit from behind does not darken itself
    sh = sunShadow(vP, N * (nl < 0. ? -1. : 1.) * (.5 + 1.1 * (1. - abs(nl)))),
    ao = mix(.45, 1., smoothstep(0., .5, vH));
  vec3 tr = vC * mix(vec3(1.), vec3(1.25, 1.12, .7), step(1.5, vPart));
  vec3 c = uSunCol.rgb * sh / PI
    * (
      vC * mix(max(nl, 0.), max(nl * .7 + .3, 0.), vTr * .5) + tr * max(-nl, 0.) * vTr * .95
        + tr * vTr * pow(max(dot(-V, L), 0.), 4.) * .55
    );
  c += vC * envAt(N, 1., 0.) * ao * (1. + .25 * vTr);
  // reflection: petals and leaves have some gloss, the core with its many small florets has none
  float ro = vPart < .5 ? .55 : .62;
  if (vPart > .5 && vPart < 1.5) ro = .92;
  vec2 d = dfg(N, V, ro);
  c += (
      uSunCol.rgb * sh * max(nl, 0.) * ggx(L, V, N, ro)
        + envAt(reflect(-V, N), ro, 0.) * (.04 * d.x + d.y) * .55
    ) * ao;
  // at night the heads shine in the colour of the moon, above all those with nectar
  if (vPart < 1.5) c += vC * vec3(.5, .66, 1.) * uNight * (.3 + .7 * vNec) * ${glsl(NIGHT_GLOW)};
  // bee vision: ultraviolet marks and glowing nectar
  if (uMisc.x > 0.) {
    vec3 b = vPart < 1.5
      ? mix(vec3(.10, .05, .16), vec3(.62, .72, 1.5), vUv) * (dot(c, vec3(.33)) * 1.3 + .1)
      : vec3(dot(c, vec3(.3, .6, .1))) * vec3(.5, .6, .42);
    b += vec3(.95, .75, .10) * vNec * (vPart > .5 && vPart < 1.5 ? 1.5 : .22 * (1. - vUv))
      * step(vPart, 1.5);
    c = mix(c, b, uMisc.x * .9);
  }
  o = vec4(applyFog(c, vP), 1.);
}`;

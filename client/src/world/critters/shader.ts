// Shaders of the wild animals, with two bones per vertex, and of the transparent dragonfly wings.
import { ENV, FOG, PBR, SHADOW } from '../../engine/light.ts';
import { WORLD } from '../common/glsl.ts';
import { MAX_BONES } from './matrix.ts';

export const CRITTER_VERTEX = `
layout(location = 0) in vec3 aP;
layout(location = 1) in vec3 aN;
layout(location = 2) in vec4 aC;
layout(location = 3) in uvec4 aB;
uniform vec4 uB[${MAX_BONES * 3}];
out vec3 vP, vN, vQ;
out vec4 vC;
#ifdef DEPTH
uniform mat4 uLight;
#endif

void main() {
  // blend of two bones; w is the weight of the first
  int a = int(aB.x) * 3,
    b = int(aB.y) * 3;
  float w = float(aB.z) / 255.;
  vec4 p = vec4(aP, 1.),
    r = mix(uB[b], uB[a], w),
    s = mix(uB[b + 1], uB[a + 1], w),
    t = mix(uB[b + 2], uB[a + 2], w);
  vP = vec3(dot(r, p), dot(s, p), dot(t, p));
  vN = vec3(dot(r.xyz, aN), dot(s.xyz, aN), dot(t.xyz, aN));
  vQ = aP;
  vC = aC;
#ifdef DEPTH
  gl_Position = uLight * vec4(vP, 1.);
  gl_Position.z = max(gl_Position.z, -gl_Position.w);
#else
  gl_Position = uVP * vec4(vP, 1.);
#endif
}`;

export const CRITTER_FRAGMENT = `
in vec3 vP, vN, vQ;
in vec4 vC;
out vec4 o;
uniform vec4 uK; // texture frequency, bumpiness, fuzz, translucency
uniform vec4 uTint; // colour, share
uniform vec4 uGlow; // rim light: colour, strength
uniform float uInside; // 0 outside, 1 in the hive, where there is no sun and the wax lights everything
${WORLD}
${SHADOW}
${FOG}
${PBR}
${ENV}

void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = -normalize(vP),
    L = uSunDir.xyz;
  vec4 n = tri(vQ * uK.x, normalize(abs(vN) + .01)),
    m = tri(vQ * uK.x * 3.7, normalize(abs(vN) + .01));
  float ro = vC.a;
  vec3 A = mix(vC.rgb, vC.rgb * uTint.rgb * 1.15, uTint.a) * (.72 + .36 * n.r + .22 * m.a);
  if (ro > .1) N = normalize(N + (vec3(n.g, m.g, n.b) - .5) * uK.y);
  float sh = uInside < .99 ? sunShadow(vP, N * .4) * (1. - uInside) : 0.,
    nl = dot(N, L),
    nv = max(dot(N, V), 0.),
    ao = .62 + .38 * smoothstep(-.9, .5, normalize(vN).y);
  vec3 c = A * (uSunCol.rgb * sh * (max(nl, 0.) + uK.w * max(-nl, 0.) * .8) / PI
    + mix(envAt(N, 1., 0.), envAt(N, 1., 1.), uInside) * ao);
  vec2 d = dfg(N, V, ro);
  c += (
      uSunCol.rgb * sh * max(nl, 0.) * ggx(L, V, N, ro)
        + mix(envAt(reflect(-V, N), ro, 0.), envAt(reflect(-V, N), ro, 1.), uInside) * (.04 * d.x + d.y)
    ) * ao;
  // fuzz at the outline
  float f = pow(1. - nv, 3.) * uK.z;
  c += A * f * (uSunCol.rgb * sh * .35 + uAmb.rgb * mix(vec3(1.4), vec3(1., .78, .5), uInside));
  // bee vision
  if (uMisc.x > 0.) {
    float l = dot(c, vec3(.3, .6, .1));
    c = mix(c, vec3(l * .8, l * .75, l * .6), uMisc.x * .7);
  }
  // rim light, as bright on the screen at night as by day
  c += uGlow.rgb * (pow(1. - nv, 2.2) * 1.5 + .16) * uGlow.a * (.9 / max(uEnvK.z, .3));
  o = vec4(mix(applyFog(c, vP), c, uInside), 1.);
}`;

/** Transparent wing of the dragonfly: net of veins, spot near the tip and an iridescent shine. */
export const WING_FRAGMENT = `
in vec3 vP, vN, vQ;
in vec4 vC;
out vec4 o;
${SHADOW}
${FOG}

void main() {
  vec3 N = normalize(vN);
  if (!gl_FrontFacing) N = -N;
  vec3 V = -normalize(vP),
    L = uSunDir.xyz;
  // u: along the wing, v: across it; a and b: veins, e: front edge, st: spot
  float u = vC.r,
    v = vC.g,
    nv = abs(dot(N, V)),
    q = v * (4. + 2. * u),
    w = fwidth(q) + .02,
    a = 1. - smoothstep(.05, .05 + w, abs(fract(q) - .5) * .5 + .0),
    x = u * (26. + 10. * floor(q)) + floor(q) * .37,
    z = fwidth(x) + .03,
    b = (1. - smoothstep(.06, .06 + z, abs(fract(x) - .5))) * step(.12, v),
    e = 1. - smoothstep(.02, .07, v),
    st = smoothstep(.80, .815, u) * smoothstep(.90, .885, u) * step(v, .17),
    vein = max(max(a * .8, b * .55), e);
  // iridescence and sun glint
  vec3 ir = .5 + .5 * cos(6.2832 * (nv * 1.6 + u * .7 + vec3(0., .33, .67)));
  float sp = pow(max(dot(reflect(-L, N), V), 0.), 40.),
    sh = sunShadow(vP, vec3(0.));
  vec3 c = mix(vec3(.62, .66, .62), vec3(.05, .035, .02), vein);
  c = mix(c, vec3(.20, .09, .02), st);
  c *= uAmb.rgb * 1.2 + uSunCol.rgb * sh * .26;
  c += ir * (uAmb.rgb * .5 + uSunCol.rgb * sh * .1) * pow(1. - nv, 2.) * .6 + uSunCol.rgb * sh * sp * .8;
  float al = clamp(.13 + vein * .62 + st * .8 + pow(1. - nv, 3.) * .3 + sp * .5, 0., .95);
  o = vec4(applyFog(c, vP) * al, al);
}`;

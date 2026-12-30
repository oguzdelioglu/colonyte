// Hairs: every one is a strip that faces the camera, drawn as an instance.
import { GAME_SHADOW_F, GOLDEN_SHADOW_F, GOLDEN_SHADOW_V } from './shadow.ts';
import { SKIN } from './skin.ts';

export const HAIR_V = `
${SKIN}
// along the hair 0..1, side -1 or 1
layout(location = 0) in vec3 aT;
// root, normal, direction, bend and colour
layout(location = 1) in vec3 iP;
layout(location = 2) in vec3 iN;
layout(location = 3) in vec3 iD;
layout(location = 4) in vec3 iB;
layout(location = 5) in vec3 iC;
// length, width, curl, random value
layout(location = 6) in vec4 iS;
layout(location = 8) in uvec4 iSkin;
uniform int uRow;
uniform float uHairW;
out vec3 vT, vN, vC, vP;
out float vH, vR;
#ifdef GOLDEN
${GOLDEN_SHADOW_V}
#else
flat out float vIn;
#endif
void main() {
  vec4 a, bRow, c;
  boneAt(uRow, iSkin, a, bRow, c);
  float t = aT.x;
  float L = iS.x;
  float width = iS.y;
  vec3 b = iB * iS.z;
  vec3 P0 = iP;
  vec3 D = iD;
  vec3 C = iC;
  // long hairs are a little unruly
  b += .05 * vec3(sin(iS.w * 40.), cos(iS.w * 60.), 0.) * step(.12, L);
#ifndef GOLDEN
  vec4 bodyRow = bt(P_BODY, uRow);
  vec4 air = bt(P_AIR, uRow);
  vec4 dust = bt(P_DUST, uRow);
  vec4 tint = bt(P_TINT, uRow);
  vec4 misc = bt(P_MISC, uRow);
  vIn = air.w;
  // a full honey stomach swells the abdomen
  if (iSkin.x >= 2u && iSkin.x <= 7u)
    P0 += iN * misc.x * smoothstep(.62, 1.1, iP.x) * smoothstep(2.7, 1.7, iP.x) * .13;
  // age: hairs fall out, on the back first
  float id = fract(iS.w * 71.3 + iP.x * 13.7);
  float top = iSkin.x == 0u ? smoothstep(-.1, .45, iP.y) : .45;
  L *= step(bodyRow.z * (.35 + .6 * top), id) * bodyRow.y;
  // the airflow bends the hairs and lets them flutter
  float airSpeed = length(air.xyz);
  b += air.xyz * (.55 + .3 * sin(uCam.w * (31. + iS.w * 17.) + iS.w * 90.) * min(airSpeed, 1.)) * (1. - .5 * bodyRow.w);
  // wet hairs hang in strands
  b = mix(b, vec3(b.x * .3, -.75, b.z * .3) + .45 * sin(floor(iP * 7.) * 4.), bodyRow.w * .8);
  L *= 1. - .25 * bodyRow.w;
  width *= 1. + .6 * bodyRow.w;
  // colour: tint and wetness, pollen dust, age
  C = mix(C * tint.rgb, C * tint.rgb * .35, bodyRow.w * .7);
  C = mix(C, dust.rgb, dust.w * smoothstep(.35, 1., t) * step(id * .8, dust.w) * .85);
  C = mix(C, vec3(dot(C, vec3(.3, .5, .2))) * vec3(.75, .7, .62), bodyRow.z * .45);
#endif
  // point on the hair, and its direction
  vec3 p = P0 + D * L * t + b * L * t * t;
  vec3 T = normalize(D + 2. * b * t);
  vec3 w = xp(a, bRow, c, p);
  vT = normalize(xn(a, bRow, c, T));
  vN = normalize(xn(a, bRow, c, iN));
  vec3 V = -normalize(w);
  vP = w;
  float scale = length(a.xyz);
  // a strip that faces the camera and gets thinner towards the tip
  vec3 across = normalize(cross(vT, V));
  vec3 q = w + across * aT.y * width * uHairW * scale * (1. - .85 * t * t);
  if (L <= 0.) q = vec3(0.);
  vH = t;
  vR = iS.w;
  vC = C;
  gl_Position = uVP * vec4(q, 1.);
#ifdef GOLDEN
  putShadow(w, vN);
#endif
}`;

export const HAIR_F = `
in vec3 vT, vN, vC, vP;
in float vH, vR;
out vec4 o;
#ifdef GOLDEN
${GOLDEN_SHADOW_F}
// light from below and from above
#define HL vec3(.10,.11,.05)
#define HH vec3(.50,.55,.58)
#else
${GAME_SHADOW_F}
#define HL (vIn>.5?uAmb.rgb*.35:uAmb.rgb*.42)
#define HH (vIn>.5?uAmb.rgb*1.1:mix(uAmb.rgb,uFogCol.rgb,.35)*1.25)
#endif
void main() {
  vec3 T = normalize(vT);
  vec3 N = normalize(vN);
  vec3 V = -normalize(vP);
  // the roots are dark
  float occlusion = mix(.07, 1., smoothstep(0., .85, vH));
  float shadow = mix(.35, 1., shadowAt(vP, N));
  float upwards = .5 + .5 * dot(normalize(N + T * .4), vec3(0., 1., 0.));
  vec3 c = vC * mix(HL, HH, upwards) * occlusion;
  // sun and rim light
  for (int i = 0; i < 2; i++) {
    vec3 L = i == 0 ? uSunDir.xyz : uRimDir.xyz;
    vec3 lightColor = (i == 0 ? uSunCol.rgb : uRimCol.rgb) / 3.14159;
#ifndef GOLDEN
    if (i == 0 && vIn > .5) lightColor *= 0.;
    if (i == 1 && vIn > .5) lightColor *= uMisc.z;
#endif
    float tangentLight = dot(T, L);
    float d = sqrt(max(0., 1. - tangentLight * tangentLight));
    float wrapped = clamp((dot(N, L) + .45) / 1.45, 0., 1.);
    // highlights along the hair (Kajiya-Kay)
    vec3 h = normalize(L + V);
    float tangentHalf = dot(T, h);
    float s = pow(max(0., 1. - tangentHalf * tangentHalf), 60.);
    float wideHighlight = pow(max(0., 1. - tangentHalf * tangentHalf), 14.);
    float m = i == 0 ? shadow : 1.;
    c += lightColor * m * occlusion * (vC * d * wrapped * 1.35 + wrapped * (s * .22 + vC * wideHighlight * .35));
    // light that shines through from behind
    float throughLight = pow(max(0., dot(-V, L) * .5 + .5), 3.)
      * smoothstep(.25, 1., vH)
      * pow(1. - abs(dot(N, V)), 1.5);
#ifndef GOLDEN
    throughLight *= i == 0 ? shadow : 1.;
#endif
    c += lightColor * vC * throughLight * 2.2;
  }
  c *= .72 + .56 * vR;
#ifndef GOLDEN
  if (vIn < .5) c = fogOnly(c, vP);
#endif
  o = vec4(c, 1.);
}`;

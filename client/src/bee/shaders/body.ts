// The shell of the bee: base colour, state (dust, wounds, wetness), relief, light and clearcoat.
import { PBR } from '../../engine/light.ts';
import { ATLAS } from '../../engine/pmrem.ts';
import { GAME_SHADOW_F, GOLDEN_SHADOW_F, GOLDEN_SHADOW_V } from './shadow.ts';
import { SKIN } from './skin.ts';
import { FLOWER_FRAGMENT, FLOWER_VERTEX } from './worn-flower.ts';

export const BODY_V = `
${SKIN}
${FLOWER_VERTEX}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 aCol;
layout(location = 4) in uvec4 aSkin;
layout(location = 7) in int iRow;
out vec3 vP, vN, vL;
// At the edge of a triangle the middle of a pixel can lie outside of it. The colours change so fast between two vertices
// that one continued beyond them would become negative: a pixel in a shrill colour.
centroid out vec3 vC;
out vec2 vU;
flat out int vM;
flat out int vRow;
#ifdef GOLDEN
${GOLDEN_SHADOW_V}
#else
flat out float vIn;
#endif
void main() {
  vec4 a, b, c;
  boneAt(iRow, aSkin, a, b, c);
  vec3 q = aPos;
  vec3 n = aNrm;
  vL = aPos;
  if (int(aSkin.w) == FLOWER_MATERIAL) vL = wearFlower(bt(P_LOOK, iRow).y, aNrm, aUv, aCol, q, n);
#ifndef GOLDEN
  vec4 ms = bt(P_MISC, iRow);
  // a full honey stomach swells the abdomen
  if (aSkin.x >= 2u && aSkin.x <= 7u) {
    float k = ms.x * smoothstep(.62, 1.1, aPos.x) * smoothstep(2.7, 1.7, aPos.x);
    q += aNrm * k * .13;
  }
  vIn = bt(P_AIR, iRow).w;
#endif
  vec3 w = xp(a, b, c, q);
  vP = w;
  vN = xn(a, b, c, n);
  vC = aCol;
  vU = aUv;
  vM = int(aSkin.w);
  vRow = iRow;
  gl_Position = uVP * vec4(w, 1.);
#ifdef GOLDEN
  putShadow(w, vN);
#endif
}`;

export const BODY_F = `
${SKIN}
${PBR}
${ATLAS}
${FLOWER_FRAGMENT}
// per material: roughness, clearcoat, roughness of the clearcoat, strength of the surroundings
uniform vec4 uMat[12];
// per material: strength and layer of the relief
uniform vec2 uBump[12];
uniform sampler2DArray uBumpTex;
uniform sampler2D uEnv, uEnvHive;
uniform int uDouble, uPollenMat;
// rgb: mean colour of the fur, a: how much it is painted on bees that are far away
uniform vec4 uFur;
in vec3 vP, vN, vL;
centroid in vec3 vC;
in vec2 vU;
flat in int vM;
flat in int vRow;
layout(location = 0) out vec4 o;
#ifdef GOLDEN
${GOLDEN_SHADOW_F}
vec3 envS(vec3 d, float r) {
  return envRead(uEnv, d, r);
}
#else
${GAME_SHADOW_F}
vec3 envS(vec3 d, float r) {
  return vIn > .5 ? envRead(uEnvHive, d, r) * uEnvK.y : envRead(uEnv, d, r) * uEnvK.x;
}

// Random value 0..1 of the cell that contains p.
float hv(vec3 p) {
  return fract(sin(dot(floor(p), vec3(127.1, 311.7, 74.7))) * 43758.5453);
}

// Pollen: small round grains, each in a random place of its cell. Where a cell is smaller than a pixel, their average.
float pollenGrains(vec3 p, float amount, float pixel) {
  vec3 cell = floor(p);
  vec3 middle = .32 + .36 * vec3(hv(cell + 3.), hv(cell + 17.), hv(cell + 41.));
  float size = .26 + .2 * hv(cell + 73.);
  float grain = step(hv(cell), amount) * smoothstep(size, size * .6, distance(p - cell, middle));
  return mix(grain, amount * .16, smoothstep(.3, .9, pixel));
}
#endif
// Reflection of the surroundings.
vec3 refl(vec3 V, vec3 N, float r) {
  vec3 R = normalize(mix(reflect(-V, N), N, r * r));
  return envS(R, r) * uMat[vM].w;
}

void main() {
  float face = gl_FrontFacing ? 1. : -1.;
  vec3 N = normalize(vN);
  if (uDouble == 1) N *= face;
  vec3 N0 = N;
  vec4 M = uMat[vM];
  vec2 B = uBump[vM];
  vec3 albedo = vC;
  float rough = M.x;
  float coat = M.y;
  float coatR = M.z;
  bool isFlower = vM == FLOWER_MATERIAL;
  float gold = 0.;
  if (isFlower) {
    albedo = flowerColor(vL, vU);
    coat = HEART[int(vL.x + .5)].w * (vL.y < .25 ? 1. : .2);
    if (int(vL.x + .5) == CROWN) {
      // gold, with pearls and rubies that shine, and velvet, which does not
      gold = crownGold(vL, vU);
      bool isVelvet = vL.y > .25;
      coat = isVelvet ? 0. : 1. - gold;
      rough = isVelvet ? 1. : mix(.3, .22, gold);
    }
  }
#ifndef GOLDEN
  // ---- state of the bee: load, fur, age, dust, wounds, wetness ----
  vec4 bodyRow = bt(P_BODY, vRow);
  vec4 tint = bt(P_TINT, vRow);
  vec4 dust = bt(P_DUST, vRow);
  vec4 basket = bt(P_BASKET, vRow);
  vec4 misc = bt(P_MISC, vRow);
  vec4 ext = bt(P_EXT, vRow);
  float blood = 0.;
  if (vM == uPollenMat) {
    albedo = mix(albedo, basket.yzw * (.30 + 1.0 * vC.r), basket.x);
  } else if (!isFlower) {
    if (uFur.a > 0. && (vM == 0 || vM == 3)) {
      // fur as a colour, instead of single hairs
      float furShare = uFur.a * (.55 + .75 * hv(vL * 31.));
      albedo = mix(albedo, uFur.rgb * (1. - .5 * bodyRow.z), furShare * (vM == 0 ? 1. : .6));
      rough = mix(rough, .9, furShare);
      coat *= 1. - furShare;
    }
    // tint, darkening with age
    albedo *= tint.rgb;
    albedo = mix(albedo, albedo * .55 + vec3(.004, .002, .001), bodyRow.z * .6);
    // pollen dust in the fur
    float pixel = max(length(dFdx(vL)), length(dFdy(vL)));
    float grains = max(pollenGrains(vL * 58., dust.w, pixel * 58.), pollenGrains(vL * 96. + 7., dust.w, pixel * 96.));
    albedo = mix(albedo, dust.rgb * .8, grains * .85);
    rough = mix(rough, .95, grains);
    if (ext.x > .02 && vM != uPollenMat) {
      // wounds: cracks in the shell with amber blood around them
      vec3 h3 = vL * vec3(5.2, 7., 7.) + misc.z * 3.7;
      float cracks = sin(h3.x + 1.7 * sin(h3.y * 1.3))
        * sin(h3.y + 1.3 * sin(h3.z * 1.1))
        * sin(h3.z + 1.9 * sin(h3.x * .9))
        + .22 * hv(vL * 37.);
      float threshold = 1.02 - ext.x * .62;
      float gash = smoothstep(threshold, threshold + .05, cracks);
      blood = smoothstep(threshold - .22, threshold - .02, cracks) * (1. - gash * .6);
      albedo = mix(albedo, vec3(.30, .115, .012), blood * .8);
      albedo = mix(albedo, vec3(.03, .008, .004), gash);
      rough = mix(rough, .12, blood);
      coat = max(coat, blood);
    }
  }
  // a wet shell shines
  rough = mix(rough, .16, bodyRow.w * .7);
  coat = mix(coat, 1., bodyRow.w * .8);
#endif
#ifndef NOBUMP
  // ---- relief from the slope of a height texture ----
  if (B.x > 0.) {
    vec2 dx = dFdx(vU);
    vec2 dy = dFdy(vU);
    float h = B.x * texture(uBumpTex, vec3(vU, B.y)).x;
    vec2 e = vec2(B.x * texture(uBumpTex, vec3(vU + dx, B.y)).x - h,
      B.x * texture(uBumpTex, vec3(vU + dy, B.y)).x - h);
    vec3 sx = normalize(dFdx(vP));
    vec3 sy = normalize(dFdy(vP));
    vec3 r1 = cross(sy, N);
    vec3 r2 = cross(N, sx);
    float d = dot(sx, r1) * face;
    N = normalize(abs(d) * N - sign(d) * (e.x * r1 + e.y * r2));
  }
#endif
  // ---- light ----
  // curved places get rougher, which avoids flicker
  vec3 viewNormal = mat3(uView) * N0;
  vec3 dn = max(abs(dFdx(viewNormal)), abs(dFdy(viewNormal)));
  float curvature = max(max(dn.x, dn.y), dn.z);
  float r = min(max(rough, .0525) + curvature, 1.);
  float coatRough = min(max(coatR, .0525) + curvature, 1.);
  vec3 V = -normalize(vP);
  vec3 diffuse = vec3(0.);
  vec3 specular = vec3(0.);
  vec3 clearcoat = vec3(0.);
  float g = shadowAt(vP, N0);
  // sun and rim light
  for (int i = 0; i < 2; i++) {
    vec3 L = i == 0 ? uSunDir.xyz : uRimDir.xyz;
    vec3 c = i == 0 ? uSunCol.rgb * g : uRimCol.rgb;
    vec3 e = sat(dot(N, L)) * c;
#ifndef GOLDEN
    if (i == 1) e *= vIn > .5 ? uMisc.z : 1.;
#endif
    diffuse += e * albedo / PI;
    // petals are thin: the light shines through them
    if (isFlower) diffuse += .45 * (1. - gold) * sat(-dot(N, L)) * c * albedo / PI;
    specular += e * ggx(L, V, N, r);
    if (coat > 0.) clearcoat += sat(dot(N0, L)) * c * ggx(L, V, N0, coatRough);
  }
  // light of the surroundings, with the energy that a rough surface scatters several times
  vec3 irradiance = envS(N, 1.) * M.w;
  vec2 f = dfg(N, V, r);
  float singleScatter = .04 * f.x + f.y;
  float lostEnergy = 1. - (f.x + f.y);
  float meanFresnel = .04 + .96 * .047619;
  float multiScatter = singleScatter * meanFresnel / (1. - lostEnergy * meanFresnel) * lostEnergy;
  specular += refl(V, N, r) * singleScatter + multiScatter * irradiance;
  diffuse += albedo * (1. - (singleScatter + multiScatter)) * irradiance;
  vec3 c = diffuse + specular;
  // gold reflects everything in its own colour: the green of the meadow would make brass of it
  if (gold > 0.) {
    const vec3 BRIGHTNESS = vec3(.3, .59, .11);
    float light = dot(irradiance, BRIGHTNESS);
    // how bright the mirror image is beside the mean light: the contrast makes the metal
    float mirror = min(dot(refl(V, N, r), BRIGHTNESS) / max(light, .001), 3.);
    vec3 metal = light * ((albedo * f.x + f.y * .5) * mirror * (.5 + mirror) + albedo * .4);
#ifndef GOLDEN
    // in the hive the light comes from everywhere, and the gold would glow
    if (vIn > .5) metal *= .45;
#endif
    for (int i = 0; i < 2; i++) {
      vec3 L = i == 0 ? uSunDir.xyz : uRimDir.xyz;
      metal += sat(dot(N, L)) * (i == 0 ? uSunCol.rgb * g : uRimCol.rgb) * albedo * ggx(L, V, N, r) * 20.;
    }
    c = mix(c, metal, gold);
  }
  // clearcoat over everything
  if (coat > 0.) {
    vec2 k = dfg(N0, V, coatRough);
    clearcoat += refl(V, N0, coatRough) * (.04 * k.x + k.y);
    c = c * (1. - coat * fresnel(sat(dot(N0, V)))) + clearcoat * coat;
  }
#ifndef GOLDEN
  // flash of a hit; the glow of an aura; the glow of heat
  c += tint.w * mix(vec3(1.7, .30, .10), vec3(2.2, 1.5, .95), sat(tint.w - .55))
    * (.35 + .65 * pow(1. - sat(dot(N, V)), 2.));
  if (ext.y > 0.) {
    float grazing = pow(1. - sat(dot(N0, V)), 2.2);
    c += ext.y * mix(vec3(2.6, .20, .05), vec3(1.9, 1.05, .20), ext.z) * (grazing + .05) / max(uEnvK.z, .2);
  }
  c += misc.y * vec3(1.5, .42, .06) * (.2 + .8 * pow(1. - sat(dot(N, V)), 1.5));
  if (vIn < .5) c = fogOnly(c, vP);
#endif
  o = vec4(c, 1.);
}`;

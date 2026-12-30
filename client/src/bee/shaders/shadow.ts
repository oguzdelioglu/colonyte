// Shadow on the bee. With GOLDEN it is the one map of the original bee scene, otherwise the cascades of the game.
import { FOG, SHADOW } from '../../engine/light.ts';

/** Vertex shader part: position in the shadow map of the original scene. */
export const GOLDEN_SHADOW_V = `
out vec4 vG;

void putShadow(vec3 w, vec3 n) {
  vG = uShadow[0] * vec4(w + normalize(n) * .02, 1.);
}`;

export const GOLDEN_SHADOW_F = `
uniform sampler2D uGolden;
in vec4 vG;

float gk(vec2 q, float z) {
  return step(z, texture(uGolden, q).r);
}

// Mean over 3x3 texels, with soft weights at the border.
float shadowAt(vec3 p, vec3 n) {
  vec3 s = vG.xyz / vG.w;
  s.z -= .002;
  if (s.x < 0. || s.x > 1. || s.y < 0. || s.y > 1. || s.z > 1.) return 1.;
  float d = 1. / 2048.;
  vec2 q = s.xy;
  vec2 f = fract(q * 2048. + .5);
  q -= f * d;
  float t = 0.;
#define G(a,b) gk(q+vec2(a,b)*d,s.z)
  t = G(0., 0.) + G(1., 0.) + G(0., 1.) + G(1., 1.)
    + mix(G(-1., 0.), G(2., 0.), f.x)
    + mix(G(-1., 1.), G(2., 1.), f.x)
    + mix(G(0., -1.), G(0., 2.), f.y)
    + mix(G(1., -1.), G(1., 2.), f.y)
    + mix(mix(G(-1., -1.), G(2., -1.), f.x), mix(G(-1., 2.), G(2., 2.), f.x), f.y);
  return t / 9.;
}`;

/** Inside the hive (vIn) there is no sun. */
export const GAME_SHADOW_F = `
${SHADOW}
${FOG}
flat in float vIn;

float shadowAt(vec3 p, vec3 n) {
  return vIn > .5 ? 0. : sunShadow(p, n);
}`;

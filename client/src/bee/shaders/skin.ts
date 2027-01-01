// GLSL that reads the bones and parameters of a bee. The layout of a row is in rig.ts.
import { PARAM, ROW } from '../rig.ts';

export const SKIN = `
// one row per bee: the bones, then the parameters
uniform sampler2D uBees;

vec4 bt(int x, int row) {
  return texelFetch(uBees, ivec2(x, row), 0);
}

// The 3x4 matrix of a vertex as three rows, blended from two bones. sk: bone A, bone B, weight of B (0..255).
void boneAt(int row, uvec4 sk, out vec4 a, out vec4 b, out vec4 c) {
  int i = int(sk.x) * 3;
  a = bt(i, row);
  b = bt(i + 1, row);
  c = bt(i + 2, row);
  if (sk.z > 0u) {
    int j = int(sk.y) * 3;
    float w = float(sk.z) / 255.;
    a = mix(a, bt(j, row), w);
    b = mix(b, bt(j + 1, row), w);
    c = mix(c, bt(j + 2, row), w);
  }
}

// Transforms a position.
vec3 xp(vec4 a, vec4 b, vec4 c, vec3 p) {
  vec4 q = vec4(p, 1.);
  return vec3(dot(a, q), dot(b, q), dot(c, q));
}

// Transforms a direction.
vec3 xn(vec4 a, vec4 b, vec4 c, vec3 n) {
  return vec3(dot(a.xyz, n), dot(b.xyz, n), dot(c.xyz, n));
}
#define P_BODY ${ROW.params + PARAM.body}
#define P_AIR ${ROW.params + PARAM.air}
#define P_DUST ${ROW.params + PARAM.dust}
#define P_TINT ${ROW.params + PARAM.tint}
#define P_WING ${ROW.params + PARAM.wing}
#define P_WING2 ${ROW.params + PARAM.wing2}
#define P_BASKET ${ROW.params + PARAM.basket}
#define P_MISC ${ROW.params + PARAM.misc}
#define P_EXT ${ROW.params + PARAM.ext}
#define P_LOOK ${ROW.params + PARAM.look}
`;

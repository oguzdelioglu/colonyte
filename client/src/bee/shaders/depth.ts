// Shadow pass: only the body, without colours.
import { SKIN } from './skin.ts';
import { FLOWER_VERTEX } from './worn-flower.ts';

export const DEPTH_V = `
${SKIN}
${FLOWER_VERTEX}
layout(location = 0) in vec3 aPos;
layout(location = 1) in vec3 aNrm;
layout(location = 2) in vec2 aUv;
layout(location = 3) in vec3 aCol;
layout(location = 4) in uvec4 aSkin;
layout(location = 7) in int iRow;
uniform mat4 uLight;

void main() {
  vec4 a, b, c;
  boneAt(iRow, aSkin, a, b, c);
  vec3 p = aPos;
  vec3 n = aNrm;
  if (int(aSkin.w) == FLOWER_MATERIAL) wearFlower(bt(P_LOOK, iRow).y, aNrm, aUv, aCol, p, n);
  gl_Position = uLight * vec4(xp(a, b, c, p), 1.);
}`;

export const DEPTH_F = `void main() {}`;

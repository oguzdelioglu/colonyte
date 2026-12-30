// Shadow pass: only the body, without colours.
import { SKIN } from './skin.ts';

export const DEPTH_V = `
${SKIN}
layout(location = 0) in vec3 aPos;
layout(location = 4) in uvec4 aSkin;
layout(location = 7) in int iRow;
uniform mat4 uLight;

void main() {
  vec4 a, b, c;
  boneAt(iRow, aSkin, a, b, c);
  gl_Position = uLight * vec4(xp(a, b, c, aPos), 1.);
}`;

export const DEPTH_F = `void main() {}`;

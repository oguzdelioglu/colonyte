// The hilly ground of the studio: the same height function in the shader and for the feet.
import { drawVerts, gl, Program, type UniVal } from '../engine/gl.ts';
import { ENV, FOG, NOISE, PBR, SHADOW } from '../engine/light.ts';

/** Squares per side of the grid. */
const GRID = 240;
const VERTICES_PER_SQUARE = 6;

/** Height of the ground; `uK` scales the hills. */
const HILL = `
float hill(vec2 p) {
  return uK * (.30 * sin(p.x * .55) * cos(p.y * .47) + .11 * sin(p.x * 1.7 + p.y * 1.3));
}
`;

const FLOOR_VERTEX = `
uniform float uK;
out vec3 vP, vW;
${HILL}
void main() {
  int c = gl_VertexID / 6, k = gl_VertexID % 6;
  vec2 g = vec2(c % 240, c / 240) + vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5);
  vec2 p = (g - 120.) * .25;
  // the outer squares reach to the horizon
  p *= 1. + step(28., max(abs(p.x), abs(p.y))) * 30.;
  float y = hill(p);
  vW = vec3(p.x, y, p.y);
  vP = vW - uCam.xyz;
  gl_Position = uVP * vec4(vP, 1.);
}
`;

const FLOOR_FRAGMENT = `
in vec3 vP, vW;
out vec4 o;
uniform float uK;
${NOISE}${SHADOW}${FOG}${PBR}${ENV}${HILL}
void main() {
  vec2 p = vW.xz;
  float e = .02;
  vec3 N = normalize(vec3(
    hill(p - vec2(e, 0.)) - hill(p + vec2(e, 0.)),
    2. * e,
    hill(p - vec2(0., e)) - hill(p + vec2(0., e))
  ));
  float n = fbm2(p * 2.3), m = fbm2(p * 11.);
  // soil with patches of moss
  vec3 a = mix(vec3(.050, .034, .017), vec3(.115, .078, .036), n);
  a = mix(a, vec3(.040, .066, .012), smoothstep(.40, .60, fbm2(p * .9 + 4.)));
  a *= .6 + .8 * m;
  float b = .35;
  N = normalize(N + b * vec3(vnoise(p * 17.) - .5, 0., vnoise(p * 17. + 9.) - .5));
  vec3 c = a * (
    uSunCol.rgb * max(dot(N, uSunDir.xyz), 0.) * sunShadow(vP, vec3(0., 1., 0.)) / PI
    + envAt(N, 1., 0.) * .9
  );
  o = vec4(applyFog(c, vP), 1.);
}
`;

/** Height of the ground at a position; `scale` is the height of the hills. */
export const hillHeight = (x: number, z: number, scale: number) =>
  scale * (0.3 * Math.sin(x * 0.55) * Math.cos(z * 0.47) + 0.11 * Math.sin(x * 1.7 + z * 1.3));

/** Projects a position onto the ground: out = [x, y, z, normal x, y, z]. */
export function projectToHill(x: number, z: number, scale: number, out: number[]) {
  const step = 0.02;
  out[0] = x;
  out[1] = hillHeight(x, z, scale);
  out[2] = z;
  const slopeX = hillHeight(x - step, z, scale) - hillHeight(x + step, z, scale);
  const slopeZ = hillHeight(x, z - step, scale) - hillHeight(x, z + step, scale);
  const factor = 1 / Math.hypot(slopeX, 2 * step, slopeZ);
  out[3] = slopeX * factor;
  out[4] = 2 * step * factor;
  out[5] = slopeZ * factor;
}

export class Floor {
  private program = new Program('floor', FLOOR_VERTEX, FLOOR_FRAGMENT);

  draw(uniforms: Record<string, UniVal>, hillScale: number) {
    gl.disable(gl.CULL_FACE);
    this.program.set({ ...uniforms, uK: hillScale });
    drawVerts(GRID * GRID * VERTICES_PER_SQUARE);
  }
}

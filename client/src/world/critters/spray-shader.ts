// Shaders of the cloud of pesticide in the garden.
import { GARDEN } from '../../../../shared/world.ts';
import { FOG } from '../../engine/light.ts';
import { WORLD } from '../common/glsl.ts';

export const SPRAY_VERTEX = `
uniform float uAmt;
${WORLD}
out vec2 vU;
out vec3 vP;
flat out float vA;
flat out float vR;

float h1(float n) {
  return fract(sin(n * 127.1) * 43758.5453);
}

void main() {
  float id = float(gl_InstanceID),
    t = uCam.w;
  vec2 c = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
  vU = c;
  // slowly turning cloud over the garden
  float a = h1(id) * 6.2832 + t * .02 * (h1(id + .4) - .5),
    r = sqrt(h1(id + .7)) * 255.,
    s = 46. + 44. * h1(id + .2);
  vec3 p = vec3(
    ${GARDEN.x.toFixed(1)} + cos(a) * r + 12. * sin(t * .3 + id),
    0.,
    ${GARDEN.z.toFixed(1)} + sin(a) * r + 12. * cos(t * .23 + id)
  );
  p.y = groundAt(p.xz).x + 10. + 72. * h1(id + .9);
  vR = h1(id + .55) * 40.;
  vec3 q = p - uCam.xyz;
  float d = length(q);
  vA = uAmt * smoothstep(14., 70., d) * (.5 + .5 * h1(id + .33));
  vec3 D = q / max(d, .01),
    X = normalize(cross(D, vec3(0., 1., .001))),
    Y = cross(X, D);
  vP = q + X * c.x * s + Y * c.y * s * .72;
  gl_Position = uVP * vec4(vP, 1.);
}`;

export const SPRAY_FRAGMENT = `
in vec2 vU;
in vec3 vP;
flat in float vA;
flat in float vR;
out vec4 o;
uniform sampler2D uNoise;
${FOG}

void main() {
  float r = length(vU);
  if (r > 1.) discard;
  float n = texture(uNoise, vU * .13 + vR + uCam.w * .004).r,
    m = texture(uNoise, vU * .31 - vR + uCam.w * .007).g,
    a = smoothstep(1., .15, r) * smoothstep(.25, .8, n * .65 + m * .45) * vA * .34;
  if (a < .003) discard;
  vec3 c = vec3(.80, .86, .58) * (uAmb.rgb * 1.15 + uSunCol.rgb * .16);
  o = vec4(applyFog(c, vP) * a, a);
}`;

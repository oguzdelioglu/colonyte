// Colours of the finished picture.

export const TONE = `
// Filmic tone curve.
vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + .03)) / (x * (2.43 * x + .59) + .14), 0., 1.);
}

// Linear to sRGB.
vec3 srgb(vec3 c) {
  return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c));
}

// Random value 0..1 per pixel.
float grain(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * .1031);
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}`;

/** Puts the bee in front of the background. */
export const FINAL_F = `
in vec2 u;
out vec4 o;
// bee with alpha, background
uniform sampler2D a, b;
${TONE}
void main() {
  vec4 s = texture(a, u);
  vec3 c = s.rgb + texture(b, u).rgb * (1. - clamp(s.a, 0., 1.));
  c = srgb(aces(c * 1.05));
  c += (grain(gl_FragCoord.xy) - .5) / 200.;
  o = vec4(c, 1.);
}`;

/** Adds one sample of the lens to the sum; very bright pixels are limited. */
export const ACCUM_F = `
in vec2 u;
out vec4 o;
uniform sampler2D t;
uniform float k;

void main() {
  vec4 c = texture(t, u);
  c.rgb = min(c.rgb, vec3(7.));
  o = c * k;
}`;

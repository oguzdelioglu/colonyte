// Surroundings of the macro picture: the blurred meadow behind the bee and the light around it.

/** The background, as in the original bee scene. It is drawn for 16:9. */
export const MEADOW_F = `
in vec2 u;
out vec4 o;

// Random value 0..1.
float h(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453);
}

// Smooth noise.
float n(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y);
}

// Soft spot at c with the radii r.
float g(vec2 p, vec2 c, vec2 r) {
  p = (p - c) / r;
  return exp(-dot(p, p));
}

void main() {
  vec2 p = vec2(u.x * 1.7778, u.y);
  // green base with three glowing areas
  vec3 c = mix(vec3(.016, .030, .010), vec3(.040, .066, .020), smoothstep(0., 1., u.y));
  c += vec3(.42, .36, .085) * g(p, vec2(1.52, .86), vec2(.62, .50)) * .85;
  c += vec3(.16, .20, .040) * g(p, vec2(1.05, .55), vec2(.55, .55)) * .42;
  c += vec3(.05, .085, .022) * g(p, vec2(.25, 1.0), vec2(.65, .35)) * .7;
  c *= .72 + .56 * n(p * 1.7 + 3.) * .6 + .28 * n(p * 3.1);
  // blurred stalks
  for (int i = 0; i < 7; i++) {
    float f = float(i);
    float x0 = .95 + f * .135 + .05 * h(vec2(f, 2.));
    float x = x0 + (u.y - .0) * (h(vec2(f, 5.)) - .5) * .5;
    float w = .018 + .03 * h(vec2(f, 9.));
    float e = smoothstep(w + .05, w - .02, abs(p.x - x)) * smoothstep(.75 * h(vec2(f, 1.)) + .45, .0, u.y);
    c = mix(c, vec3(.075, .115, .024) * (.6 + h(vec2(f, 3.))), e * .42);
  }
  // discs of light
  for (int i = 0; i < 26; i++) {
    float f = float(i);
    vec2 q = vec2(.72 + 1.1 * h(vec2(f, 11.)), .30 + .75 * h(vec2(f, 17.)));
    float r = .028 + .052 * h(vec2(f, 23.));
    float d = length(p - q);
    float k = smoothstep(r, r - .013, d) * (.72 + .28 * smoothstep(r * .55, r, d));
    float fade = smoothstep(.70, 1.35, q.x) * (.25 + .75 * h(vec2(f, 29.)));
    c += mix(vec3(.30, .26, .06), vec3(.14, .22, .05), h(vec2(f, 31.))) * k * fade * .42;
  }
  // warm spots in the lower right corner
  c = mix(c, vec3(.36, .20, .022), .75 * g(p, vec2(1.60, .03), vec2(.17, .085)));
  c = mix(c, vec3(.50, .32, .045), .7 * g(p, vec2(1.36, -.02), vec2(.12, .07)));
  c += vec3(.20, .11, .015) * g(p, vec2(1.74, .17), vec2(.08, .05));
  // darker on the left, less saturated, vignette
  c *= .62 * mix(.95, 1., smoothstep(.0, .55, u.x));
  c = mix(vec3(dot(c, vec3(.25, .65, .1))), c, .88);
  vec2 v = (u - vec2(.62, .55)) * vec2(1.0, .95);
  c *= 1. - .75 * dot(v, v);
  o = vec4(c, 1.);
}`;

/** Light of the surroundings in the original bee scene. */
export const STUDIO_SKY = `
vec3 sky(vec3 d) {
  vec3 c = mix(vec3(.10, .13, .045), vec3(.42, .47, .30), smoothstep(-.5, .35, d.y));
  c = mix(c, vec3(.85, 1.0, 1.12), smoothstep(.25, .9, d.y));
  // warm lamp behind the bee
  float k = max(dot(d, normalize(vec3(.55, .62, -.55))), 0.);
  c += vec3(1., .80, .48) * (smoothstep(.90, .97, k) * 16. + pow(k, 6.) * 1.2);
  // white lamp in front
  float q = max(dot(d, normalize(vec3(-.55, .62, .62))), 0.);
  c += vec3(1., .96, .88) * smoothstep(.91, .965, q) * 6.;
  // uneven leaves around
  c *= .8 + .4 * smoothstep(-.3, .6, sin(d.x * 9.) * sin(d.z * 8. + 1.) * sin(d.y * 7.));
  return c;
}`;

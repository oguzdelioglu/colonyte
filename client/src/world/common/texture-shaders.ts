// Shaders that fill the shared textures once, when the world is loaded.
import { HEIGHTMAP_SIZE } from '../../../../shared/world.ts';

/** Tileable noise: two smooth layers, cell borders and fine grain in rgba. */
export const NOISE_FRAGMENT = `
in vec2 u;
out vec4 o;

uint uhh(uvec2 q, uint s) {
  q = q * uvec2(1597334673U, 3812015801U);
  return ((q.x ^ q.y) + s * 2654435769U) * 1597334673U;
}

// Random value 0..1 of a lattice point, repeating after per points.
float hh(ivec2 p, int per, uint s) {
  p = ((p % per) + per) % per;
  uint n = uhh(uvec2(p), s);
  n ^= n >> 15;
  n *= 2246822519U;
  n ^= n >> 13;
  return float(n) * (1. / 4294967295.);
}

// Value noise.
float vn(vec2 p, int per, uint s) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  f = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(
    mix(hh(i, per, s), hh(i + ivec2(1, 0), per, s), f.x),
    mix(hh(i + ivec2(0, 1), per, s), hh(i + ivec2(1, 1), per, s), f.x),
    f.y
  );
}

// Six octaves of value noise.
float fb(vec2 p, int per, uint s) {
  float a = .5, r = 0., w = 0.;
  for (int i = 0; i < 6; i++) {
    r += a * vn(p, per, s + uint(i));
    w += a;
    p *= 2.;
    per *= 2;
    a *= .55;
  }
  return r / w;
}

// Cellular noise: distance between the nearest and the second nearest point.
float cell(vec2 p, int per, uint s) {
  ivec2 i = ivec2(floor(p));
  vec2 f = fract(p);
  float d = 9., e = 9.;
  for (int y = -1; y <= 1; y++)
    for (int x = -1; x <= 1; x++) {
      ivec2 q = i + ivec2(x, y);
      vec2 r = vec2(x, y) + vec2(hh(q, per, s), hh(q, per, s + 7u)) - f;
      float l = dot(r, r);
      if (l < d) {
        e = d;
        d = l;
      } else e = min(e, l);
    }
  return sqrt(e) - sqrt(d);
}

void main() {
  float a = fb(u * 8., 8, 1u),
    b = fb(u * 8. + vec2(a * 1.2, 0.), 8, 21u);
  float c = cell(u * 12., 12, 5u);
  float d = hh(ivec2(u * 512.), 512, 3u) * .55 + .45 * fb(u * 64., 64, 9u);
  o = vec4(smoothstep(.16, .84, a), smoothstep(.16, .84, b), clamp(c * 1.3, 0., 1.), d);
}`;

/** Height (split into whole and fraction) and normal, from the coarse height map by cubic B-spline. */
export const HEIGHT_FRAGMENT = `
in vec2 u;
out vec4 o;
uniform sampler2D uHm;

// Weights of the cubic B-spline.
vec4 w3(float f) {
  return vec4(
      (1. - f) * (1. - f) * (1. - f),
      3. * f * f * f - 6. * f * f + 4.,
      -3. * f * f * f + 3. * f * f + 3. * f + 1.,
      f * f * f
    ) / 6.;
}

// Derivatives of the weights.
vec4 d3(float f) {
  float a = -(1. - f) * (1. - f) * .5,
    d = f * f * .5,
    b = (3. * f * f - 4. * f) * .5;
  return vec4(a, b, -a - b - d, d);
}

void main() {
  vec2 g = clamp(u * 4096. / 8., vec2(1.), vec2(${HEIGHTMAP_SIZE - 3}.));
  ivec2 i = ivec2(floor(g));
  vec2 f = g - vec2(i);
  vec4 X = w3(f.x),
    Z = w3(f.y),
    DX = d3(f.x),
    DZ = d3(f.y);
  float h = 0., gx = 0., gz = 0.;
  for (int j = 0; j < 4; j++) {
    vec4 r = vec4(
      texelFetch(uHm, i + ivec2(-1, j - 1), 0).r,
      texelFetch(uHm, i + ivec2(0, j - 1), 0).r,
      texelFetch(uHm, i + ivec2(1, j - 1), 0).r,
      texelFetch(uHm, i + ivec2(2, j - 1), 0).r
    );
    float a = dot(r, X);
    h += a * Z[j];
    gx += dot(r, DX) * Z[j];
    gz += a * DZ[j];
  }
  gx /= 8.;
  gz /= 8.;
  float l = 1. / sqrt(gx * gx + gz * gz + 1.);
  o = vec4(floor(h), h - floor(h), -gx * l, -gz * l);
}`;

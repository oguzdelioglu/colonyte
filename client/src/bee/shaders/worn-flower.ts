// The flower on the head of a player, or the crown: shape and colours. Everybody can wear another one, so the mesh only
// tells a vertex to which petal it belongs and where on the petal it lies (parts/flower.ts); the rest is calculated here.
import { CROWN, CROWN_POINTS, colorsOf, FLOWER_SHAPES, type FlowerShape, PETAL_ROOT, toLinear } from '../looks.ts';
import { FLOWER_MATERIAL } from '../rig.ts';

const glsl = (value: number) => value.toFixed(3);
export const glslColor = (hex: string) => `vec3(${toLinear(hex).map(glsl).join(', ')})`;
/** A constant array with one entry per choice. */
export const glslList = (type: string, name: string, entries: readonly string[]) =>
  `const ${type} ${name}[${entries.length}] = ${type}[${entries.length}](${entries.join(', ')});`;

const shapes = (values: (shape: FlowerShape) => readonly number[]) =>
  FLOWER_SHAPES.map((shape) => `vec4(${values(shape).map(glsl).join(', ')})`);

const FLOWERS = `
#define FLOWER_MATERIAL ${FLOWER_MATERIAL}
#define CROWN ${CROWN}
#define CROWN_POINTS ${glsl(CROWN_POINTS)}
// petals, length, half width, where it is widest
${glslList(
  'vec4',
  'PETAL',
  shapes(({ petals, length, width, belly }) => [petals, length, width, belly]),
)}
// roundness of the tip, rise, droop, fringe
${glslList(
  'vec4',
  'BEND',
  shapes(({ tip, rise, droop, fringe }) => [tip, rise, droop, fringe]),
)}
// radius and height of the middle, coloured part of a petal, varnish
${glslList(
  'vec4',
  'HEART',
  shapes(({ heart, dome, mark, gloss }) => [heart, dome, mark, gloss]),
)}
// Height of the edge of the crown. across: from valley (-1) to valley (1), with the point in the middle.
float crownEdge(float across) {
  return .58 + .74 * pow(1. - abs(across), 1.5);
}
// The height goes to the fragments together with the number of the flower.
const float CROWN_HEIGHT = .3;
`;

export const FLOWER_VERTEX = `
${FLOWERS}
// Distance of the ring of the crown from its middle: it opens upwards, and every sixth of it is a little curved.
float crownRadius(float height, float across) {
  return .84 + .13 * height + .05 * height * height - .07 * across * across;
}
// A point of the crown, which stands along z. The first petals are the ring, each with one point, the next ones the
// pearls, and the middle of the flower is the cushion.
vec3 crownPoint(float petal, float part, vec2 at) {
  if (part > .75) {
    float turn = at.y * 6.28318;
    return vec3(vec2(cos(turn), sin(turn)) * at.x * .78, .34 + .5 * sqrt(1. - .96 * at.x * at.x));
  }
  if (part > .25) return vec3(0.);
  bool isPearl = petal >= CROWN_POINTS;
  float turn = (mod(petal, CROWN_POINTS) + .5 + (isPearl ? 0. : .5 * at.y)) / CROWN_POINTS * 6.28318;
  vec2 outward = vec2(cos(turn), sin(turn));
  float top = crownEdge(0.);
  if (!isPearl) {
    float height = at.x * crownEdge(at.y);
    return vec3(outward * crownRadius(height, at.y), height);
  }
  float around = at.y * 3.14159;
  float down = at.x * 3.14159;
  vec3 pearl = vec3(vec2(cos(around), sin(around)) * sin(down), cos(down)) * .125;
  return vec3(outward * crownRadius(top, 0.), top + .06) + pearl;
}

// A point of a flower that looks up along z. part: 0 petal, .5 stem, 1 middle. at: along and across the part.
vec3 flowerPoint(int kind, float petal, float part, vec2 at) {
  if (kind == CROWN) return crownPoint(petal, part, at);
  vec4 heart = HEART[kind];
  if (part > .25) {
    float turn = at.y * 6.28318;
    vec2 around = vec2(cos(turn), sin(turn));
    if (part > .75) return vec3(around * at.x * heart.x, heart.y * (1. - at.x * at.x));
    return vec3(around * mix(heart.x * .6, .055, smoothstep(0., .4, at.x)), -at.x * .6);
  }
  vec4 size = PETAL[kind];
  vec4 bend = BEND[kind];
  float turn = (petal + .12 * sin(petal * 5.1)) / size.x * 6.28318;
  vec2 outward = vec2(cos(turn), sin(turn));
  vec2 aside = vec2(-outward.y, outward.x);
  float leaf = pow(max(sin(3.14159 * pow(at.x, size.w)), 0.), bend.x);
  float halfWidth = size.z * mix(leaf, .2 + .8 * at.x, bend.w);
  float teeth = 1. - .2 * bend.w * at.x * (1. - abs(cos(at.y * 4.712)));
  float reach = at.x * size.y * teeth;
  float height = reach * sin(bend.y) - bend.z * at.x * at.x + .3 * halfWidth * at.y * at.y
    - .05 * mod(petal, 2.) * at.x;
  return vec3(outward * (heart.x * ${glsl(PETAL_ROOT)} + reach * cos(bend.y)) + aside * at.y * halfWidth, height);
}

// Puts a vertex of the flower in its place. worn: number of the flower, 0 for none: then all its vertices fall
// together. which: petal / 16, part, size. Returns the number of the flower from 0 on, the part and the petal.
vec3 wearFlower(float worn, vec3 axis, vec2 at, vec3 which, inout vec3 p, inout vec3 n) {
  int kind = int(worn + .5) - 1;
  float petal = floor(which.x * 16. + .5);
  if (kind < 0 || (which.y < .25 && petal >= PETAL[kind].x)) return vec3(0.);
  if (kind == CROWN) {
    // a flower grows above one eye, the crown stands on the middle of the head
    p = vec3(p.x + .03, p.y - .25 * which.z, 0.);
    axis = normalize(vec3(.1, 1., 0.));
    which.z *= 1.12;
  }
  vec3 u = normalize(cross(vec3(1., 0., 0.), axis));
  mat3 turn = mat3(u, cross(axis, u), axis);
  vec2 inner = clamp(at, vec2(.05, -.95), vec2(.95));
  vec2 e = vec2(.04, 0.);
  vec3 along = flowerPoint(kind, petal, which.y, inner + e) - flowerPoint(kind, petal, which.y, inner - e);
  vec3 across = flowerPoint(kind, petal, which.y, inner + e.yx) - flowerPoint(kind, petal, which.y, inner - e.yx);
  n = turn * normalize(cross(along, across));
  vec3 place = flowerPoint(kind, petal, which.y, at);
  p += turn * place * which.z;
  return vec3(float(kind) + (kind == CROWN ? place.z * CROWN_HEIGHT : 0.), which.y, petal);
}`;

export const FLOWER_FRAGMENT = `
${FLOWERS}
${glslList(
  'vec3',
  'PETAL_COLOR',
  colorsOf('flower').map(({ main }) => glslColor(main)),
)}
${glslList(
  'vec3',
  'HEART_COLOR',
  colorsOf('flower').map(({ second }) => glslColor(second)),
)}
float crownHeight(vec3 flower) {
  return (flower.x - float(CROWN)) / CROWN_HEIGHT;
}
// How much of a ruby there is at a place of the crown: one in the band below each point.
float crownRuby(vec3 flower, vec2 at) {
  if (flower.y > .25 || flower.z > CROWN_POINTS - .5) return 0.;
  return smoothstep(.13, .11, length(vec2(at.y * .46, crownHeight(flower) - .30)));
}
// 1 where the crown is of gold, 0 for its pearls, its rubies and its cushion, and for every flower.
float crownGold(vec3 flower, vec2 at) {
  if (int(flower.x + .5) != CROWN || flower.y > .25 || flower.z > CROWN_POINTS - .5) return 0.;
  return 1. - crownRuby(flower, at);
}
vec3 crownColor(vec3 flower, vec2 at) {
  vec3 gold = PETAL_COLOR[CROWN];
  vec3 velvet = HEART_COLOR[CROWN];
  // the cushion is sewn together from six parts
  if (flower.y > .25) return velvet * (.12 + .26 * smoothstep(0., .3, abs(sin(at.y * 18.85))));
  if (flower.z > CROWN_POINTS - .5) return vec3(.72, .64, .54);
  // two lines are cut into the band, and the rubies lie in a setting
  float height = crownHeight(flower);
  float cut = smoothstep(.03, .012, abs(height - .09)) + smoothstep(.03, .012, abs(height - .51));
  cut += smoothstep(.035, .01, abs(length(vec2(at.y * .46, height - .30)) - .145));
  return mix(gold * (1. - .72 * min(cut, 1.)), velvet * 1.6, crownRuby(flower, at));
}

// flower: as returned by wearFlower. at: along and across its part.
vec3 flowerColor(vec3 flower, vec2 at) {
  int kind = int(flower.x + .5);
  if (kind == CROWN) return crownColor(flower, at);
  vec3 heart = HEART_COLOR[kind];
  // the middle consists of many little florets
  if (flower.y > .75) return heart * (.8 + .3 * sin(at.x * 26.) * sin(at.y * 75.4)) * mix(1.1, .7, at.x * at.x);
  if (flower.y > .25) return vec3(.10, .19, .035);
  float mark = HEART[kind].z;
  float marked = mark > 0. ? smoothstep(mark, mark * .6, at.x) : smoothstep(1. + mark, 1. + mark * .6, at.x);
  float veins = 1. - .09 * smoothstep(.4, 1., sin(at.y * 15.)) * smoothstep(1., .6, at.x);
  vec3 petal = PETAL_COLOR[kind] * veins * mix(.72, 1., smoothstep(0., .45, at.x));
  return mix(petal, heart, marked * .9);
}`;

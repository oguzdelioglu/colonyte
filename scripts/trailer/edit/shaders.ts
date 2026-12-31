// The shaders of the editor.

export const COVER = `#version 300 es
in vec2 corner;
out vec2 at;
void main() {
  at = vec2(corner.x * .5 + .5, .5 - corner.y * .5);
  gl_Position = vec4(corner, 0., 1.);
}`;

/** One direction of a soft blur. */
export const BLUR = `#version 300 es
precision highp float;
in vec2 at;
out vec4 color;
uniform sampler2D picture;
uniform vec2 direction;
uniform float lod;
void main() {
  vec3 sum = vec3(0.);
  float weights = 0.;
  for (int i = -12; i <= 12; i++) {
    float weight = exp(-float(i * i) / 50.);
    sum += pow(textureLod(picture, at + direction * float(i), lod).rgb, vec3(2.2)) * weight;
    weights += weight;
  }
  color = vec4(pow(sum / weights, vec3(1. / 2.2)), 1.);
}`;

/** Grades one or two pictures and joins them. All places: 0..1 from the upper left corner. */
export const COMPOSE = `#version 300 es
precision highp float;
in vec2 at;
out vec4 color;

struct Look {
  vec4 view;  // zoom, shift to the right, shift down, turn
  vec4 grade; // exposure, contrast, saturation, warmth
  vec4 shade; // darkness from the top, the bottom, the left, and everywhere
  vec4 light; // vignette, glow, blur, brighter shadows
};
uniform sampler2D pictureA, pictureB, softA, softB;
uniform Look lookA, lookB;
uniform vec2 size;
uniform int transition;
uniform float progress;
uniform vec2 origin;
uniform vec4 flash;
uniform float seed;

const vec3 GRAY = vec3(.2126, .7152, .0722);
const vec3 HONEY = vec3(.96, .66, .16);

vec3 linear(vec3 c) { return pow(c, vec3(2.2)); }

/** Four samples per pixel, because the recordings are twice as fine. */
vec3 sharp(sampler2D picture, vec2 p, vec2 pixel) {
  vec2 o = pixel * .25;
  return (linear(textureLod(picture, p + o, 0.).rgb) + linear(textureLod(picture, p - o, 0.).rgb)
    + linear(textureLod(picture, p + vec2(o.x, -o.y), 0.).rgb) + linear(textureLod(picture, p + vec2(-o.x, o.y), 0.).rgb)) * .25;
}

vec3 seen(sampler2D picture, sampler2D soft, Look look, vec2 p, float finer) {
  float aspect = size.x / size.y;
  vec2 q = (p - .5) * vec2(aspect, 1.);
  float c = cos(look.view.w), s = sin(look.view.w);
  q = mat2(c, -s, s, c) * q / look.view.x;
  vec2 place = q / vec2(aspect, 1.) + .5 - look.view.yz;
  vec3 blurred = linear(texture(soft, place).rgb);
  vec3 light = mix(sharp(picture, place, finer / size / look.view.x), blurred, look.light.z);
  light *= look.grade.x * mix(vec3(1.), vec3(1.12, 1., .82), look.grade.w);
  light += blurred * blurred * look.light.y;
  vec3 tone = pow(light / (1. + max(vec3(0.), light - .82) * .8), vec3(1. / 2.2));
  tone += look.light.w * (1. - tone) * (1. - tone) * tone;
  tone = mix(tone, tone * tone * (3. - 2. * tone), look.grade.y);
  tone = mix(vec3(dot(tone, GRAY)), tone, look.grade.z);
  vec2 edge = (p - .5) * vec2(min(aspect, 1.6), 1.);
  float dark = 1. - look.light.x * smoothstep(.35, 1.05, length(edge) * 1.15);
  dark *= 1. - look.shade.x * (1. - smoothstep(0., .62, p.y));
  dark *= 1. - look.shade.y * smoothstep(.4, 1., p.y);
  dark *= 1. - look.shade.z * (1. - smoothstep(0., .66, p.x));
  dark *= 1. - look.shade.w;
  return clamp(tone * dark, 0., 1.);
}

/** Distance from the middle of a hexagon with the inner radius .5. */
float hexagon(vec2 p) { p = abs(p); return max(dot(p, vec2(.5, .8660254)), p.x); }

/** The hexagon of a comb around a point: the way from its middle, and the middle itself. */
vec4 cell(vec2 p) {
  const vec2 GAP = vec2(1., 1.7320508);
  vec2 a = floor(p / GAP + .5) * GAP;
  vec2 b = (floor(p / GAP) + .5) * GAP;
  return dot(p - a, p - a) < dot(p - b, p - b) ? vec4(p - a, a) : vec4(p - b, b);
}

float chance(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }

void main() {
  vec2 aspect = vec2(size.x / size.y, 1.);
  vec3 result;
  if (transition == 0) {
    result = seen(pictureA, softA, lookA, at, 1.);
  } else if (transition == 1) {
    // the cells of a comb open one after the other, starting at the origin
    float cells = size.x > size.y ? 9. : 13.;
    vec4 tile = cell((at - origin) * aspect * cells);
    float far = length(tile.zw) / cells / length(max(origin, 1. - origin) * aspect);
    float open = clamp(progress * 1.75 - far * .62 - chance(tile.zw) * .13, 0., 1.);
    open = 1. - pow(1. - open, 3.);
    float border = hexagon(tile.xy) - open * .54;
    float pixel = cells / size.y * 1.4;
    vec3 before = seen(pictureA, softA, lookA, at, 1.);
    vec3 after = seen(pictureB, softB, lookB, at, 1.);
    float rim = smoothstep(pixel, -pixel, abs(border) - .05 * (1. - open)) * step(.001, open) * step(open, .999);
    result = mix(mix(after, before, smoothstep(-pixel, pixel, border)), HONEY, rim);
  } else if (transition == 2) {
    // through the eye of an insect: every facet shows the next picture, until one of them fills the view
    float scale = pow(.045, 1. - progress * progress);
    float width = mix(1.02, 1.2 * aspect.x, smoothstep(.55, 1., progress));
    vec4 facet = cell((at - .5) * aspect / scale / width);
    vec2 inside = facet.xy * width / aspect;
    float border = hexagon(facet.xy);
    vec3 before = seen(pictureA, softA, lookA, at + inside * scale * .35 * smoothstep(0., .3, progress), 1.);
    vec3 after = seen(pictureB, softB, lookB, inside + .5, 1. / scale);
    float groove = smoothstep(.5, .4, border);
    float shine = 1. + .5 * smoothstep(.35, 0., length(facet.xy - vec2(-.16, -.2))) * (1. - progress);
    float round = mix(1., groove * shine, 1. - smoothstep(.8, 1., progress));
    result = mix(before, after * round, smoothstep(.08, .5, progress - .12 * length((at - .5) * aspect)));
  } else {
    result = mix(seen(pictureA, softA, lookA, at, 1.), seen(pictureB, softB, lookB, at, 1.), progress);
  }
  result = mix(result, flash.rgb, flash.a);
  // a little noise keeps soft gradients free of steps
  result += (chance(at * size + seed) - .5) / 255.;
  color = vec4(result, 1.);
}`;

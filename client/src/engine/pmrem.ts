// Atlas of the surroundings, blurred in advance for every roughness (layout of the PMREM of three.js r160, MIT).
import { bindTarget, drawVerts, gl, Program, type Target, target, type UniVal } from './gl.ts';
import { V3 } from './math.ts';

// ---- shaders ----

const DIRECTION = `
// Direction of the point q (0..1) on cube face f.
vec3 dirOf(vec2 q, int f) {
  q = 2. * q - 1.;
  if (f == 0) return vec3(1., q.y, q.x);
  if (f == 1) return vec3(-q.x, 1., -q.y);
  if (f == 2) return vec3(-q.x, q.y, 1.);
  if (f == 3) return vec3(-1., q.y, -q.x);
  if (f == 4) return vec3(-q.x, -1., q.y);
  return vec3(q.x, q.y, -1.);
}`;

/** GLSL that reads the atlas: `envRead(atlas, direction, roughness)`. */
export const ATLAS = `
// Reads the environment in direction d at a level of blur. Every level stores six cube faces.
vec3 cubeRead(sampler2D t, vec3 d, float mip) {
  vec3 a = abs(d);
  // face, and position on it
  float f;
  vec2 q;
  if (a.x > a.z ? a.x > a.y : false) {
    f = d.x > 0. ? 0. : 3.;
    q = vec2(d.x > 0. ? d.z : -d.z, d.y) / a.x;
  } else if (a.x <= a.z && a.z > a.y) {
    f = d.z > 0. ? 2. : 5.;
    q = vec2(d.z > 0. ? -d.x : d.x, d.y) / a.z;
  } else {
    f = d.y > 0. ? 1. : 4.;
    q = vec2(-d.x, d.y > 0. ? -d.z : d.z) / a.y;
  }
  // the blurriest levels all have the smallest size and lie next to each other
  float extraLevel = max(4. - mip, 0.);
  mip = max(mip, 4.);
  // size of a face in pixels
  float s = exp2(mip);
  q = .5 * (q + 1.) * (s - 2.) + 1.;
  if (f > 2.) {
    q.y += s;
    f -= 3.;
  }
  q.x += f * s + extraLevel * 48.;
  q.y += 4. * (256. - s);
  return textureLod(t, q / vec2(768., 1024.), 0.).rgb;
}

// Level of blur that belongs to a roughness.
float mipOf(float r) {
  if (r >= .8) return (1. - r) / .2 - 2.;
  if (r >= .4) return (.8 - r) * 3. / .4 - 1.;
  if (r >= .305) return (.4 - r) / .095 + 2.;
  if (r >= .21) return (.305 - r) / .095 + 3.;
  return -2. * log2(1.16 * r);
}

// Light from direction d at roughness r.
vec3 envRead(sampler2D t, vec3 d, float r) {
  float m = clamp(mipOf(r), -2., 8.);
  float i = floor(m);
  return mix(cubeRead(t, d, i), cubeRead(t, d, i + 1.), m - i);
}`;

/** Lays the six faces of the cube into the atlas; `edge` is the width of their border. */
const SKY_VERTEX = `
uniform float edge;
flat out int face;
out vec2 q;

void main() {
  int f = gl_VertexID / 6;
  int k = gl_VertexID % 6;
  // corner of the triangle; two triangles per face, three faces per row
  vec2 c = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5);
  face = f;
  q = mix(vec2(-edge), vec2(1. + edge), c);
  gl_Position = vec4((float(f % 3) + c.x) * 2. / 3. - 1., (f > 2 ? 0. : -1.) + c.y, 0., 1.);
}`;

const BLUR_VERTEX = `
${DIRECTION}
uniform float edge;
out vec3 d;

void main() {
  int f = gl_VertexID / 6;
  int k = gl_VertexID % 6;
  // the same corners as in SKY_VERTEX
  vec2 c = vec2(k == 1 || k == 2 || k == 4, k == 2 || k == 4 || k == 5);
  d = dirOf(mix(vec2(-edge), vec2(1. + edge), c), f);
  gl_Position = vec4((float(f % 3) + c.x) * 2. / 3. - 1., (f > 2 ? 0. : -1.) + c.y, 0., 1.);
}`;

const BLUR_FRAGMENT = `
${ATLAS}
in vec3 d;
out vec4 o;
uniform sampler2D t;
uniform int sampleCount;
// weights of a Gaussian bell; angle between two samples; level to read
uniform float weights[20], angleStep, mip;
uniform bool alongLatitude;
uniform vec3 pole;

// Environment in direction d, turned by the angle a about the axis e.
vec3 sampleAt(float a, vec3 e) {
  float c = cos(a);
  return cubeRead(t, d * c + cross(e, d) * sin(a) + e * dot(e, d) * (1. - c), mip);
}

void main() {
  // first pass: along the circles of latitude about the pole; second pass: along the meridians
  vec3 e = alongLatitude ? pole : cross(pole, d);
  if (all(equal(e, vec3(0.)))) e = vec3(d.z, 0., -d.x);
  e = normalize(e);
  vec3 c = weights[0] * sampleAt(0., e);
  for (int i = 1; i < 20; i++) {
    if (i >= sampleCount) break;
    float a = angleStep * float(i);
    c += weights[i] * (sampleAt(-a, e) + sampleAt(a, e));
  }
  o = vec4(c, 1.);
}`;

const skyFragment = (sky: string) => `
${DIRECTION}
flat in int face;
in vec2 q;
out vec4 o;
${sky}
void main() {
  o = vec4(sky(normalize(dirOf(q, face))), 1.);
}`;

// ---- layout of the atlas ----

const ATLAS_WIDTH = 768;
const ATLAS_HEIGHT = 1024;
/** 6 faces of 2 triangles */
const CUBE_VERTICES = 36;
const LEVELS = 11;
/** The sharpest level has faces of 2^8 pixels, the smallest ones of 2^4. */
const MAX_FACE_EXPONENT = 8;
const MIN_FACE_EXPONENT = 4;
/** Levels from here on all have the smallest size and only differ in blur. */
const FIRST_EXTRA_LEVEL = 5;
const EXTRA_SIGMAS = [0.125, 0.215, 0.35, 0.446, 0.526, 0.582];
const MAX_SAMPLES = 20;
/** Blur of the sharpest level, in radians. */
const FIRST_SIGMA = 0.01;

interface Level {
  /** edge of a cube face in pixels */
  size: number;
  /** blur in radians */
  sigma: number;
}

function sigmaOf(level: number, size: number): number {
  if (level >= FIRST_EXTRA_LEVEL) return EXTRA_SIGMAS[level - FIRST_EXTRA_LEVEL]!;
  return level === 0 ? 0 : 1 / size;
}

const LEVEL_TABLE: Level[] = Array.from({ length: LEVELS }, (_, level) => {
  const size = 2 ** Math.max(MIN_FACE_EXPONENT, MAX_FACE_EXPONENT - level);
  return { size, sigma: sigmaOf(level, size) };
});

const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;
const INVERSE_RATIO = 1 / GOLDEN_RATIO;
/** Corners of a dodecahedron: every level blurs about another axis, so that no pole becomes visible. */
const POLES = [
  new V3(1, 1, 1),
  new V3(-1, 1, 1),
  new V3(1, 1, -1),
  new V3(-1, 1, -1),
  new V3(0, GOLDEN_RATIO, INVERSE_RATIO),
  new V3(0, GOLDEN_RATIO, -INVERSE_RATIO),
  new V3(INVERSE_RATIO, 0, GOLDEN_RATIO),
  new V3(-INVERSE_RATIO, 0, GOLDEN_RATIO),
  new V3(GOLDEN_RATIO, INVERSE_RATIO, 0),
  new V3(-GOLDEN_RATIO, INVERSE_RATIO, 0),
];

/** Gaussian weights whose mirrored sum is 1. `spread`: standard deviation counted in samples. */
function gaussianWeights(sampleCount: number, spread: number): number[] {
  const weights: number[] = [];
  let total = 0;
  for (let i = 0; i < MAX_SAMPLES; i++) {
    const x = i / spread;
    const weight = Math.exp((-x * x) / 2);
    weights.push(weight);
    if (i === 0) total += weight;
    else if (i < sampleCount) total += 2 * weight;
  }
  return weights.map((weight) => weight / total);
}

let blurProgram: Program | null = null;
const getBlurProgram = () => {
  blurProgram ??= new Program('pmrem-blur', BLUR_VERTEX, BLUR_FRAGMENT);
  return blurProgram;
};

const createAtlas = () => target(ATLAS_WIDTH, ATLAS_HEIGHT, { filter: 'linear' });

/** Reflection atlas of a sky, given as the GLSL function `vec3 sky(vec3 d)`. Baking can be spread over 11 steps. */
export class EnvMap {
  private skyProgram: Program;
  /** the atlas in progress, a second one for the first half of a blur, and the finished one */
  private work: Target;
  private scratch: Target;
  private front: Target;
  private step = 0;

  constructor(sky: string) {
    this.skyProgram = new Program('pmrem-sky', SKY_VERTEX, skyFragment(sky));
    this.work = createAtlas();
    this.scratch = createAtlas();
    this.front = createAtlas();
  }

  /** The finished atlas. */
  get tex() {
    return this.front.tex;
  }

  /** Bakes the whole atlas at once. */
  bake(uniforms: Record<string, UniVal> = {}) {
    this.step = 0;
    let isDone = false;
    while (!isDone) isDone = this.advance(uniforms);
  }

  /** Does one step. Returns true when the atlas is complete; from then on `tex` is the new one. */
  advance(uniforms: Record<string, UniVal> = {}): boolean {
    gl.disable(gl.DEPTH_TEST);
    gl.disable(gl.CULL_FACE);
    gl.disable(gl.BLEND);
    if (this.step === 0) this.drawSky(uniforms);
    else this.blurFromPrevious(this.step);
    this.step++;
    if (this.step < LEVELS) return false;
    this.step = 0;
    const finished = this.work;
    this.work = this.front;
    this.front = finished;
    return true;
  }

  private drawSky(uniforms: Record<string, UniVal>) {
    const faceSize = LEVEL_TABLE[0]!.size;
    bindTarget(this.work, 0, 0, 3 * faceSize, 2 * faceSize);
    this.skyProgram.set({ edge: 0, ...uniforms });
    drawVerts(CUBE_VERTICES);
    this.blur(0, 0, FIRST_SIGMA, new V3(0, 1, 0));
  }

  private blurFromPrevious(level: number) {
    const sigma = Math.sqrt(LEVEL_TABLE[level]!.sigma ** 2 - LEVEL_TABLE[level - 1]!.sigma ** 2);
    this.blur(level - 1, level, sigma, POLES[(level - 1) % POLES.length]!);
  }

  /** Blurs level `from` into level `to`: first along the latitudes, then along the meridians. */
  private blur(from: number, to: number, sigma: number, pole: V3) {
    this.blurOneWay(this.work, this.scratch, from, to, sigma, true, pole);
    this.blurOneWay(this.scratch, this.work, to, to, sigma, false, pole);
  }

  private blurOneWay(
    source: Target,
    destination: Target,
    from: number,
    to: number,
    sigma: number,
    alongLatitude: boolean,
    pole: V3,
  ) {
    const pixels = LEVEL_TABLE[from]!.size - 1;
    const angleStep = Math.PI / (2 * pixels);
    const spread = sigma / angleStep;
    const sampleCount = 1 + Math.floor(3 * spread);
    const weights = gaussianWeights(sampleCount, spread);
    const size = LEVEL_TABLE[to]!.size;
    const extraLevel = Math.max(0, to - (FIRST_EXTRA_LEVEL - 1));
    bindTarget(destination, 3 * size * extraLevel, 4 * (LEVEL_TABLE[0]!.size - size), 3 * size, 2 * size);
    getBlurProgram().set({
      t: source.tex,
      sampleCount,
      weights,
      angleStep,
      mip: MAX_FACE_EXPONENT - from,
      alongLatitude,
      pole,
      edge: 1 / (size - 2),
    });
    drawVerts(CUBE_VERTICES);
  }
}

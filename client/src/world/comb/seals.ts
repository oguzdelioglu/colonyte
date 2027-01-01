// The corners of the families on the comb: a seal of wax in the colour of the family, and around it the cells that its
// level has lit. They lie on the comb like a film, so that the bees, which are drawn before, stand on it.
import { cornerCell, litCells, rimFor } from '../../../../shared/family.ts';
import { COMB, type World } from '../../../../shared/world.ts';
import { drawVerts, gl, Program, texture, type UniVal } from '../../engine/gl.ts';
import { ENV, NOISE, PBR } from '../../engine/light.ts';
import { clamp, damp } from '../../engine/math.ts';
import type { Camera } from '../../engine/pipeline.ts';
import { beeShade } from './shader.ts';

/** What hangs in a corner of the comb, see `cornerCell`. */
export interface CornerMark {
  corner: number;
  /** Position in `EMBLEMS`. */
  emblem: number;
  /** In linear space. */
  color: readonly [number, number, number];
  level: number;
}

/** How the emblems lie in their picture: one byte for each pixel, 255 inside of the emblem. */
export const EMBLEM_TILES = {
  columns: 4,
  rows: 3,
  /** Pixels of a tile, and those around the emblem that stay empty. */
  size: 128,
  margin: 12,
} as const;

/** Half the side of the square that is drawn for a corner (cm), and how far it is in front of the comb. */
const HALF = 2.45;
const LIFT = 0.03;
/** A corner is drawn up to this distance (cm), and fades from the first one on. */
const FADES_FROM = 70;
const VISIBLE_UNTIL = 95;
/** The seal makes way for a cell that is needed and nearer than this to its middle (cm). This much of it stays. */
const WAY_RADIUS = 1.9;
const MAKES_WAY = 0.12;

const VERTEX = `
uniform vec4 uAt; // middle of the corner relative to the camera, and the direction that the comb faces on the x axis
out vec2 vQ; // cm to the right and up, as somebody in front of the comb sees them
out vec3 vP;

void main() {
  vQ = (vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.) * ${HALF.toFixed(2)};
  vP = uAt.xyz + vec3(uAt.w * ${LIFT.toFixed(3)}, vQ.y, -uAt.w * vQ.x);
  gl_Position = uVP * vec4(vP, 1.);
}`;

/** The seal has the measures of its drawing in `ui/family/seal.ts`, in a square of 64. */
const fragment = (beeCount: number) => `
in vec2 vQ;
in vec3 vP;
out vec4 o;
uniform vec4 uAt;
uniform vec4 uMark; // emblem, number of lit cells, rim, and how much of the seal is to be seen
uniform vec3 uTint;
uniform vec2 uShow; // visibility of the whole corner, and a clock
uniform sampler2D uEmblems, uNoise;
${NOISE}
${PBR}
${ENV}
${beeShade(beeCount)}
const float CW = ${COMB.cell.toFixed(1)},
  RH = ${COMB.row.toFixed(4)},
  UNIT = .031, // cm of one unit of the drawing
  LOBE = .5235988;

// Distance from the outline of the wax into it: twelve lobes around a disc.
float outline(vec2 p) {
  float k = (floor(atan(p.x, p.y) / LOBE) + .5) * LOBE;
  return max(7.6 - length(p - 21.58 * vec2(sin(k), cos(k))), 24. - length(p));
}

// The emblem at p, 0..1. blur: levels of detail that are left out
float emblem(vec2 p, float blur) {
  vec2 t = p * ${((EMBLEM_TILES.size - 2 * EMBLEM_TILES.margin) / EMBLEM_TILES.size / (24 * 1.28)).toFixed(5)} * vec2(1., -1.) + .5,
    tile = vec2(mod(uMark.x, ${EMBLEM_TILES.columns}.), floor(uMark.x / ${EMBLEM_TILES.columns}.));
  return texture(uEmblems, (tile + clamp(t, .01, .99)) / vec2(${EMBLEM_TILES.columns}., ${EMBLEM_TILES.rows}.), blur).r;
}

// Height of the wax: round at its edge, with a dip in the middle into which the emblem is pressed.
float relief(vec2 p) {
  float s = clamp(outline(p) / 5., 0., 1.);
  return 2.7 * s * (2. - s) - 1.3 * smoothstep(22.4, 19., length(p)) - 1.5 * emblem(p, 1.);
}

// The cell of the comb at q: xy its middle, z how far its wall is away.
vec3 cellAt(vec2 q) {
  vec3 cell = vec3(0., 0., -9.);
  float low = floor(q.y / RH);
  for (int k = 0; k < 2; k++) {
    float r = low + float(k),
      shift = mod(r, 2.) * .5;
    vec2 m = vec2((round(q.x / CW - shift) + shift) * CW, r * RH),
      d = abs(q - m);
    float e = CW * .5 - max(d.x, d.x * .5 + d.y * .8660254);
    if (e > cell.z) cell = vec3(m, e);
  }
  return cell;
}

// Before how many others the cell with this middle is lit: clockwise from the top, first the inner ring. -1: never.
float orderOf(vec2 m) {
  float up = abs(m.y) / RH,
    ring = floor(max(up, abs(m.x) / CW + up * .5) + .5),
    turn = fract(atan(m.x, m.y) / 6.2831853 + 1.);
  if (ring == 2.) return mod(floor(turn * 12. + .5), 12.);
  return ring == 3. ? 12. + floor(turn * 18.) : -1.;
}

void main() {
  vec3 V = -normalize(vP),
    Ng = vec3(uAt.w, 0., 0.);
  float shade = beeShade(vP, Ng);
  o = vec4(0.);

  // the lit cells: their walls glow, and a little light falls into them
  vec3 cell = cellAt(vQ);
  float order = orderOf(cell.xy);
  if (order >= 0. && order < uMark.y) {
    float soft = fwidth(cell.z),
      wall = smoothstep(.125 + soft, .02, abs(cell.z - .03)),
      breath = .88 + .12 * sin(uShow.y * 1.1 + order * .7),
      newest = order > uMark.y - 1.5 ? 1.35 : 1.,
      there = mix(.35, 1., uMark.w),
      g = (wall + .22 * smoothstep(0., .3, cell.z)) * there;
    // it covers the wax, so that its colour does not mix with the yellow
    o = vec4(uTint * g * breath * newest * .78 * mix(shade, 1., .4), clamp(g * .92, 0., .92));
  }

  vec2 p = vQ / UNIT;
  float e = outline(p),
    soft = max(fwidth(p.x), fwidth(p.y)) * .7,
    cover = smoothstep(-soft, soft, e) * uMark.w;
  if (uMark.z > 3.5) o.rgb += vec3(1., .66, .18) * exp(min(e, 0.) / 3.6) * step(e, 1.) * .75 * uMark.w;
  // the shadow of the seal on the comb
  float dark = .6 * exp(min(e + .5, 0.) / 2.6) * uMark.w * (uMark.z > 3.5 ? .4 : 1.);
  o = vec4(o.rgb * (1. - dark), dark + o.a * (1. - dark));

  if (cover > 0.) {
    float r = length(p),
      st = max(.4, soft),
      h = relief(p);
    vec3 n = normalize(vec3(h - relief(p + vec2(st, 0.)), h - relief(p + vec2(0., st)), st)),
      noise = texture(uNoise, vQ * .31).rgb;
    n = normalize(n + vec3(noise.rg - .5, 0.) * .22);
    // the wax, darker in the dip and where it ends
    float inner = smoothstep(21.6, 20.2, r),
      mark = emblem(p, -.5) * inner,
      ro = .36;
    vec3 al = uTint * (.86 + .28 * noise.b) * mix(1., .70, inner) * mix(.45, 1., smoothstep(0., 1.8, e));
    al = mix(al, vec3(.026, .010, .002), .92 * mark);
    // a leaf on every lobe; from silver on they shine, and so do the edges
    vec3 rim = uMark.z > 2.5 ? vec3(1., .66, .18) : vec3(.80, .86, .90);
    float k = (floor(atan(p.x, p.y) / LOBE) + .5) * LOBE,
      metal = 0.;
    vec2 leaf = mat2(cos(k), sin(k), -sin(k), cos(k)) * p - vec2(0., 26.15);
    float y = leaf.y / 3.1,
      onLeaf = smoothstep(soft, -soft, abs(leaf.x) - 1.5 * (1. - y * y)) * step(abs(y), 1.) * step(.5, uMark.z);
    if (uMark.z > 1.5)
      metal = max(onLeaf, max(smoothstep(1.5 + soft, 1.5 - soft, e), smoothstep(.9 + soft, .9 - soft, abs(r - 21.))));
    else al = mix(al, uTint * .22, onLeaf * .9);
    al = mix(al, rim * .30, metal);

    vec3 N = vec3(n.z * uAt.w, n.y, -n.x * uAt.w);
    vec2 dg = dfg(N, V, ro);
    vec3 c = al * envAt(N, 1., 1.) * shade * 1.12
      + envAt(reflect(-V, N), ro, 1.) * mix(vec3(.04 * dg.x + dg.y), rim * .85, metal) * mix(shade, 1., .25)
      // wax lets light through: the colour stays true in the amber of the hive
      + al * (.34 + .10 * n.y) * mix(shade, 1., .5);
    o = vec4(c, 1.) * cover + o * (1. - cover);
  }
  o *= uShow.x;
}`;

export class CornerSeals {
  /** One for each corner that a family has. */
  marks: readonly CornerMark[] = [];
  private readonly world: World;
  private readonly program: Program;
  private emblems: WebGLTexture | null = null;
  /** How much of the seal in each corner is to be seen. */
  private readonly seen = new Map<number, number>();
  private clock = 0;

  constructor(world: World, beeCount: number) {
    this.world = world;
    this.program = new Program('seal', VERTEX, fragment(beeCount));
  }

  /** The picture of all emblems, see `EMBLEM_TILES`. */
  setEmblems(pixels: Uint8Array) {
    const { columns, rows, size } = EMBLEM_TILES;
    this.emblems = texture(columns * size, rows * size, pixels, { fmt: gl.R8, filter: 'mip' });
  }

  /** neededCells: those that the player works on or looks for, or -1. bees: contact shadows, as for the comb. */
  draw(cam: Camera, u: Record<string, UniVal>, bees: Float32Array, neededCells: readonly number[], dt: number) {
    if (!this.emblems || !this.marks.length) return;
    this.clock += dt;
    const { pos } = cam;
    const needed = neededCells.filter((cell) => cell >= 0).map((cell) => this.world.cell(cell));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    for (const { corner, emblem, color, level } of this.marks) {
      const middle = this.world.cell(cornerCell(corner));
      const [x, y, z] = [middle[0]! - pos.x, middle[1]! - pos.y, middle[2]! - pos.z];
      const facing = middle[3]!;
      const distance = Math.hypot(x, y, z);
      const seen = this.makeWay(corner, middle, needed, dt);
      // the other side of the comb hides it, or it is too far away
      if (x * facing >= 0 || distance > VISIBLE_UNTIL || !cam.sees(x, y, z, HALF * 1.5)) continue;
      this.program.set({
        uAt: [x, y, z, facing],
        uMark: [emblem, litCells(level), rimFor(level), seen],
        uTint: color,
        uShow: [clamp((VISIBLE_UNTIL - distance) / (VISIBLE_UNTIL - FADES_FROM)), this.clock],
        uEmblems: this.emblems,
        uNoise: u.uNoise,
        uEnv: u.uEnv,
        uEnvHive: u.uEnvHive,
        uBlob: bees,
      });
      drawVerts(4, 0, gl.TRIANGLE_STRIP);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }

  /** How much of a seal is to be seen now: it fades while the player needs one of the cells below it. */
  private makeWay(corner: number, middle: number[], needed: number[][], dt: number): number {
    const isInTheWay = needed.some(
      ([x, y, z]) => Math.hypot(x! - middle[0]!, y! - middle[1]!, z! - middle[2]!) < WAY_RADIUS,
    );
    const wanted = isInTheWay ? MAKES_WAY : 1;
    const last = this.seen.get(corner) ?? wanted;
    const seen = last + (wanted - last) * damp(6, dt);
    this.seen.set(corner, seen);
    return seen;
  }
}

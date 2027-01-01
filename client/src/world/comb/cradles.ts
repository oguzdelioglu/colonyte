// The cells in which young queens grow up. They are too long for the comb and hang out of it like acorns of wax: a cup at
// first, longer with every day, and closed at the end.
import { Cell, cellLevel, cellType } from '../../../../shared/comb.ts';
import type { World } from '../../../../shared/world.ts';
import { drawMesh, gl, type Mesh, mesh, Program, type UniVal } from '../../engine/gl.ts';
import { ENV, NOISE, PBR } from '../../engine/light.ts';
import type { Camera } from '../../engine/pipeline.ts';

/** A cell in which a young queen lives. */
interface Cradle {
  cell: number;
  /** 0..1 */
  growth: number;
}

/** Points around the cell, and along it: up to where its tip begins (share of the length), and on the tip. */
const SIDES = 22;
const WALL_ROWS = 11;
const TIP_ROWS = 7;
const TIP_FROM = 0.78;
/** Level of a cell whose queen is about to hatch. */
const GROWN = 15;
/** Drawn up to this distance (cm); radius of the sphere around a cell, and of its shadow on the comb. */
const VISIBLE_UNTIL = 95;
const REACH = 2;
const SHADOW_RADIUS = 0.62;
/** Where the shadow falls from: in front of the comb, and below the cell (cm). */
const SHADOW_FROM = { out: 0.45, down: 0.5 } as const;
/** How brightly a cell glows that is the target of the work, or one of several that would do. */
const GLOW = { target: 1, wanted: 0.45 } as const;

const VERTEX = `
layout(location = 0) in vec2 aG; // share of the length, and of the way around
uniform vec4 uAt; // middle of the cell relative to the camera, and the direction that the comb faces on the x axis
uniform vec4 uCell; // growth, random value, glow, clock
out vec3 vP, vN;
out vec2 vG;
out float vLen;
const float BEND = .52, MOST = 1.38;

float girth(float s) {
  float tip = clamp((s - ${TIP_FROM}) / ${(1 - TIP_FROM).toFixed(2)}, 0., 1.),
    belly = .34 + .055 * sin(s * 5.2 - .5) + .17 * exp(-s * 11.);
  return belly * mix(.92, 1.08, uCell.y) * sqrt(max(1. - tip * tip, 0.));
}

// How far the cell is bent at a point: out of the comb first, then down by its weight.
float bend(float s) {
  return min(s * vLen / BEND, MOST);
}

vec3 wall(float s, float a) {
  float turn = bend(s),
    r = girth(s);
  vec2 along = vec2(cos(turn), sin(turn)),
    at = vec2(sin(turn), 1. - cos(turn)) * BEND + along * max(s * vLen - BEND * MOST, 0.)
      + vec2(along.y, -along.x) * sin(a) * r;
  return vec3((at.x - .07) * uAt.w, -at.y, cos(a) * r);
}

void main() {
  vLen = mix(.52, 1.75, smoothstep(0., .9, uCell.x));
  float a = aG.y * 6.2831853,
    s = aG.x;
  vec3 p = wall(s, a),
    across = wall(s, a + .02) - wall(s, a - .02),
    along = wall(min(s + .01, 1.), a) - wall(max(s - .01, 0.), a);
  float turn = bend(s);
  // the end of the tip looks the way that the cell points
  vN = s > .999 ? vec3(cos(turn) * uAt.w, -sin(turn), 0.) : normalize(cross(along, across)) * uAt.w;
  vG = aG;
  vP = uAt.xyz + p;
  gl_Position = uVP * vec4(vP, 1.);
}`;

const FRAGMENT = `
in vec3 vP, vN;
in vec2 vG;
in float vLen;
out vec4 o;
uniform vec4 uCell;
uniform sampler2D uNoise;
${NOISE}
${PBR}
${ENV}
// Height of the wax: the bees knead it with pits, like the shell of a peanut.
float relief(vec2 q) {
  q += (texture(uNoise, q * .07 + uCell.y).rg - .5) * .7;
  float row = floor(q.y);
  q.x += mod(row, 2.) * .5;
  float d = length((fract(q) - .5) * vec2(1., .9));
  return smoothstep(.12, .52, d);
}

vec3 bent(vec3 N, vec3 p, float h, float k) {
  vec3 sx = dFdx(p), sy = dFdy(p), r1 = cross(sy, N), r2 = cross(N, sx);
  float d = dot(sx, r1);
  return normalize(abs(d) * N - sign(d) * (dFdx(h) * k * r1 + dFdy(h) * k * r2));
}

void main() {
  vec3 V = -normalize(vP),
    N = normalize(vN);
  if (dot(N, V) < -.2) N = -N;
  vec2 q = vec2(vG.y * 8., vG.x * vLen * 4.4);
  vec3 n = texture(uNoise, q * .33 + uCell.y).rgb;
  float far = smoothstep(14., 60., length(vP)),
    h = mix(relief(q), .62, max(far, smoothstep(.86, .97, vG.x)));
  N = bent(N, vP, h * .075 + n.r * .014, 1. - far);
  // new wax is light, the wall near the comb is as dark as the comb
  vec3 al = mix(vec3(.330, .165, .055), vec3(.520, .305, .112), smoothstep(0., .6, vG.x)) * (.84 + .22 * h) * (.80 + .36 * n.g);
  float ro = .52, ao = mix(.42, .94, smoothstep(0., .32, vG.x)) * (.78 + .22 * h), glow = .05;
  // as long as she is fed the cell is open below: royal jelly shines in it
  float open = smoothstep(.96, .88, uCell.x),
    mouth = smoothstep(.945, .965, vG.x) * open,
    lip = smoothstep(.90, .94, vG.x) * (1. - mouth) * open;
  al = mix(al, vec3(.78, .56, .27), lip * .7);
  al = mix(al, mix(vec3(.07, .035, .012), vec3(.80, .78, .70), smoothstep(.975, .99, vG.x)), mouth);
  ro = mix(ro, .12, mouth);
  float beat = .5 + .5 * sin(uCell.w * 4.2);
  glow += uCell.z * (.35 + .9 * beat) * (.35 + .65 * h);
  al = mix(al, vec3(1., .72, .2), uCell.z * .45);
  vec2 dg = dfg(N, V, ro);
  vec3 c = al * envAt(N, 1., 1.) * ao * 1.12
    + envAt(reflect(-V, N), ro, 1.) * (.04 * dg.x + dg.y) * mix(ao, 1., .25)
    + al * vec3(1., .55, .22) * glow * 1.1
    + al * vec3(.15, .075, .025) * ao;
  o = vec4(c, 1.);
}`;

/** A grid over length and girth, both from 0 to 1. The rows of the tip lie so that it gets round. */
function wallMesh(): Mesh {
  const lengths: number[] = [];
  for (let row = 0; row < WALL_ROWS; row++) lengths.push((row / WALL_ROWS) * TIP_FROM);
  for (let row = 0; row <= TIP_ROWS; row++)
    lengths.push(TIP_FROM + (1 - TIP_FROM) * Math.sin(((row / TIP_ROWS) * Math.PI) / 2));
  const grid = lengths.flatMap((length) => Array.from({ length: SIDES + 1 }, (_, side) => [length, side / SIDES]));
  const indexes: number[] = [];
  for (let row = 0; row < lengths.length - 1; row++)
    for (let side = 0; side < SIDES; side++) {
      const first = row * (SIDES + 1) + side;
      const next = first + SIDES + 1;
      indexes.push(first, next, first + 1, first + 1, next, next + 1);
    }
  return mesh({ 0: { data: new Float32Array(grid.flat()), size: 2 } }, indexes);
}

export class Cradles {
  private readonly world: World;
  private readonly program = new Program('cradle', VERTEX, FRAGMENT);
  private readonly mesh = wallMesh();
  private cradles: Cradle[] = [];

  constructor(world: World) {
    this.world = world;
  }

  /** Looks for the young queens when the cells have changed. */
  read(cells: Uint8Array) {
    this.cradles = [];
    for (let cell = 0; cell < cells.length; cell++) {
      const content = cells[cell]!;
      if (cellType(content) === Cell.queen) this.cradles.push({ cell, growth: cellLevel(content) / GROWN });
    }
  }

  /** The shadows that they cast on the comb, in the form of those of the bees: place relative to the camera, and radius. */
  shadows({ pos }: Camera): number[] {
    return this.cradles.flatMap(({ cell }) => {
      const [x, y, z, facing] = this.world.cell(cell) as [number, number, number, number];
      const from = [x + facing * SHADOW_FROM.out - pos.x, y - SHADOW_FROM.down - pos.y, z - pos.z] as const;
      return Math.hypot(...from) < VISIBLE_UNTIL ? [...from, SHADOW_RADIUS] : [];
    });
  }

  /** target: the cell that the player works on or is led to. isWanted: whether all of them would do. */
  draw(cam: Camera, u: Record<string, UniVal>, clock: number, targets: readonly number[], isWanted: boolean) {
    const { pos } = cam;
    for (const { cell, growth } of this.cradles) {
      const [cellX, cellY, cellZ, facing] = this.world.cell(cell) as [number, number, number, number];
      const [x, y, z] = [cellX - pos.x, cellY - pos.y, cellZ - pos.z];
      // behind the comb it cannot be seen
      const isHidden = x * facing > REACH || Math.hypot(x, y, z) > VISIBLE_UNTIL || !cam.sees(x, y, z, REACH);
      if (isHidden) continue;
      const wanted = isWanted ? GLOW.wanted : 0;
      this.program.set({
        uAt: [x, y, z, facing],
        uCell: [growth, (cell * 0.6180339) % 1, targets.includes(cell) ? GLOW.target : wanted, clock],
        uNoise: u.uNoise,
        uEnv: u.uEnv,
        uEnvHive: u.uEnvHive,
      });
      gl.disable(gl.CULL_FACE);
      drawMesh(this.mesh);
    }
  }
}

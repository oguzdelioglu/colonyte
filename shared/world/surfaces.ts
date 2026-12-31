// What the world is made of: solid bodies described by signed distances. Bees can walk on every one of them.

/** Material of a surface. */
export const Surface = {
  ground: 0,
  flower: 1,
  stone: 2,
  wood: 3,
  oak: 4,
  hive: 5,
  comb: 6,
  shroom: 7,
  pot: 8,
  lily: 9,
  nest: 10,
  paper: 11,
  fungus: 12,
} as const;
export type Surface = (typeof Surface)[keyof typeof Surface];

/** Distance that is farther than any surface. */
export const FAR = 1e9;

/** Result of a query for the nearest surface. It is reused by its owner, so that queries do not allocate. */
export class Hit {
  /** Signed distance: negative inside the body. */
  d = FAR;
  /** Normal of the surface. */
  nx = 0;
  ny = 1;
  nz = 0;
  /** Number of the body, -1 for the terrain. */
  prim = -1;
  /** Material, see `Surf`. */
  tag: number = Surface.ground;
  /** Meaning depends on the material, for example the number of the flower or of the comb. */
  ref = -1;
  copy(other: Hit) {
    this.d = other.d;
    this.nx = other.nx;
    this.ny = other.ny;
    this.nz = other.nz;
    this.prim = other.prim;
    this.tag = other.tag;
    this.ref = other.ref;
    return this;
  }
}

/** Writes the signed distance and the normal at a point into `out`. */
export type DistanceFunction = (x: number, y: number, z: number, out: Hit) => void;

/** Measures for the renderer. `type` says which ones there are. */
// biome-ignore lint/suspicious/noExplicitAny: every type has measures of its own, and the readers select by `type`
export type DrawMeasures = { type: string } & Record<string, any>;

/** A solid body. */
export interface Prim {
  id: number;
  tag: number;
  ref: number;
  /** Box around the body. */
  x0: number;
  x1: number;
  y0: number;
  y1: number;
  z0: number;
  z1: number;
  distance: DistanceFunction;
  draw?: DrawMeasures;
  /** Number of the flower that this body belongs to, when `ref` does not say it. */
  flower?: number;
  /** A flower out of season: it does not exist for queries. */
  off?: boolean;
}
export type NewPrim = Omit<Prim, 'id'>;

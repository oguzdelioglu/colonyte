// Types of the generated animals. Axes of a body: +x forwards, +y up, +z to the right.

export type Point = [number, number, number];
export type RGB = [number, number, number];

/** Linear colour and roughness (0 smooth … 1 rough). */
export type Paint = [number, number, number, number];

/** Part of a body: a ball, a capsule from `a` to `b` with a changing radius, or an ellipsoid. */
export interface Blob {
  /** bone that moves the part */
  bone: number;
  a: Point;
  b?: Point;
  /** radius at `a` and at `b` */
  ra: number;
  rb?: number;
  /** radii of an ellipsoid around `a`; it replaces the other radii */
  e?: Point;
  /** how softly the part blends with the ones before it */
  k?: number;
}

/** Mesh with bones. */
export interface Skin {
  pos: Float32Array;
  nrm: Float32Array;
  /** `Paint` per vertex */
  col: Float32Array;
  /** per vertex: two bones, weight of the first one (255 = all), unused */
  bone: Uint8Array;
  index: Uint32Array;
}

export interface Rig {
  /** point around which each bone turns; legs have none, because they are placed directly */
  pivot: Point[];
  parent: number[];
}

/** Leg of three segments. */
export interface Leg {
  hip: Point;
  /** direction in which the leg points when at rest: angle around y, 0 is forwards */
  dir: number;
  /** lengths of the segments: thigh, shin, foot */
  len: Point;
}

export interface Model {
  skin: Skin;
  rig: Rig;
}

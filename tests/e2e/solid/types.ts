// What the check of the solid surfaces passes between the test and the page.

export type Point = [x: number, y: number, z: number];

/** A place to look from and a direction to look in. */
export interface View {
  from: Point;
  to: Point;
}

/** A view in which what is seen is compared with what is hit, up to a distance. */
export interface SurfaceView extends View {
  /** Kind of body, or area of the world. The results are counted by it. */
  type: string;
  maxDistance: number;
}

/** A point of the picture where the visible and the solid surface are far apart. */
export interface Discrepancy extends View {
  /** Positive: something invisible is in the way. Negative: a visible body can be flown through. */
  error: number;
  visibleDistance: number;
  solidDistance: number;
  /** The body that was hit. */
  body: string;
}

export interface SurfaceResult {
  type: string;
  views: number;
  samples: number;
  medianError: number;
  /** 90 % of the errors are smaller. */
  highError: number;
  /** Share of the samples with a discrepancy. */
  discrepancyShare: number;
  /** A few discrepancies, the worst one first. */
  examples: Discrepancy[];
}

/** A view that changes when nothing is culled: a visible body was left out. */
export interface CullingMistake extends View {
  changedPixels: number;
}

// Small helpers for all parts of a body.
import { Color, V3 } from '../../engine/math.ts';

/** A position on the left side of the body; the right side has the opposite z. */
export type Point = readonly [x: number, y: number, z: number];
/** 1: left, -1: right */
export type Side = 1 | -1;
export const SIDES: readonly Side[] = [1, -1];

export const hex = (srgb: number) => new Color(srgb);

/** Mirrors the points for the right side. */
export const sided = (points: readonly Point[], side: Side): V3[] => points.map(([x, y, z]) => new V3(x, y, z * side));

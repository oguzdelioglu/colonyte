// What all parts of the honey bee share: materials, colours of the hairs and places of head and abdomen.
import { V3 } from '../../engine/math.ts';
import { Builder } from '../builder.ts';
import { hex } from '../parts/shape.ts';

const addMaterials = (B: Builder) => ({
  thorax: B.material(0.5, 0.55, 0.28, 0.8, 1.2, 0),
  abdomen: B.material(0.48, 0.4, 0.34, 0.8, 0.8, 0),
  waist: B.material(0.42, 0.55, 0.28, 0.8, 1.2, 0),
  head: B.material(0.46, 0.55, 0.28, 0.8, 1.2, 0),
  eye: B.material(0.34, 0.35, 0.22, 0.75, 5, 1),
  /** smooth and shiny: ocelli and sting */
  gloss: B.material(0.08, 1, 0.28, 0.8, 0, 0),
  leg: B.material(0.38, 0.7, 0.28, 0.8, 1.2, 0),
  antenna: B.material(0.6, 0.2, 0.28, 0.8, 1.2, 0),
  pollen: B.material(0.92, 0, 0, 1, 3, 0),
});

export interface BeeBody {
  B: Builder;
  materials: ReturnType<typeof addMaterials>;
  /** The queen has a longer abdomen, a barer back and amber colours. */
  queen: boolean;
}

export function startBody(detail: number, hairScale: number, queen: boolean): BeeBody {
  const B = new Builder(detail, hairScale);
  return { B, materials: addMaterials(B), queen };
}

/** Position of the head and of the waist in body space. */
export const HEAD = new V3(-0.8, -0.07, 0);
export const WAIST = new V3(0.56, -0.1, 0);

/** Colours of the hairs. */
export const GOLD = [hex(0x80552a), hex(0x967040), hex(0x5e3d1c), hex(0xa98a58)];
export const PALE = [hex(0xb39a6a), hex(0xa1834e), hex(0xc4b083)];
export const DARK = [hex(0x1a100a), hex(0x2c1a0c)];

// What all parts of the hornet share: materials, colours and places of head and abdomen.
import { V3 } from '../../engine/math.ts';
import { Builder } from '../builder.ts';
import { hex } from '../parts/shape.ts';

const addMaterials = (B: Builder) => ({
  thorax: B.material(0.5, 0.45, 0.3, 0.8, 0.45, 0),
  abdomen: B.material(0.4, 0.6, 0.24, 0.8, 0.22, 0),
  waist: B.material(0.4, 0.7, 0.24, 0.85, 0.6, 0),
  head: B.material(0.46, 0.5, 0.26, 0.8, 0.4, 0),
  eye: B.material(0.3, 0.5, 0.18, 0.8, 4, 1),
  /** smooth and shiny: ocelli and sting */
  gloss: B.material(0.08, 1, 0.24, 0.85, 0, 0),
  leg: B.material(0.36, 0.75, 0.24, 0.85, 0.5, 0),
  antenna: B.material(0.55, 0.3, 0.28, 0.85, 0.6, 0),
});

export interface HornetBody {
  B: Builder;
  materials: ReturnType<typeof addMaterials>;
}

export function startBody(detail: number, hairScale: number): HornetBody {
  const B = new Builder(detail, hairScale);
  return { B, materials: addMaterials(B) };
}

/** Position of the head and of the start of the abdomen in body space. */
export const HEAD = new V3(-0.93, -0.06, 0);
export const ABDOMEN = new V3(0.86, -0.12, 0);

export const RUST = 0x561a0a;
export const DARK_RUST = 0x230702;
export const YELLOW = 0xe89c14;
export const DARK_YELLOW = 0xa85e0a;
export const BLACK = 0x0c0302;

/** Colours of the hairs. */
export const RUST_HAIRS = [hex(0x8a4a22), hex(0x6b3214), hex(0xa8662e)];
export const GOLD_HAIRS = [hex(0xb98a3c), hex(0xd0a552)];

// Packs positions, directions, angles and looks into few bits.

// ---- positions ----
/** Positions have 24 bits: steps of 1/256 cm from -2048 cm. */
const POSITION_OFFSET = 2048;
const POSITION_STEPS = 256;
export const packPosition = (position: number) =>
  Math.max(0, Math.min(0xffffff, Math.round((position + POSITION_OFFSET) * POSITION_STEPS)));
export const unpackPosition = (packed: number) => packed / POSITION_STEPS - POSITION_OFFSET;

// ---- directions ----
/** Mirrors one axis of the lower half of the octahedron outwards. */
const foldAxis = (value: number, other: number) => (1 - Math.abs(other)) * (value < 0 ? -1 : 1);

/** Direction as two numbers in -127..127 (octahedral mapping). */
export const packDirection = (x: number, y: number, z: number): [number, number] => {
  const sum = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  const a = x / sum;
  const b = z / sum;
  const isLower = y < 0;
  const p = isLower ? foldAxis(a, b) : a;
  const q = isLower ? foldAxis(b, a) : b;
  return [Math.round(p * 127), Math.round(q * 127)];
};
export const unpackDirection = (p: number, q: number): [number, number, number] => {
  const a = p / 127;
  const b = q / 127;
  const y = 1 - Math.abs(a) - Math.abs(b);
  const isLower = y < 0;
  const x = isLower ? foldAxis(a, b) : a;
  const z = isLower ? foldAxis(b, a) : b;
  const length = Math.sqrt(x * x + y * y + z * z) || 1;
  return [x / length, y / length, z / length];
};

/**
 * Two axes in a surface, always the same for the same normal, so that a direction on the surface is a single angle.
 * The first one points up the surface. On level surfaces, where there is no up, it points north.
 */
export function surfaceBasis(nx: number, ny: number, nz: number): [number, number, number, number, number, number] {
  const isLevel = Math.abs(ny) > 0.9;
  let ux = 0;
  let uy = isLevel ? 0 : 1;
  let uz = isLevel ? -1 : 0;
  const away = ux * nx + uy * ny + uz * nz;
  ux -= nx * away;
  uy -= ny * away;
  uz -= nz * away;
  const length = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1;
  ux /= length;
  uy /= length;
  uz /= length;
  return [ux, uy, uz, ny * uz - nz * uy, nz * ux - nx * uz, nx * uy - ny * ux];
}

// ---- angles ----
/** An angle as one byte. */
export const packAngle = (angle: number) => Math.round((angle / (Math.PI * 2)) * 256) & 255;
export const unpackAngle = (packed: number) => (packed / 256) * Math.PI * 2;

// ---- look ----
/** A share (0..1) in 4 bits. */
const packShare = (share: number) => Math.max(0, Math.min(15, Math.round(share * 15)));

/** How a bee looks: 8 fields of 4 bits. All are shares except for the species of the pollen. */
export const packLook = (
  pollen: number,
  pollenSpecies: number,
  nectar: number,
  age: number,
  wet: number,
  heat: number,
  dust: number,
  wear: number,
) =>
  (packShare(pollen) |
    (Math.min(15, pollenSpecies) << 4) |
    (packShare(nectar) << 8) |
    (packShare(age) << 12) |
    (packShare(wet) << 16) |
    (packShare(heat) << 20) |
    (packShare(dust) << 24) |
    (packShare(wear) << 28)) >>>
  0;

export const unpackLook = (look: number) => {
  const share = (shift: number) => ((look >>> shift) & 15) / 15;
  return {
    pollen: share(0),
    pollenSp: (look >>> 4) & 15,
    nectar: share(8),
    age: share(12),
    wet: share(16),
    heat: share(20),
    dust: share(24),
    wear: share(28),
  };
};

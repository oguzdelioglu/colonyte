// Colours of the effects and marks.
export type RGB = readonly [number, number, number];

export const GOLD: RGB = [1, 0.62, 0.13];
export const RED: RGB = [1, 0.17, 0.05];
export const BLUE: RGB = [0.3, 0.72, 1];
export const GREEN: RGB = [0.62, 0.9, 0.25];
export const CREAM: RGB = [1, 0.9, 0.66];

/**
 * Colours for colour-blind players: the red of danger turns purple, green turns blue.
 * The arrays are changed in place, so that everything that uses them follows.
 */
export function palette(colorBlind: boolean) {
  Object.assign(RED, colorBlind ? [0.85, 0.12, 1] : [1, 0.17, 0.05]);
  Object.assign(GREEN, colorBlind ? [0.25, 0.65, 1] : [0.62, 0.9, 0.25]);
}

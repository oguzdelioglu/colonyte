// Shapes of movements. All take and return a share of 0..1; `spring` overshoots a little.

export const clamp = (value: number, low = 0, high = 1) => Math.min(high, Math.max(low, value));
export const mix = (from: number, to: number, share: number) => from + (to - from) * share;

/** How much of a span of time has passed. */
export const passed = (time: number, from: number, seconds: number) => clamp((time - from) / seconds);

export const easeOut = (share: number) => 1 - (1 - share) ** 4;
export const easeIn = (share: number) => share ** 3;
export const easeInOut = (share: number) => share * share * (3 - 2 * share);
export const spring = (share: number) => (share >= 1 ? 1 : 1 - Math.exp(-6.5 * share) * Math.cos(9 * share));

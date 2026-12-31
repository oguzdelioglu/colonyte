// The shapes of the finished video.

export interface Format {
  /** Size of the finished video in pixels. The game is filmed twice as large, which gives smooth edges. */
  width: number;
  height: number;
}

export const FORMATS = {
  /** X, YouTube */
  wide: { width: 1920, height: 1080 },
  /** Reels, TikTok, Shorts, stories */
  tall: { width: 1080, height: 1920 },
  /** Posts on Instagram, Facebook and LinkedIn */
  feed: { width: 1080, height: 1350 },
} satisfies Record<string, Format>;

export type FormatName = keyof typeof FORMATS;

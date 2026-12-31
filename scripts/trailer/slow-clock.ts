// A clock that can run slower than the real one. While the trailer is filmed, the game server and the page run in slow
// motion: every frame gets the time it needs, and none is dropped.

export interface SlowClock {
  /** Speed of the clock: 1 is real time, 0.25 a quarter of it. */
  rate: number;
  setRate(rate: number): void;
  /** Stops the clock at a time (ms) while a frame is drawn. */
  hold(time: number): void;
  release(): void;
  /** Waits in real time. */
  rest(milliseconds: number): Promise<void>;
}

/** Replaces the clocks and timers of the global object. Self-contained, because the page gets it as source text. */
export function installSlowClock() {
  const realNow = performance.now.bind(performance);
  const realSetTimeout = globalThis.setTimeout;
  const realSetInterval = globalThis.setInterval;
  const dateAtZero = Date.now() - realNow();
  let anchorReal = realNow();
  let anchorSlow = anchorReal;
  let held: number | null = null;

  const slowNow = () => anchorSlow + (realNow() - anchorReal) * clock.rate;
  const clock: SlowClock = {
    rate: 1,
    setRate(rate) {
      anchorSlow = slowNow();
      anchorReal = realNow();
      clock.rate = rate;
    },
    hold(time) {
      held = time;
    },
    release() {
      held = null;
    },
    rest: (milliseconds) => new Promise((resolve) => realSetTimeout(resolve, milliseconds)),
  };
  const now = () => held ?? slowNow();
  const slowed = (start: typeof realSetTimeout | typeof realSetInterval) =>
    ((callback: () => void, milliseconds = 0, ...args: []) =>
      start(callback, milliseconds / clock.rate, ...args)) as typeof realSetTimeout & typeof realSetInterval;
  Object.defineProperty(performance, 'now', { value: now });
  Date.now = () => Math.round(dateAtZero + now());
  globalThis.setTimeout = slowed(realSetTimeout);
  globalThis.setInterval = slowed(realSetInterval);
  Object.assign(globalThis, { slowClock: clock });
}

// Keeps the screen on while somebody plays with a gamepad: the system only notices keys, mouse and fingers, and would
// switch the screen off in the middle of a flight.

/** After a refusal, for example to save the battery, it is tried again this much later. */
const RETRY_MS = 30_000;

export class WakeLock {
  private sentinel: WakeLockSentinel | null = null;
  private isAsking = false;
  private retryAt = 0;

  /** Runs in every frame. The browser takes the lock away when the page is hidden. */
  update(isNeeded: boolean) {
    if (!isNeeded) this.release();
    else if (!this.sentinel && !this.isAsking && !document.hidden && performance.now() >= this.retryAt) void this.ask();
  }

  private async ask() {
    this.isAsking = true;
    try {
      const sentinel = await navigator.wakeLock?.request('screen');
      if (sentinel) {
        this.sentinel = sentinel;
        sentinel.addEventListener('release', () => {
          this.sentinel = null;
        });
      } else this.retryAt = Number.POSITIVE_INFINITY;
    } catch {
      this.retryAt = performance.now() + RETRY_MS;
    }
    this.isAsking = false;
  }

  private release() {
    const { sentinel } = this;
    this.sentinel = null;
    void sentinel?.release();
  }
}

// In the settings one row at a time can wait for a key or for a button of the gamepad. Esc ends the waiting, and does not
// close the window then.
let cancelCurrent: (() => void) | null = null;

/** Ends the waiting, if a row waits. Returns whether there was one. */
export function stopWaiting(): boolean {
  if (!cancelCurrent) return false;
  cancelCurrent();
  return true;
}

/** A row begins to wait. `cancel` ends that, and has to call `waitingIsOver`. */
export function startWaiting(cancel: () => void) {
  stopWaiting();
  cancelCurrent = cancel;
}

export function waitingIsOver() {
  cancelCurrent = null;
}

/** Whether this row still waits. */
export const isWaiting = (cancel: () => void) => cancelCurrent === cancel;

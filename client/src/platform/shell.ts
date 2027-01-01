// The game inside of an app from a store. Such an app carries the files of the game with it and shows the same page as a
// browser. What a browser cannot do, it lends to the page: it puts a `Shell` at `window.colonyteShell` before the page
// starts. In a browser there is none. The other files of this directory hide the difference from the rest of the game.
import type { StoreName } from '../../../shared/page-version.ts';

/**
 * What an app gives to the page. Only plain values and functions, because the bridge between an app and its page carries
 * nothing else. Whatever is optional may be missing: then the page uses what the browser has, or does without it.
 */
export interface Shell {
  readonly store: StoreName;
  /** As the store shows it, for example '1.4.0'. */
  readonly version: string;
  /** Where the game server is, for example 'https://colonyte.com'. */
  readonly server: string;
  /** Opens an address in the browser of the device. */
  openPage(address: string): void;
  /** Opens the game in its store, where the player gets the new version. */
  openStore(): void;
  /** Ends the app. On a phone the player does that without our help. */
  quit?(): void;

  /** Keeps a text where it outlives the storage of the page, for example in the cloud of the store, and brings it back. */
  keep?(text: string): void;
  recall?(): Promise<string | null>;
  /** Lets the device vibrate: milliseconds of vibration and of pause in turn. */
  vibrate?(pattern: readonly number[]): void;
  /** Unlocks an achievement, see achievements.ts. */
  achieve?(name: string): void;
  /**
   * How old the player is at least, as the account of the device tells it; null when it does not tell. gate: the age that
   * matters here. Some devices answer only whether somebody has reached an age that the app names.
   */
  age?(gate: number): Promise<number | null>;
  /**
   * Calls the handler when the back button of a phone is pressed. It returns false when there is nothing to go back from:
   * then the app goes into the background. The page reads the buttons of a gamepad itself. Android takes one of them for
   * the back button as well, and the app has to leave that out.
   */
  onBack?(handler: () => boolean): void;
}

declare global {
  interface Window {
    colonyteShell?: Shell;
  }
}

function findShell(): Shell | null {
  // the unit tests have no window
  if (typeof window === 'undefined') return null;
  try {
    // a half of the divided screen is a frame inside of the page that the app has opened
    return window.colonyteShell ?? window.parent.colonyteShell ?? null;
  } catch {
    // the frame of somebody else
    return null;
  }
}

/** The app around this page, or null in a browser. */
export const shell = findShell();

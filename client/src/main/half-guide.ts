// What one half of a divided screen asks for before its player can begin: something to play with, and who they are.
import { hasDevice, isHalf } from '../game/seat.ts';
import type { Session } from '../game/session.ts';
import { JoinNote } from '../ui/join-note.ts';
import type { Menu } from '../ui/menu.ts';
import { closeSheet, peopleSheet, sheetOpen } from '../ui/panels.ts';
import { isUnknown } from '../ui/people.ts';

const LOOK_INTERVAL_MS = 200;

/**
 * After every start a browser hides a gamepad until somebody presses a button. Before that nobody could use a window in
 * their half, and it would be closed.
 */
export const whenPlayerIsHere = () =>
  new Promise<void>((resolve) => {
    const timer = setInterval(() => {
      if (isHalf() && !hasDevice()) return;
      clearInterval(timer);
      resolve();
    }, LOOK_INTERVAL_MS);
  });

export class HalfGuide {
  private readonly menu: Menu;
  private readonly session: Session;
  private readonly note = new JoinNote();
  /** The question who plays is asked once. After that there is a button for it. */
  private hasAsked: boolean;

  /** `isSignedIn`: the player is back from signing in, which tells who plays. */
  constructor(menu: Menu, session: Session, isSignedIn: boolean) {
    this.menu = menu;
    this.session = session;
    this.hasAsked = isSignedIn;
    setInterval(() => this.look(), LOOK_INTERVAL_MS);
  }

  /** In the game a lost gamepad opens the pause instead. */
  private look() {
    const isWaiting = isHalf() && this.menu.visible && !hasDevice();
    if (isWaiting) closeSheet(true);
    this.note.show(isWaiting);
    if (isWaiting || this.hasAsked || !this.menu.visible || !isUnknown() || sheetOpen()) return;
    this.hasAsked = true;
    peopleSheet(this.session);
  }
}

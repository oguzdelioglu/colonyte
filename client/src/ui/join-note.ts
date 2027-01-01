// Lies over one half of the screen as long as nobody there has anything to play with: which button to press.
import { couch, KEYBOARD, seat } from '../game/seat.ts';
import { onLanguageChange, t } from '../i18n/index.ts';
import { createElement, setVisible } from './dom.ts';
import { createHexagon } from './panels/tiles.ts';

export class JoinNote {
  private readonly root = createElement('section', 'join-note', { role: 'status' });
  /** The keyboard waits for an owner as well. */
  private isKeyboardFree = false;

  constructor() {
    setVisible(this.root, false);
    document.body.append(this.root);
    onLanguageChange(() => this.build());
  }

  show(isShown: boolean) {
    const isKeyboardFree = !!couch?.devices.some(({ index, seat: owner }) => index === KEYBOARD && !owner);
    if (isShown && (this.root.hidden || isKeyboardFree !== this.isKeyboardFree)) {
      this.isKeyboardFree = isKeyboardFree;
      this.build();
    }
    setVisible(this.root, isShown);
  }

  private build() {
    const { isKeyboardFree } = this;
    const onclick = () => {
      if (seat) couch?.close(seat);
    };
    this.root.replaceChildren(
      createElement('div', 'jn-devices', {}, createHexagon('gamepad'), isKeyboardFree ? createHexagon('keys') : null),
      createElement('h2', '', {}, t('couch.player', { n: seat })),
      createElement('p', '', {}, t(isKeyboardFree ? 'couch.pressAny' : 'couch.pressPad')),
      createElement('p', 'note', {}, t('couch.connectNote')),
      createElement('button', 'btn', { type: 'button', onclick }, t('couch.closeHalf')),
    );
  }
}

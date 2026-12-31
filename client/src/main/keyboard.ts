// Keys that do not move the bee: signal wheel, choices, bee vision, pause, and help or giving up when wounded.

import { Mode } from '../../../shared/actions.ts';
import { actionOf } from '../game/keys.ts';
import type { App } from './app.ts';

/** The key for giving up must be held this long. */
const GIVE_UP_MS = 900;

/** Returns a handler that says whether it has used the key. Other keys go on to the input of the game. */
export function createKeyHandler(app: App): (code: string, isDown: boolean) => boolean {
  const { game, hud, session, wheel, net } = app.parts;
  const { input } = game;
  let giveUpTimer = 0;

  const closeWheel = () => {
    wheel.hide();
    input.capture = null;
  };

  const holdWheel = (isDown: boolean) => {
    if (isDown) {
      wheel.show(false);
      input.capture = (x, y) => wheel.move(x, y);
    } else {
      input.capture = null;
      wheel.release();
    }
  };

  /** 1 and 2 switch the ranking in its panel, 1 to 3 take an offered choice, otherwise 1 to 6 send a signal. */
  const pressDigit = (digit: number): boolean => {
    if (hud.isBoardOpen) {
      hud.chooseRankingPeriod(digit - 1);
      return true;
    }
    if (digit <= 3 && !wheel.open && hud.choice.take(digit - 1)) return true;
    wheel.fire(digit - 1);
    closeWheel();
    return true;
  };

  const pressWhileWounded = (action: string | undefined): boolean => {
    if (action === 'use') {
      hud.help();
      return true;
    }
    if (action === 'give') {
      giveUpTimer = window.setTimeout(() => session.giveUp(), GIVE_UP_MS);
      return true;
    }
    return false;
  };

  return (code, isDown) => {
    if (!app.isSteering()) return false;
    const { self } = net;
    const action = actionOf(code);
    if (action === 'wheel') {
      holdWheel(isDown);
      return true;
    }
    if (!isDown) {
      if (action === 'give') clearTimeout(giveUpTimer);
      return false;
    }
    if (/^Digit[1-6]$/.test(code)) return pressDigit(Number(code[5]));
    switch (action) {
      case 'skip':
        hud.onSkip();
        return true;
      case 'vision':
        app.toggleVision();
        return true;
      case 'map':
        hud.toggleMap();
        return true;
      case 'colony':
        hud.toggleBoard();
        return true;
      case 'party':
        app.openParty();
        return true;
      case 'surge':
        app.takeSurge();
        return true;
      case 'chat':
        app.openChat();
        return true;
      case 'pause':
        if (wheel.open) closeWheel();
        else if (hud.isMapOpen || hud.isBoardOpen) hud.closePanels();
        else app.pause();
        return true;
    }
    const isWounded = self && self.hp <= 0 && self.mode !== Mode.dead;
    if (isWounded) return pressWhileWounded(action);
    if (action !== 'give' || !game.question) return false;
    game.question.decline();
    return true;
  };
}

// The keys that give orders. The others go on to the input of the game.
import { actionOf } from '../game/keys.ts';
import type { App } from './app.ts';
import type { Commands } from './commands.ts';

/** Cards that can be chosen with a digit. */
const CARDS = 3;

/** Returns a handler that says whether it has used the key. */
export function createKeyHandler(app: App, commands: Commands): (code: string, isDown: boolean) => boolean {
  const { hud, wheel } = app.parts;

  /** 1 and 2 switch the ranking in its panel, 1 to 3 take an offered choice, otherwise 1 to 6 send a signal. */
  const pressDigit = (digit: number) => {
    if (hud.isBoardOpen) {
      hud.chooseRankingPeriod(digit - 1);
      return;
    }
    if (digit <= CARDS && !wheel.open && hud.choice.take(digit - 1)) return;
    wheel.fire(digit - 1);
    commands.closeWheel();
  };

  return (code, isDown) => {
    const action = actionOf(code);
    if (!isDown) {
      if (action) commands.stop(action);
      return false;
    }
    if (!app.isSteering()) return false;
    if (/^Digit[1-6]$/.test(code)) {
      pressDigit(Number(code[5]));
      return true;
    }
    return !!action && commands.start(action);
  };
}

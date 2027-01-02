// What the player can order besides moving the bee: signal wheel, map, league, party, chat, bee vision, royal jelly,
// another task, pause, and help or giving up when wounded. Keyboard and gamepad give the same orders.
import { Mode } from '../../../shared/actions.ts';
import type { Action } from '../game/keys.ts';
import type { App } from './app.ts';

/** The order to give up must be held this long. */
const GIVE_UP_MS = 900;

export interface Commands {
  /** Gives an order. Returns false when it is none: then it is a button of the game, for example to work or to fly. */
  start: (action: Action) => boolean;
  /** The key of an order was released. */
  stop: (action: Action) => void;
  closeWheel: () => void;
  isWounded: () => boolean;
}

export function createCommands(app: App): Commands {
  const { game, hud, session, wheel, net } = app.parts;
  const { input } = game;
  let giveUpTimer = 0;

  const closeWheel = () => {
    wheel.hide();
    input.capture = null;
  };
  const openWheel = () => {
    wheel.show();
    input.capture = (x, y) => wheel.move(x, y);
  };
  const isWounded = () => {
    const { self } = net;
    return !!self && self.hp <= 0 && self.mode !== Mode.dead;
  };
  const goBack = () => {
    if (wheel.open) closeWheel();
    else if (hud.isMapOpen || hud.isBoardOpen) hud.closePanels();
    else app.pause();
  };

  const orders: Partial<Record<Action, () => void>> = {
    wheel: openWheel,
    skip: () => hud.onSkip(),
    vision: () => app.toggleVision(),
    map: () => hud.toggleMap(),
    colony: () => hud.toggleBoard(),
    party: () => app.openParty(),
    together: () => app.openTogether(),
    surge: () => app.takeSurge(),
    chat: () => app.openChat(),
    pause: goBack,
  };
  const ordersWhenWounded: Partial<Record<Action, () => void>> = {
    use: () => hud.help(),
    give: () => {
      giveUpTimer = window.setTimeout(() => session.giveUp(), GIVE_UP_MS);
    },
  };

  const find = (action: Action): (() => void) | undefined => {
    if (orders[action]) return orders[action];
    if (isWounded()) return ordersWhenWounded[action];
    return action === 'give' ? game.question?.decline : undefined;
  };

  return {
    start(action) {
      const order = find(action);
      order?.();
      return !!order;
    },
    stop(action) {
      if (action === 'give') clearTimeout(giveUpTimer);
      if (action !== 'wheel') return;
      input.capture = null;
      wheel.release();
    },
    closeWheel,
    isWounded,
  };
}

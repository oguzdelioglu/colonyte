// The gamepad. In the game its buttons give the same orders as the keyboard, and its sticks fly and look around. In
// windows and on the start screen it moves a mark from button to button, see ui/pad-focus.ts.
import { Button } from '../../../shared/constants.ts';
import type { Sound } from '../audio/engine.ts';
import { deviceInUse, useDevice } from '../game/device.ts';
import { ACTION_BUTTONS } from '../game/keys.ts';
import { PAD_HOLD_MS, type PadAction, type PadWork, workOf } from '../game/pad-keys.ts';
import { PAUSE_BUTTON, type PadButton } from '../game/pad-maps.ts';
import { pads } from '../game/pads.ts';
import { hasDevice } from '../game/seat.ts';
import { refreshTexts } from '../i18n/index.ts';
import { backButton, selectButton } from '../ui/key-caps.ts';
import { PadFocus } from '../ui/pad-focus.ts';
import type { App } from './app.ts';

/** Called when a button is released. isCancelled: a window has opened meanwhile, so the button must do nothing more. */
type Release = (isCancelled: boolean) => void;

/** The cards of a choice, from left to right. */
const CARD_BUTTONS: Partial<Record<PadButton, number>> = { dpadLeft: 0, dpadUp: 1, dpadRight: 2 };
/** The right stick moves the list of the league by so many pixels in a second. */
const SCROLL_SPEED = 900;

export class PadControl {
  private app: App | null = null;
  private readonly sound: Sound;
  private readonly focus: PadFocus;
  /** The buttons that are held, and what happens when they are released. */
  private readonly releases = new Map<PadButton, Release>();
  /** Button bits of the game that are held. */
  private held = 0;
  /** The bee runs until the stick is back in its centre. */
  private isRunning = false;
  /** The player held the gamepad in the last frame. */
  private wasInUse = false;

  constructor(sound: Sound) {
    this.sound = sound;
    this.focus = new PadFocus(() => sound.cue('step'));
    pads.onPress = (button) => this.press(button);
    pads.onRelease = (button) => this.release(button);
    pads.onKind = refreshTexts;
    pads.onLost = () => {
      if (this.wasInUse) this.app?.pause({ isPadLost: true });
    };
  }

  /** The game has been loaded. */
  attach(app: App) {
    this.app = app;
  }

  /** Runs once in every frame, also while the game is still loading. */
  update(dt: number) {
    if (pads.poll()) {
      useDevice('pad');
      this.app?.noticePress();
    }
    const isInUse = deviceInUse() === 'pad';
    this.wasInUse = isInUse;
    // a half that waits for its player has the texts of a gamepad, but nobody could move a mark
    this.focus.update(dt, isInUse && hasDevice());
    if (isInUse && this.app?.isSteering()) this.steer(this.app, dt);
    else this.letGo();
  }

  // ---- buttons ----

  private press(button: PadButton) {
    const isFirst = deviceInUse() !== 'pad';
    useDevice('pad');
    this.sound.allow();
    const { app } = this;
    // the press was the answer to the question whether somebody is there
    if (app?.noticePress()) return;
    if (this.focus.isActive) {
      // the first press after another device only shows where the mark is
      if (!isFirst) this.focus.press(button);
    } else if (app?.isSteering()) this.work(app, button);
  }

  private release(button: PadButton) {
    const release = this.releases.get(button);
    this.releases.delete(button);
    release?.(false);
  }

  /** A window has opened, or the player has taken another device: whatever is held counts no more. */
  private letGo() {
    for (const release of this.releases.values()) release(true);
    this.releases.clear();
    this.held = 0;
    this.isRunning = false;
    if (this.app)
      Object.assign(this.app.parts.game.input.pad, { forward: 0, right: 0, lookX: 0, lookY: 0, buttons: 0 });
  }

  /** What is on the screen decides first what a button means. */
  private work(app: App, button: PadButton) {
    if (this.useWheel(app, button) || this.usePanel(app, button)) return;
    if (this.askForHelp(app, button) || this.answer(app, button)) return;
    const card = CARD_BUTTONS[button];
    if (card !== undefined && app.parts.hud.choice.steer(card)) return;
    this.begin(app, button, workOf(button));
  }

  /** The signal wheel stays open after a short press. Its middle leads to everything that two can do together. */
  private useWheel(app: App, button: PadButton): boolean {
    const { parts, commands } = app;
    if (!parts.wheel.open) return false;
    if (button === selectButton() && parts.wheel.hasSelection) commands.stop('wheel');
    else if (button === selectButton()) {
      commands.closeWheel();
      app.openTogether();
    } else if (button === backButton() || button === PAUSE_BUTTON || workOf(button).press === 'wheel')
      commands.closeWheel();
    else return false;
    return true;
  }

  /** The large map and the league lie over the picture while the game goes on. */
  private usePanel({ parts: { hud } }: App, button: PadButton): boolean {
    if (!hud.isMapOpen && !hud.isBoardOpen) return false;
    if (button === backButton() || button === PAUSE_BUTTON || workOf(button).press === 'map') hud.closePanels();
    else if (hud.isBoardOpen && (button === 'l1' || button === 'r1')) hud.stepBoard(button === 'l1' ? -1 : 1);
    else return false;
    return true;
  }

  private askForHelp({ commands }: App, button: PadButton): boolean {
    if (!commands.isWounded()) return false;
    if (button === 'west') commands.start('use');
    else if (button === 'east') {
      commands.start('give');
      this.releases.set(button, () => commands.stop('give'));
    } else return false;
    return true;
  }

  /** The question of another player: come into my party, be my friend. */
  private answer({ parts: { game } }: App, button: PadButton): boolean {
    const { question } = game;
    if (!question) return false;
    if (button === 'dpadRight') question.accept();
    else if (button === 'dpadLeft') question.decline();
    else return false;
    return true;
  }

  /** With two things to do, the button waits until it is clear whether it is held. */
  private begin(app: App, button: PadButton, { press, hold }: PadWork) {
    if (!hold) {
      this.releases.set(button, this.start(app, press));
      return;
    }
    let isDone = false;
    const timer = setTimeout(() => {
      isDone = true;
      this.start(app, hold);
    }, PAD_HOLD_MS);
    this.releases.set(button, (isCancelled) => {
      clearTimeout(timer);
      if (!isDone && !isCancelled) this.start(app, press)(false);
    });
  }

  private start(app: App, action: PadAction): Release {
    const { input } = app.parts.game;
    if (action === 'run') {
      this.isRunning = !this.isRunning;
      return () => {};
    }
    if (action === 'distance') {
      input.onZoom(0);
      return () => {};
    }
    if (action === 'wheel') return this.openWheel(app);
    if (app.commands.start(action)) return () => app.commands.stop(action);
    if (action === 'dash') input.dash();
    const bit = ACTION_BUTTONS[action] ?? 0;
    this.held |= bit;
    return () => {
      this.held &= ~bit;
    };
  }

  /** Held, the wheel sends when the button is released. After a short press it stays open. */
  private openWheel({ commands, parts: { wheel } }: App): Release {
    const openedAt = performance.now();
    commands.start('wheel');
    return (isCancelled) => {
      if (isCancelled) commands.closeWheel();
      else if (wheel.hasSelection || performance.now() - openedAt > PAD_HOLD_MS) commands.stop('wheel');
      else wheel.stay();
    };
  }

  // ---- sticks ----

  private steer({ parts: { game, hud, wheel } }: App, dt: number) {
    const { pad } = game.input;
    const { move, look } = pads;
    pad.forward = -move.y;
    pad.right = move.x;
    if (!move.x && !move.y) this.isRunning = false;
    pad.buttons = this.held | (this.isRunning ? Button.sprint : 0);
    const isLooking = !wheel.open && !hud.isBoardOpen;
    pad.lookX = isLooking ? look.x : 0;
    pad.lookY = isLooking ? look.y : 0;
    if (wheel.open) wheel.aim(look.x, look.y);
    else if (hud.isBoardOpen && look.y) hud.scrollBoard(look.y * SCROLL_SPEED * dt);
  }
}

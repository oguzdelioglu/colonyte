// The course of the app: menu, birth, game, life card, and back again. Connects session, input, interface and sound.

import { Mode } from '../../../shared/actions.ts';
import { sideOf as lineageSideOf } from '../../../shared/lineage.ts';
import { Flag, type SelfState } from '../../../shared/protocol.ts';
import type { Sound } from '../audio/engine.ts';
import { deviceInUse, onDevice } from '../game/device.ts';
import type { GameClient } from '../game/game.ts';
import { buzz } from '../game/haptics.ts';
import { couch, isHalf, isLeavingOnPurpose, seat } from '../game/seat.ts';
import type { Session, Welcome } from '../game/session.ts';
import { lessonProgress, t } from '../i18n/index.ts';
import type { Net } from '../net/net.ts';
import { shell } from '../platform/shell.ts';
import type { Backdrop } from '../ui/backdrop.ts';
import type { EndScreen } from '../ui/card.ts';
import { createElement, setText, setVisible } from '../ui/dom.ts';
import type { Hud } from '../ui/hud.ts';
import { type Menu, refusalText } from '../ui/menu.ts';
import type { LineageWindow } from '../ui/panels/lineage-sheet.ts';
import {
  chatRulesSheet,
  closeSheet,
  partySheet,
  pauseSheet,
  restSheet,
  sheetOpen,
  togetherSheet,
  updateSheet,
} from '../ui/panels.ts';
import { mayChat } from '../ui/people.ts';
import { dashOf } from '../ui/player-state.ts';
import { load, save, settings } from '../ui/store.ts';
import type { TouchPad } from '../ui/touch.ts';
import { Tour } from '../ui/tour.ts';
import type { Wheel } from '../ui/wheel.ts';
import { countMilestone } from '../usage/analytics.ts';
import { countNewStart, sideOf } from '../usage/milestones.ts';
import { PlayClock } from '../usage/play-clock.ts';
import { Attendance } from './attendance.ts';
import { type Commands, createCommands } from './commands.ts';
import { FrameMeter } from './frame-meter.ts';
import { createKeyHandler } from './keyboard.ts';
import { cover, meterElement } from './page.ts';
import { WakeLock } from './wake-lock.ts';

/** card: a life has ended while the player was away, and its card is open without a game behind it. */
type State = 'menu' | 'joining' | 'play' | 'dead' | 'card';

export interface AppParts {
  net: Net;
  session: Session;
  sound: Sound;
  game: GameClient;
  hud: Hud;
  pad: TouchPad;
  menu: Menu;
  wheel: Wheel;
  end: EndScreen;
  backdrop: Backdrop;
  lineage: LineageWindow;
}

export interface AppOptions {
  /** ?auto: the game starts without the menu, for tests and pictures. */
  isAutomatic: boolean;
  /** ?manual: a script draws the frames. */
  isManual: boolean;
}

/** After a birth the page stays covered at least this long (s). */
const COVER_SECONDS = 0.45;
/** The life card waits this long after the death, also in a scripted game. */
const CARD_DELAY_MS = 2600;
const MANUAL_CARD_DELAY_MS = 300;
/** A wounded bee can be helped within this distance. */
const HELP_RANGE = 5;
/** Strain at which the next start uses a lower quality. */
const MAX_STRAIN = 7;
/** Set as soon as a player has seen the tour of the screen or skipped it. */
const TOUR_SEEN = 'tour';

/** Frame of the menu, also while the game is still loading. Behind most open windows slow devices skip the picture. */
export function drawMenu(backdrop: Backdrop, sound: Sound, dt: number) {
  if (!sheetOpen() || backdrop.isWatched || dt < 0.05) backdrop.draw(dt);
  sound.update(dt, null);
}

export class App {
  readonly parts: AppParts;
  readonly commands: Commands;
  private readonly options: AppOptions;
  private readonly meter: FrameMeter;
  private readonly playClock: PlayClock;
  private readonly attendance: Attendance;
  private readonly wakeLock = new WakeLock();
  /** Asks for a click when the mouse is not captured. */
  private readonly lockTip = createElement('div', 'tip sh', { style: 'bottom:auto;top:58%' });
  private state: State = 'menu';
  private coverSeconds = 0;
  private readonly tour = new Tour();
  /** A new player waits for the tour of the screen until the first lesson has arrived. */
  private isTourDue = false;

  constructor(parts: AppParts, options: AppOptions) {
    this.parts = parts;
    this.options = options;
    this.commands = createCommands(this);
    this.meter = new FrameMeter(meterElement, parts.game);
    this.playClock = new PlayClock(() => ({ side: sideOf(parts.session.kind), quality: parts.game.quality.name }));
    this.attendance = new Attendance(parts.session, () => {
      parts.sound.cue('duty');
      buzz('warn');
    });
    parts.hud.root.append(this.lockTip);
    setVisible(this.lockTip, false);
    this.tour.onTurn = () => parts.sound.cue('tap');
    this.connectSounds();
    this.connectMenu();
    this.connectSession();
    this.connectLifeCards();
    this.connectInput();
    this.connectTouchPad();
    this.confirmLeaving();
  }

  // ---- state ----

  private isPlaying() {
    return this.state === 'play';
  }

  /** The player steers: no window is open. */
  isSteering() {
    const { end, hud } = this.parts;
    return this.isPlaying() && !sheetOpen() && !this.tour.isOpen && !end.open && !hud.chat.isOpen;
  }

  /** Takes the player into the game right away, or back into the last life. */
  startJoining(name: string, kind: number) {
    this.state = 'joining';
    this.parts.session.play(name, kind);
  }

  private enterGame() {
    const { sound, menu, hud, pad, game } = this.parts;
    this.state = 'play';
    sound.menu = false;
    menu.close();
    hud.show(true);
    pad.show(game.input.touch);
    game.input.enabled = true;
    this.tellNeighbour();
  }

  /** The player in the other half of the screen can come to this one, and knows the name. */
  private tellNeighbour() {
    const { session } = this.parts;
    const isInGame = this.state === 'play' || this.state === 'dead';
    if (couch && seat) couch.tellPlayer(seat, isInGame ? { name: session.name, invite: session.inv } : null);
  }

  private returnToMenu() {
    const { end, menu } = this.parts;
    this.leaveGame('menu');
    end.hide();
    menu.open();
    menu.refresh();
  }

  /** The picture of the menu takes the place of the meadow. */
  private leaveGame(state: 'menu' | 'card') {
    const { game, hud, pad, wheel, sound } = this.parts;
    this.state = state;
    this.attendance.dismiss();
    this.dismissTour();
    game.stop();
    game.input.release();
    hud.show(false);
    hud.status('');
    pad.show(false);
    wheel.hide();
    sound.menu = true;
    game.visionOn = false;
    cover(false);
    this.wakeLock.update(false);
    this.tellNeighbour();
  }

  /** The mouse steers the view again. */
  private resumeInput() {
    const { input } = this.parts.game;
    input.enabled = true;
    void input.lock();
  }

  /**
   * The player has used the gamepad, or the back button of a phone. Returns whether that was the answer to the question
   * "are you still there".
   */
  noticePress(): boolean {
    return this.attendance.noticePress();
  }

  /** The back button of a phone, when no window is open. Returns false on the start screen: there the game is left. */
  goBack(): boolean {
    if (this.isSteering()) this.commands.start('pause');
    return !this.parts.menu.visible;
  }

  /** Takes mouse, keys and touch buttons away from the player. */
  private suspendInput() {
    const { game, pad } = this.parts;
    game.input.release();
    game.input.enabled = false;
    pad.show(false);
  }

  /** Makes room for a window over the game, which itself goes on. Returns what to do when the window closes. */
  private makeRoomForWindow(): () => void {
    const { wheel, sound, hud } = this.parts;
    wheel.hide();
    hud.closePanels();
    this.suspendInput();
    sound.cue('tap');
    return this.goOn;
  }

  /** A window has closed: back to the game. */
  private readonly goOn = () => {
    const { sound, pad, game } = this.parts;
    sound.cue('tap');
    if (!this.isPlaying()) return;
    pad.show(game.input.touch);
    this.resumeInput();
  };

  /** Says yes to the question of another player, or opens the window of the party. */
  openParty() {
    if (!this.isSteering()) return;
    const { question } = this.parts.game;
    if (question) {
      question.accept();
      return;
    }
    const resume = this.makeRoomForWindow();
    this.showParty(resume, resume);
  }

  /** Opens the window with everything that two players can do with each other. */
  openTogether() {
    if (!this.isSteering()) return;
    const resume = this.makeRoomForWindow();
    this.showTogether(resume, resume);
  }

  /** The windows of the party and of its activities lead to each other. onLeave goes back to the game. */
  private showParty(onClose: () => void, onLeave: () => void) {
    const { session, game } = this.parts;
    partySheet(session, game, { onClose, openTogether: (back, mate) => this.showTogether(back, onLeave, mate) });
  }

  private showTogether(onClose: () => void, onLeave: () => void, mate?: number) {
    const { session, game } = this.parts;
    togetherSheet(session, game, { onClose, onLeave, mate, openParty: (back) => this.showParty(back, onLeave) });
  }

  takeSurge() {
    const { surge } = this.parts.game;
    if (this.isSteering()) surge.take();
  }

  /** The mouse is free while the player writes, so that names and tabs can be pressed. */
  openChat() {
    const { hud, sound, wheel, pad } = this.parts;
    if (!this.isSteering() || !mayChat()) return;
    wheel.hide();
    hud.closePanels();
    hud.chat.open();
    this.suspendInput();
    pad.showUnread(0);
    sound.cue('tap');
  }

  /** isPadLost: the gamepad that was in use has been switched off. */
  pause({ isPadLost = false } = {}) {
    if (!this.isSteering()) return;
    const { sound, session, game, hud, lineage } = this.parts;
    const resume = this.makeRoomForWindow();
    const quit = () => {
      sound.cue('tap');
      session.leave();
      this.returnToMenu();
    };
    const tour = () => {
      sound.cue('tap');
      if (this.isPlaying()) this.startTour(false);
    };
    const openLeague = () => {
      resume();
      hud.toggleBoard();
    };
    const openLineage = (onClose: () => void) =>
      lineage.open({ behind: 'game', side: lineageSideOf(session.kind), onClose });
    const openChat = () => this.openChat();
    const openParty = (onClose: () => void) => this.showParty(onClose, resume);
    const openTogether = (onClose: () => void) => this.showTogether(onClose, resume);
    const ways = { openChat, openLeague, openLineage, openParty, openTogether };
    pauseSheet(session, game, { resume, tour, quit, ...ways, isPadLost });
  }

  // ---- tour of the screen ----

  /** The buttons of the touch screen stay visible, because the tour explains them. */
  private startTour(isNewPlayer: boolean) {
    const { game, pad, hud, session, wheel } = this.parts;
    this.isTourDue = false;
    wheel.hide();
    hud.setOnTour(true);
    this.tour.open(session.kind, isNewPlayer, () => {
      save(TOUR_SEEN, '1');
      hud.setOnTour(false);
      this.resumeInput();
    });
    game.input.release();
    game.input.enabled = false;
    pad.show(game.input.touch);
  }

  /** Something more important has begun. */
  private dismissTour() {
    this.isTourDue = false;
    if (!this.tour.isOpen) return;
    this.tour.close();
    this.parts.hud.setOnTour(false);
  }

  /** New players begin with the tour, while they still sit safely in their cell. */
  private offerTour() {
    const { game, hud } = this.parts;
    const { duty } = game.guide;
    if (!this.isTourDue || this.coverSeconds > 0 || !duty || !this.isSteering()) return;
    this.isTourDue = false;
    if (lessonProgress(duty.step)?.n === 1) {
      hud.closePanels();
      this.startTour(true);
    }
  }

  toggleVision() {
    const { game, sound } = this.parts;
    game.visionOn = !game.visionOn;
    sound.cue('tap');
  }

  // ---- connections ----

  private connectSounds() {
    const { sound, hud, game, net, menu, end, wheel } = this.parts;
    const tap = () => sound.cue('tap');
    hud.onCue = (name, value) => {
      sound.cue(name, value);
      buzz(name === 'end2' ? 'end' : name, value);
    };
    game.onBeat = (strength) => {
      sound.cue('beat', strength);
      buzz('beat', strength);
    };
    game.onDash = () => {
      sound.cue('dash');
      buzz('dash');
    };
    hud.choice.onTake = (index) => {
      tap();
      net.send({ t: 'take', i: index });
    };
    hud.choice.onPick = (perk) => {
      sound.cue('perk');
      net.send({ t: 'pick', k: perk });
    };
    hud.onParty = () => this.openParty();
    wheel.onTogether = () => this.openTogether();
    hud.chat.onClose = () => {
      if (!this.isPlaying() || sheetOpen() || end.open) return;
      this.parts.pad.show(game.input.touch);
      this.resumeInput();
    };
    hud.chat.onRules = () => {
      // the window takes over from the chat, which has stopped the controls already
      chatRulesSheet(game.chat, () => hud.chat.send(), this.goOn);
      hud.chat.close();
    };
    hud.onSkip = () => {
      tap();
      net.send({ t: 'skip' });
    };
    menu.onTap = tap;
    end.onUi = tap;
  }

  private connectMenu() {
    const { menu, session, game } = this.parts;
    menu.onPlay = (name, kind) => {
      this.state = 'joining';
      void game.input.lock();
      session.play(name, kind);
    };
    session.onPeek = () => menu.refresh();
    session.onRanking = () => menu.updateRanking();
    session.onRefused = (reason, details) => {
      this.returnToMenu();
      menu.say(refusalText(reason, details), true);
    };
    session.onRest = () => this.greetAfterRest();
    session.onRenamed = () => menu.forgetName();
    session.onOutdated = () => {
      this.returnToMenu();
      updateSheet(() => this.parts.sound.cue('tap'));
    };
    session.onErased = () => {
      closeSheet(true);
      this.returnToMenu();
      menu.say(t('account.erased'));
    };
  }

  /** The bee has gone to rest while the player was away. An open life card stays until the player comes back. */
  private greetAfterRest() {
    if (this.state === 'dead') return;
    const { session, sound, game } = this.parts;
    closeSheet(true);
    session.leave();
    this.returnToMenu();
    this.attendance.showInTab(t('away.tabRest', { name: session.name }));
    const wake = () => {
      sound.cue('tap');
      void game.input.lock();
      this.startJoining(session.name, session.kind);
    };
    restSheet(session.name, session.kind, wake, () => sound.cue('tap'));
  }

  private connectSession() {
    const { hud, session, menu, wheel } = this.parts;
    hud.onContinueHere = () => {
      hud.status('');
      session.resume();
    };
    session.onStatus = (status) => {
      menu.refresh();
      if (status === 'version') {
        // the page loads itself again
        if (!shell) cover(true, t('app.updated'));
        return;
      }
      if (this.state === 'menu') return;
      if (status === 'offline') {
        hud.status(t('app.connectionLost'));
        countMilestone('connection_lost', { side: sideOf(session.kind) });
        wheel.hide();
      } else if (status === 'other') {
        this.dismissTour();
        this.suspendInput();
        hud.status(t('app.openedElsewhere'), true);
      } else if (status === 'online') hud.status('');
    };
    session.onWelcome = (welcome) => this.beginLife(welcome);
  }

  private beginLife({ yaw, kind }: Welcome) {
    const { end, hud, game, sound } = this.parts;
    const { input } = game;
    cover(true);
    this.coverSeconds = COVER_SECONDS;
    // false after a short loss of the connection: the life simply goes on
    const isNewStart = !this.isPlaying() || end.open;
    end.hide();
    closeSheet(true);
    if (isNewStart) {
      this.dismissTour();
      this.isTourDue = !this.options.isAutomatic && !load(TOUR_SEEN);
    }
    hud.status('');
    game.start(yaw);
    this.enterGame();
    // the connection was lost for a moment during the tour of the screen
    if (this.tour.isOpen) {
      input.enabled = false;
      return;
    }
    if (isNewStart) {
      sound.cue('born');
      countNewStart(kind);
    }
    if (!this.options.isAutomatic && document.hasFocus()) void input.lock();
  }

  private connectLifeCards() {
    const { net, end, pad, game, wheel, sound, hud, menu } = this.parts;
    net.listen('missed', ({ card }) => {
      closeSheet(true);
      this.leaveGame('card');
      menu.close();
      void end.show(card, { isMissed: true });
    });
    net.listen('death', ({ card, offer }) => {
      this.state = 'dead';
      closeSheet(true);
      this.attendance.dismiss();
      this.dismissTour();
      wheel.hide();
      pad.show(false);
      game.visionOn = false;
      game.input.enabled = false;
      sound.cue('end');
      hud.show(false);
      const showCard = () => {
        if (this.state !== 'dead') return;
        game.input.release();
        void end.show(card, { offersCode: offer === 1 });
      };
      setTimeout(showCard, this.options.isManual ? MANUAL_CARD_DELAY_MS : CARD_DELAY_MS);
    });
  }

  private connectInput() {
    const { game, pad, wheel, hud } = this.parts;
    const { input } = game;
    input.onLock = (isLocked) => {
      if (isLocked || !this.isSteering() || !input.enabled || wheel.open) return;
      // the press that has closed a window does not also open the pause menu
      if (input.hasUsedEscape) void input.lock();
      else if (document.hasFocus() && (hud.isMapOpen || hud.isBoardOpen)) {
        hud.closePanels();
        void input.lock();
      } else this.pause();
    };
    onDevice((device) => {
      if (this.isPlaying()) pad.show(device === 'touch' && !sheetOpen());
    });
    input.onScroll = (pixels) => this.isSteering() && this.parts.hud.scrollBoard(pixels);
    input.onKey = createKeyHandler(this, this.commands);
  }

  private connectTouchPad() {
    const { pad, wheel, hud, net } = this.parts;
    pad.onPause = () => this.pause();
    pad.onVision = () => this.toggleVision();
    pad.onWheel = () => {
      if (wheel.open) wheel.hide();
      else wheel.show();
    };
    pad.onLeague = () => hud.toggleBoard();
    pad.onChat = () => this.openChat();
    pad.onSurge = () => this.takeSurge();
    net.listen('ranking', ({ week }) => pad.showPlace(week.me?.place ?? 0));
  }

  /** Outside of the hive the tab does not close by accident. An app, and a page during development, do not ask. */
  private confirmLeaving() {
    if (shell || import.meta.env?.DEV) return;
    addEventListener('beforeunload', (event) => {
      const { self } = this.parts.net;
      if (isLeavingOnPurpose()) return;
      if (this.isPlaying() && self && !(self.flags & Flag.inside) && self.hp > 0) event.preventDefault();
    });
  }

  // ---- frame ----

  /** frameMs: real time since the last frame, 0 when a script draws the frame. */
  frame(dt: number, frameMs: number) {
    const { sound, backdrop, game, hud, net } = this.parts;
    if (this.state !== 'play' && this.state !== 'dead') {
      drawMenu(backdrop, sound, dt);
      return;
    }
    game.frame(dt);
    this.meter.add(frameMs);
    if (this.isPlaying()) this.playClock.add(frameMs);
    this.wakeLock.update(deviceInUse() === 'pad');
    if (frameMs) this.adaptQuality(frameMs);
    hud.update(dt);
    sound.update(dt, game);
    this.uncover(dt);
    this.offerTour();
    this.updateLockTip();
    if (net.self && game.input.touch && this.isPlaying()) this.updateTouchPad(net.self);
  }

  /**
   * Lowers the resolution when the device is too slow. When that is not enough, the next start uses a lower quality. Two
   * games at once say nothing about that.
   */
  private adaptQuality(frameMs: number) {
    const { resolutionGovernor } = this.parts.game;
    if (
      settings.auto &&
      resolutionGovernor.tick(frameMs) === false &&
      resolutionGovernor.strain === MAX_STRAIN &&
      !settings.quality &&
      !isHalf()
    )
      save('strain', '1');
  }

  /** Shows the new life as soon as the state of the bee and the combs have arrived. */
  private uncover(dt: number) {
    const { net } = this.parts;
    if (this.coverSeconds <= 0 || !net.combReady || !net.self) return;
    this.coverSeconds -= dt;
    if (this.coverSeconds <= 0) cover(false);
  }

  private updateLockTip() {
    const { lockTip, options } = this;
    const { input } = this.parts.game;
    const needsMouse = deviceInUse() === 'keys' && !input.locked && !input.free;
    setVisible(lockTip, needsMouse && this.isSteering() && !options.isAutomatic);
    if (!lockTip.hidden) setText(lockTip, t('app.clickToLook'));
  }

  private updateTouchPad(self: SelfState) {
    const { pad, game, hud } = this.parts;
    pad.update(
      self,
      game.assist.foe !== null,
      this.isWoundedBeeNear(self),
      hud.canLand,
      game.visionOn,
      hud.shouldTakeOff || game.flight.isWaiting,
      game.guide.duty?.k === 'warm',
      game.threats.aim !== null,
      dashOf(self, game.predictor.body.dash).wait,
    );
    pad.showUnread(game.chat.unread);
    pad.showSurge(self, game.surge.isReady);
  }

  private isWoundedBeeNear({ x, y, z }: SelfState) {
    const { net, game } = this.parts;
    for (const id of net.remotes.keys()) {
      const state = game.seen(id);
      if (state?.mode === Mode.down && Math.hypot(state.x - x, state.y - y, state.z - z) < HELP_RANGE) return true;
    }
    return false;
  }
}

// The touch buttons, laid out like a comb at the lower right. Buttons without a use at the moment are hidden, so that a
// small screen does not get crowded. Pause and league are at the top, wheel and bee vision near the thumbs.
import { Hint, Mode } from '../../../shared/actions.ts';
import { Button, Kind } from '../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../shared/protocol.ts';
import type { Input } from '../game/input.ts';
import { amount, type MessageKey, t } from '../i18n/index.ts';
import { CELL, createElement, type IconName, setText, setVisible, svg } from './dom.ts';
import { isChild, mayChat, onPerson } from './people.ts';
import { hasFlag } from './player-state.ts';
import { onSettings, settings } from './store.ts';

type HeldButton = 'down' | 'use' | 'up' | 'sprint' | 'attack' | 'guard' | 'dash' | 'dance' | 'warm';
type MenuButton = 'wheel' | 'vision' | 'league' | 'chat' | 'surge';
type ButtonName = HeldButton | MenuButton;

interface HeldButtonDefinition {
  name: HeldButton;
  icon: IconName;
  /** Button of the network message, see Button. */
  bit: number;
  /** Column in the comb, counted from the right. */
  x: number;
  /** Row in the comb, counted from the bottom. */
  y: number;
  label: MessageKey;
}
const HELD_BUTTONS: HeldButtonDefinition[] = [
  { name: 'down', icon: 'down', bit: Button.down, x: 0, y: 0, label: 'controls.down' },
  { name: 'use', icon: 'use', bit: Button.use, x: 1, y: 0, label: 'controls.use' },
  { name: 'up', icon: 'up', bit: Button.up, x: 0.5, y: 1, label: 'controls.up' },
  { name: 'sprint', icon: 'sprint', bit: Button.sprint, x: 0, y: 2, label: 'controls.sprint' },
  { name: 'attack', icon: 'sting', bit: Button.attack, x: 1.5, y: 1, label: 'controls.attack' },
  { name: 'guard', icon: 'guard', bit: Button.guard, x: 2, y: 0, label: 'controls.guard' },
  { name: 'dash', icon: 'dash', bit: Button.dash, x: 1, y: 2, label: 'controls.dash' },
  { name: 'dance', icon: 'dance', bit: Button.dance, x: 2, y: 2, label: 'controls.dance' },
  { name: 'warm', icon: 'warm', bit: Button.warm, x: 2, y: 2, label: 'controls.warm' },
];
/** Shown whenever the player can act. */
const ALWAYS_USEFUL: ButtonName[] = ['use', 'up', 'sprint', 'wheel', 'vision'];

/** Sizes in pixels. */
const BUTTON_SIZE = 64;
const COLUMN_WIDTH = 68;
const ROW_HEIGHT = 59;
const SMALL_BUTTON_SIZE = 44;
const THUMB_BUTTON_SIZE = 50;
const KNOB_TRAVEL = 34;
/** A finger that moves farther than this does not tap but slide, in pixels. */
const MAX_TAP_TRAVEL = 10;

const MAX_UNREAD_SHOWN = 99;

/** Below this body temperature the button for warming up appears. */
const CHILLY = 33.5;

export class TouchPad {
  root = createElement('div', '', { id: 'touch' });
  private readonly buttons = new Map<ButtonName, HTMLButtonElement>();
  private readonly stick = createElement('div', 'stick');
  private readonly knob = createElement('i');
  /** Shows a new player where the stick is. */
  private readonly ghost = createElement('div', 'ghost');
  private readonly input: Input;
  /** The own place in the ranking, on the button that opens it. */
  private readonly place = createElement('b', 'pl');
  /** Messages that were not read yet, on the button of the chat. */
  private readonly unread = createElement('b', 'un');
  private stickWasUsed = false;
  onVision: () => void = () => {};
  onWheel: () => void = () => {};
  onPause: () => void = () => {};
  onLeague: () => void = () => {};
  onChat: () => void = () => {};
  onSurge: () => void = () => {};

  constructor(input: Input) {
    this.input = input;
    this.stick.innerHTML = CELL;
    this.stick.append(this.knob);
    this.ghost.innerHTML = CELL;
    this.root.append(this.ghost, this.stick);
    for (const definition of HELD_BUTTONS) this.buttons.set(definition.name, this.createHeldButton(definition));
    this.buttons.set(
      'wheel',
      this.createTapButton('thumb', 'wheel', 0, 'controls.wheel', () => this.onWheel()),
    );
    this.buttons.set(
      'vision',
      this.createTapButton('thumb', 'eye', 1, 'controls.vision', () => this.onVision()),
    );
    const league = this.createTapButton('sm', 'queen', 1, 'controls.colony', () => this.onLeague());
    league.append(this.place);
    this.buttons.set('league', league);
    const chat = this.createTapButton('sm', 'chat', 2, 'controls.chat', () => this.onChat());
    chat.classList.add('talk');
    chat.append(this.unread);
    this.buttons.set('chat', chat);
    this.buttons.set('surge', this.createSurgeButton());
    this.createTapButton('sm', 'pause', 0, 'controls.pause', () => this.onPause());
    document.body.append(this.root);
    setVisible(this.root, false);
    const page = document.documentElement;
    onSettings(() => {
      page.style.setProperty('--pk', String(settings.pad));
      page.style.setProperty('--pa', String(settings.padA));
      page.classList.toggle('lefty', settings.lefty);
    });
    const noteChat = () => page.classList.toggle('no-chat', !mayChat());
    onSettings(noteChat);
    onPerson(noteChat);
    input.onStick = (x, y, originX, originY, isHeld) => this.moveStick(x, y, originX, originY, isHeld);
  }

  private moveStick(x: number, y: number, originX: number, originY: number, isHeld: boolean) {
    if (isHeld && !this.stickWasUsed) {
      this.stickWasUsed = true;
      setVisible(this.ghost, false);
    }
    this.stick.classList.toggle('on', isHeld);
    if (!isHeld) return;
    this.stick.style.left = `${originX}px`;
    this.stick.style.top = `${originY}px`;
    this.knob.style.transform = `translate(${x * KNOB_TRAVEL}px,${y * KNOB_TRAVEL}px)`;
  }

  private createButton(className: string, icon: IconName, style: string, label: MessageKey) {
    const button = createElement('button', className, { type: 'button', tabindex: -1, 'aria-label': t(label), style });
    button.innerHTML = CELL + svg(icon);
    this.root.append(button);
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    // otherwise the same touch also clicks on what has come into its place, like the button that closes a window
    button.addEventListener('touchstart', (event) => event.preventDefault(), { passive: false });
    return button;
  }

  /** A button that counts as pressed until the finger leaves it. Sprint switches on and off instead. */
  private createHeldButton({ name, icon, bit, x, y, label }: HeldButtonDefinition) {
    const { input } = this;
    const style = `--x:${x * COLUMN_WIDTH}px;--y:${y * ROW_HEIGHT}px;--s:calc(${BUTTON_SIZE}px*var(--pf,1))`;
    const button = this.createButton('tb big', icon, style, label);
    button.dataset.name = name;
    const press = () => {
      if (name === 'sprint') {
        input.touchButtons ^= bit;
        button.classList.toggle('on', !!(input.touchButtons & bit));
        return;
      }
      if (name === 'dash') input.dash();
      else input.touchButtons |= bit;
      button.classList.add('on');
    };
    const release = () => {
      if (name === 'sprint') return;
      input.touchButtons &= ~bit;
      button.classList.remove('on');
    };
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      try {
        button.setPointerCapture(event.pointerId);
      } catch {
        // An event made by a script has no pointer to capture.
      }
      press();
    });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', release);
    button.addEventListener('lostpointercapture', release);
    return button;
  }

  /** A button that acts once per touch: `sm` at the top of the screen, `thumb` within reach of a thumb. */
  private createTapButton(
    group: 'sm' | 'thumb',
    icon: IconName,
    position: number,
    label: MessageKey,
    onPress: () => void,
  ) {
    const size = group === 'sm' ? `${SMALL_BUTTON_SIZE}px` : `calc(${THUMB_BUTTON_SIZE}px*var(--pf,1))`;
    const button = this.createButton(`tb ${group}`, icon, `--i:${position};--s:${size}`, label);
    if (group === 'thumb') this.pressWithoutSliding(button, onPress);
    else
      button.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        onPress();
      });
    return button;
  }

  /** The drop of royal jelly takes the place of the dance or of warming up. */
  private createSurgeButton() {
    const style = `--x:${2 * COLUMN_WIDTH}px;--y:${2 * ROW_HEIGHT}px;--s:calc(${BUTTON_SIZE}px*var(--pf,1))`;
    const button = this.createButton('tb big lit', 'surge', style, 'controls.surge');
    button.dataset.name = 'surge';
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      this.onSurge();
    });
    return button;
  }

  /** These buttons lie where the thumbs steer and look around: a finger that slides away does that, a tap presses. */
  private pressWithoutSliding(button: HTMLButtonElement, onPress: () => void) {
    let start: { id: number; x: number; y: number } | null = null;
    button.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      start = { id: event.pointerId, x: event.clientX, y: event.clientY };
    });
    button.addEventListener('pointermove', ({ pointerId, clientX, clientY }) => {
      if (start?.id === pointerId && Math.hypot(clientX - start.x, clientY - start.y) > MAX_TAP_TRAVEL) start = null;
    });
    button.addEventListener('pointercancel', () => {
      start = null;
    });
    button.addEventListener('pointerup', ({ pointerId }) => {
      if (start?.id === pointerId) onPress();
      start = null;
    });
    this.input.followFingersOn(button);
  }

  show(on: boolean) {
    setVisible(this.root, on);
    if (!on) for (const button of this.buttons.values()) button.classList.remove('on');
  }

  /** 0: no place yet. */
  showPlace(place: number) {
    setText(this.place, place ? amount(place) : '');
    this.setClass('league', 'ranked', place > 0);
  }

  showUnread(count: number) {
    setText(this.unread, count ? String(Math.min(count, MAX_UNREAD_SHOWN)) : '');
  }

  showSurge(self: SelfState, isReady: boolean) {
    const isTaken = (['dance', 'warm'] as const).some((name) => !this.buttons.get(name)!.hidden);
    this.setVisible('surge', isReady && !isTaken && self.hp > 0);
  }

  private setVisible(name: ButtonName, visible: boolean) {
    setVisible(this.buttons.get(name)!, visible);
  }

  private setClass(name: ButtonName, className: 'lit' | 'dim' | 'ranked', on: boolean) {
    this.buttons.get(name)!.classList.toggle(className, on);
  }

  /**
   * Shows the buttons that are useful now and highlights the recommended ones.
   * foe: an enemy is in reach; hurt: a wounded bee is near; land: a landing place is near; lift: take off now;
   * warm: the task is to warm up; aim: an attack is coming; cool: seconds until the next dash.
   */
  update(
    self: SelfState,
    foe: boolean,
    hurt: boolean,
    land: boolean,
    vision: boolean,
    lift = false,
    warm = false,
    aim = false,
    cool = 0,
  ) {
    const isWrestling = self.mode === Mode.grapple;
    const canAct = self.hp > 0 && self.mode !== Mode.held && self.mode !== Mode.dead && !isWrestling;
    const isFlying = self.mode === Mode.fly;
    const isHornet = self.kind === Kind.hornet;
    const canDance = canAct && !isHornet && (self.mode === Mode.dance || hasFlag(self, Flag.danceReady));
    const canWarm = warm || self.heat < CHILLY || self.mode === Mode.cling;

    for (const name of ALWAYS_USEFUL) this.setVisible(name, canAct);
    this.setVisible('league', !isChild());
    this.setVisible('chat', mayChat());
    this.setVisible('down', canAct && isFlying);
    this.setVisible('attack', canAct && (foe || isHornet));
    this.setVisible('guard', canAct && (foe || hurt || isHornet || hasFlag(self, Flag.holding)));
    this.setVisible('dash', (canAct || isWrestling) && (hasFlag(self, Flag.dash) || cool > 0));
    this.setVisible('dance', canDance);
    this.setVisible('warm', canAct && !canDance && !isFlying && canWarm);

    this.setClass('dash', 'lit', aim && cool <= 0);
    this.setClass('dash', 'dim', cool > 0);

    this.setClass('use', 'lit', !lift && (self.hint > Hint.land || land));
    this.setClass('dance', 'lit', canDance);
    this.setClass('up', 'lit', lift);
    this.setClass('warm', 'lit', warm);
    this.setClass('vision', 'lit', vision);
    // Sprint can also end elsewhere, for example with the menu.
    if (!(this.input.touchButtons & Button.sprint)) this.buttons.get('sprint')!.classList.remove('on');
  }
}

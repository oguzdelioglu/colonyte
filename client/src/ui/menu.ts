// The start screen: the macro scene behind it, on the left the name, the side to play and the button to begin. Nobody has to
// sign up.
import { jobForAge } from '../../../shared/constants.ts';
import type { MeadowPlaces } from '../../../shared/places.ts';
import { calendar } from '../../../shared/seasons.ts';
import { addPlayer, hasRoomBeside } from '../couch/entrance.ts';
import { onDevice } from '../game/device.ts';
import { couch, isHalf, onSeat, seat } from '../game/seat.ts';
import type { Peek, Refusal, RefusalDetails, Session } from '../game/session.ts';
import { dateAndTime, jobName, language, languageInfo, type MessageKey, setLanguage, t } from '../i18n/index.ts';
import { LANGUAGE_CODES, LANGUAGES } from '../i18n/languages.ts';
import { REPO } from '../links.ts';
import { shell } from '../platform/shell.ts';
import { createElement, type IconName, icon, logo, setText, setVisible, usesPad } from './dom.ts';
import { createFamilySummary } from './family/summary.ts';
import { focusOn } from './focus.ts';
import { League } from './league.ts';
import { createLineageWay, type LineageWay } from './lineage/way.ts';
import { pageLink } from './page-link.ts';
import { renew } from './panels/sheet.ts';
import { leagueSheet, loginSheet, openGuideHere, peopleSheet, recoverSheet, settingsSheet } from './panels.ts';
import { isChild, isUnknown, isVisitor, knownPeople, useGuest, useNewPerson } from './people.ts';
import { readyName } from './ready-names.ts';
import { SEASONS } from './seasons.ts';

export { SEASONS } from './seasons.ts';

const SEASON_ICONS = ['flower', 'sun', 'empty', 'snow'] as const;
/** Values of Menu.side. */
const BEE = 0;
const HORNET = 1;
/** Length of the animation that closes the menu. */
const CLOSE_MS = 520;

/** The language button steps through all languages. */
const nextLanguage = () => LANGUAGE_CODES[(LANGUAGE_CODES.indexOf(language()) + 1) % LANGUAGE_CODES.length]!;

const REFUSALS: Record<Refusal, MessageKey> = {
  full: 'app.serverFull',
  nohornet: 'menu.hornetsFull',
  crowded: 'app.networkCrowded',
  banned: 'app.networkBanned',
  lives: 'app.tooManyLives',
  excluded: 'app.excluded',
  kicked: 'app.kicked',
};
/** Picture, name and a small note: the ways out of the start screen look like this. */
const wayContent = (symbol: IconName, name: MessageKey, note: MessageKey) => [
  icon(symbol),
  createElement('span', '', {}, createElement('b', '', {}, t(name)), createElement('small', '', {}, t(note))),
];

/** Why the player is not let in. */
export function refusalText(why: Refusal, { s = 0, until = 0, reason = '' }: RefusalDetails = {}): string {
  const key = why === 'excluded' && !until ? 'app.excludedForGood' : (REFUSALS[why] ?? 'app.unknownReason');
  const text = t(key, { n: Math.max(1, Math.ceil(s / 60)), time: dateAndTime(new Date(until)) });
  return reason ? `${text} ${t('app.reason', { reason })}` : text;
}

export class Menu {
  root = createElement('div', '', { id: 'menu' });
  /** 0: bee, 1: hornet. */
  side = BEE;
  /** Whether the models are ready. */
  ready = false;
  /** Whether the game is connecting. */
  busy = false;
  onPlay: (name: string, side: number) => void = () => {};
  onSide: (side: number) => void = () => {};
  /** The player wants to see the lineage. */
  onLineage: () => void = () => {};
  onTap: () => void = () => {};

  private readonly session: Session;
  private readonly nameInput = createElement('input', '', {
    maxlength: 16,
    autocomplete: 'off',
    autocapitalize: 'words',
    spellcheck: 'false',
    enterkeyhint: 'go',
    id: 'name',
  });
  private readonly playButton = createElement('button', 'btn go', { type: 'submit' });
  /** The note speaks of the connection, and goes away when there is one again. */
  private isNoteAboutConnection = false;
  private readonly note = createElement('p', 'm-note', { role: 'status' });
  /** What awaits the player: a saved bee or hornet, or the next life. */
  private readonly savedLife = createElement('p', 'm-saved');
  /** Season, population and players right now. */
  private readonly worldState = createElement('span', 'now');
  private readonly sideButtons: HTMLButtonElement[] = [];
  /** Places for bees and for hornets. */
  private readonly places = [createElement('em'), createElement('em')] as const;
  private title!: HTMLElement;
  private main!: HTMLElement;
  private league!: League;
  /** Only for players who have one. */
  private lineage!: LineageWay;
  /** Stays empty for everyone who has none. */
  private readonly family = createElement('div', 'm-home');
  /** Where there are ways to sign in, and only for those who have not done it. */
  private loginChip!: HTMLElement;
  /** Another player joins at this screen. */
  private addButton!: HTMLElement;
  /** Left and right edge of the free space between text and ranking, as shares of the width. Null: no ranking there. */
  private freeSpace: readonly [number, number] | null = null;
  /** Progress of loading, 0..1. */
  private loaded = 0;
  private nameWasTyped = false;
  /** The name is an idea of the game. One that the server knows takes its place. */
  private isNameSuggested = false;
  /** The player wants to begin as soon as the models are ready. */
  private isQueued = false;

  constructor(session: Session) {
    this.session = session;
    this.nameInput.value = session.name;
    this.nameInput.addEventListener('input', () => {
      this.nameWasTyped = true;
      this.isNameSuggested = false;
      this.nameInput.closest('.field')?.classList.remove('bad');
    });
    onDevice(() => this.suggestName());
    this.build();
    document.body.append(this.root);
    this.measureSpace();
    addEventListener('resize', () => this.measureSpace());
    let wasHalf = isHalf();
    onSeat(() => {
      if (wasHalf === isHalf()) return;
      wasHalf = isHalf();
      this.build();
    });
  }

  /** Runs again when the language or the player changes. */
  build() {
    this.nameInput.placeholder = t('menu.namePlaceholder');
    this.nameInput.readOnly = isChild();
    this.suggestName();
    this.title = createElement('h1', '', {});
    this.title.innerHTML = logo();
    this.addButton = this.createAddButton();
    this.loginChip = this.createLoginChip();
    this.lineage = createLineageWay(() => {
      this.onTap();
      this.onLineage();
    });
    this.main = this.createMain();
    this.league = new League(this.session);
    this.league.root.classList.add('m-league');
    this.league.onTap = () => this.onTap();
    this.root.replaceChildren(this.createTopBar(), this.main, this.league.root, this.createFooter());
    this.choose(this.side, true);
    this.progress(this.loaded);
    this.refresh();
    this.measureSpace();
  }

  private measureSpace() {
    const left = this.main.getBoundingClientRect().right;
    const board = this.league.root.getBoundingClientRect();
    this.freeSpace = board.width ? [left / innerWidth, board.left / innerWidth] : null;
    setVisible(this.addButton, isHalf() || hasRoomBeside());
  }

  /** Where the insect of the picture has room. */
  room() {
    return this.freeSpace;
  }

  /** Somebody else plays, or the player is called differently now: what stood in the field does not count any more. */
  forgetName() {
    this.nameInput.value = this.session.name;
    this.nameWasTyped = false;
    this.isNameSuggested = false;
  }

  /** Somebody else plays, or the profile has become that of a child. */
  showPerson() {
    if (isChild()) this.side = BEE;
    this.build();
    this.onSide(this.side);
  }

  /** With a gamepad nobody likes to write, and the names of children come from the list. */
  private suggestName() {
    if (!(usesPad() || isChild()) || this.nameInput.value) return;
    this.nameInput.value = readyName();
    this.isNameSuggested = true;
  }

  updateRanking() {
    this.league.update();
  }

  private createTopBar(): HTMLElement {
    const next = nextLanguage();
    const changeLanguage = () => {
      this.onTap();
      setLanguage(nextLanguage());
    };
    const openSettings = () => {
      this.onTap();
      settingsSheet(this.session);
    };
    const openLeague = () => {
      this.onTap();
      leagueSheet(this.session, () => this.onTap());
    };
    return createElement(
      'div',
      'm-top',
      {},
      this.createPersonButton(),
      this.loginChip,
      createElement(
        'button',
        'btn quiet m-chip',
        { type: 'button', onclick: openLeague },
        icon('queen'),
        t('league.title'),
      ),
      createElement(
        'button',
        'btn quiet',
        { type: 'button', 'aria-label': t('pause.language'), onclick: changeLanguage },
        createElement('span', 'whole', {}, LANGUAGES[next].name),
        createElement('span', 'brief', { 'aria-hidden': 'true' }, next.toUpperCase()),
      ),
      createElement(
        'button',
        'btn quiet',
        { type: 'button', 'aria-label': t('pause.settings'), onclick: openSettings },
        icon('gear'),
      ),
      this.createQuitButton(),
    );
  }

  private createLoginChip(): HTMLElement {
    const onclick = () => {
      this.onTap();
      loginSheet(this.session);
    };
    return createElement('button', 'btn quiet m-login', { type: 'button', onclick }, icon('key'), t('login.title'));
  }

  /** Only an app that fills the screen of a computer can be left. Not from a half: somebody may be playing beside it. */
  private createQuitButton(): HTMLElement | null {
    if (!shell?.quit || isHalf()) return null;
    const label = t('menu.quit');
    const onclick = () => shell?.quit?.();
    const attributes = { type: 'button', 'aria-label': label, title: label, onclick };
    return createElement('button', 'btn quiet m-quit', attributes, icon('exit'));
  }

  /** Who plays. Somebody who is alone in this browser only sees the symbol. */
  private createPersonButton(): HTMLElement {
    const open = () => {
      this.onTap();
      peopleSheet(this.session);
    };
    const isOneOfMany = isHalf() || isChild() || isVisitor() || isUnknown() || knownPeople().length > 1;
    const name = isVisitor() ? t('people.guest') : this.session.name || t('people.who');
    return createElement(
      'button',
      `btn quiet m-who${isOneOfMany ? ' named' : ''}`,
      { type: 'button', 'aria-label': t('people.who'), title: t('people.who'), onclick: open },
      icon('friend'),
      isOneOfMany ? createElement('span', '', {}, name) : null,
    );
  }

  private createMain(): HTMLElement {
    const openGuide = (event: Event) => {
      if (openGuideHere(event)) this.onTap();
    };
    return createElement(
      'main',
      'm-main',
      {},
      this.title,
      createElement('p', 'm-tag', {}, t('menu.tagline')),
      createElement('p', 'm-intro', {}, t('menu.intro')),
      this.createForm(),
      createElement(
        'div',
        'm-ways',
        {},
        this.lineage.root,
        this.family,
        createElement(
          'a',
          'm-guide',
          { href: languageInfo().guidePath, onclick: openGuide },
          ...wayContent('book', 'menu.guide', 'menu.guideNote'),
        ),
        this.addButton,
      ),
    );
  }

  /** The way to a second player, or in a half back to one. */
  private createAddButton(): HTMLElement {
    const onclick = () => {
      this.onTap();
      if (!isHalf()) addPlayer();
      else if (seat) couch?.close(seat);
    };
    const content = isHalf()
      ? wayContent('exit', 'couch.closeHalf', 'couch.closeHalfNote')
      : wayContent('gamepad', 'couch.play', 'couch.playNote');
    return createElement('button', 'm-guide m-add', { type: 'button', onclick }, ...content);
  }

  private createForm(): HTMLElement {
    const onsubmit = (event: Event) => {
      event.preventDefault();
      this.submit();
    };
    return createElement(
      'form',
      'm-form',
      { onsubmit },
      createElement(
        'div',
        'field',
        {},
        createElement('label', '', { for: this.nameInput.id }, t('menu.nameLabel')),
        this.nameInput,
        this.createDice(),
      ),
      isChild() ? createElement('p', 'm-child', {}, icon('star'), t('people.childHint')) : this.createSides(),
      this.note,
      createElement('div', 'm-go', {}, this.playButton, this.savedLife),
    );
  }

  private createSides(): HTMLElement {
    return createElement(
      'div',
      'pick',
      { role: 'radiogroup', 'aria-label': t('menu.chooseSide') },
      this.createSideButton(BEE, 'menu.bee', 'menu.beeNote'),
      this.createSideButton(HORNET, 'menu.hornet', 'menu.hornetNote'),
    );
  }

  /** Another name at random. */
  private createDice() {
    const roll = () => {
      this.onTap();
      this.nameInput.value = readyName(this.nameInput.value);
      this.nameInput.dispatchEvent(new Event('input'));
    };
    const label = t('menu.otherName');
    return createElement(
      'button',
      'dice',
      { type: 'button', 'aria-label': label, title: label, onclick: roll },
      icon('dice'),
    );
  }

  private createSideButton(side: typeof BEE | typeof HORNET, name: MessageKey, note: MessageKey) {
    const button = createElement(
      'button',
      'side',
      { type: 'button', role: 'radio', 'data-k': side, onclick: () => this.choose(side) },
      createElement('b', '', {}, t(name)),
      createElement('span', '', {}, t(note)),
      this.places[side],
    );
    this.sideButtons[side] = button;
    return button;
  }

  private createFooter(): HTMLElement {
    const recover = () => {
      this.onTap();
      recoverSheet(this.session);
    };
    return createElement(
      'footer',
      'm-foot',
      {},
      this.worldState,
      createElement(
        'a',
        'link src',
        { href: REPO, target: '_blank', rel: 'noopener', 'data-pad': 'no' },
        icon('github'),
        t('menu.source'),
      ),
      pageLink('privacy', 'menu.privacy'),
      pageLink('terms', 'menu.terms'),
      createElement('button', 'link', { type: 'button', onclick: recover }, t('account.enter')),
    );
  }

  choose(side: number, quiet = false) {
    if (!quiet) this.onTap();
    this.side = side;
    this.sideButtons.forEach((button, index) => {
      button.setAttribute('aria-checked', String(index === side));
      button.tabIndex = index === side ? 0 : -1;
    });
    this.say('');
    this.refresh();
    this.onSide(side);
  }

  /** Progress of loading, 0..1. The logotype fills with it. */
  progress(share: number) {
    this.loaded = share;
    this.title.style.setProperty('--p', String(share));
    if (!this.ready) this.updatePlayButton();
  }

  private updatePlayButton() {
    this.playButton.classList.toggle('wait', !this.ready || this.busy);
    this.playButton.style.setProperty('--p', this.busy ? '100%' : `${Math.round(this.loaded * 100)}%`);
    setText(this.playButton, this.playButtonText());
  }

  private playButtonText(): string {
    if (this.busy) return t('menu.connecting');
    if (!this.ready) return t('app.loadingPercent', { percent: Math.round(this.loaded * 100) });
    if (this.side === HORNET) return t('menu.playHornet');
    return t(this.session.peek?.me?.bee ? 'menu.wakeUp' : 'menu.play');
  }

  setReady() {
    this.ready = true;
    this.loaded = 1;
    // the server may have answered while the page was still loading
    this.refresh();
    if (this.isQueued) this.submit();
  }

  /** Shows a message under the form. */
  say(message: string, bad = false) {
    this.isNoteAboutConnection = false;
    this.note.className = `m-note${bad ? ' err' : ''}`;
    setText(this.note, message);
  }

  submit() {
    if (this.busy) return;
    this.suggestName();
    const name = this.nameInput.value.trim();
    if (!name) {
      this.askForName();
      return;
    }
    if (this.side === HORNET && this.isHornetSideFull()) {
      this.say(t('menu.hornetsFull'), true);
      return;
    }
    this.onTap();
    if (!this.ready) {
      this.isQueued = true;
      return;
    }
    this.isQueued = false;
    this.nameInput.blur();
    // whoever begins without saying who they are is new here
    if (isUnknown() && !useNewPerson(false)) useGuest();
    this.busy = true;
    this.updatePlayButton();
    this.onPlay(name, this.side);
  }

  private askForName() {
    const field = this.nameInput.closest<HTMLElement>('.field')!;
    field.classList.remove('bad');
    // Reading the layout restarts the animation.
    void field.offsetWidth;
    field.classList.add('bad');
    this.say(t('menu.nameMissing'), true);
    if (!usesPad()) focusOn(this.nameInput);
  }

  private isHornetSideFull(): boolean {
    const hornets = this.session.peek?.places.hornets;
    return !!hornets && hornets.taken >= hornets.total;
  }

  /** Shows the latest state of the server: saved life, places for hornets, season and population. */
  refresh() {
    const { peek } = this.session;
    const savedName = peek?.me?.name;
    const hasOwnName = this.nameWasTyped || (this.nameInput.value && !this.isNameSuggested);
    if (savedName && !hasOwnName) {
      this.nameInput.value = savedName;
      this.isNameSuggested = false;
    }
    if (peek) this.updatePlaces(peek.places);
    this.sideButtons[HORNET]?.setAttribute('aria-disabled', String(this.isHornetSideFull()));
    const savedLife = this.savedLifeText(peek?.me ?? null);
    this.savedLife.textContent = savedLife;
    setVisible(this.savedLife, !!savedLife);
    this.updateLineage(peek?.me ?? null);
    setVisible(this.loginChip, this.session.loginWays.length > 0 && !this.session.isSigned);
    const family = peek?.me?.family;
    renew(this.family, family ? [createFamilySummary(family)] : []);
    if (peek) this.updateWorldState(peek);
    this.updateRanking();
    const obstacle = this.obstacleText();
    if (obstacle) {
      this.say(obstacle, true);
      this.isNoteAboutConnection = true;
    } else if (this.isNoteAboutConnection) this.say('');
    this.updatePlayButton();
  }

  /** What keeps the player from the server, or ''. */
  private obstacleText(): string {
    const { sentAway, status } = this.session;
    if (sentAway) return refusalText(sentAway.why, sentAway);
    if (status === 'version') return t('app.updateNote');
    return status === 'offline' ? t('menu.serverUnreachable') : '';
  }

  /** How full the meadow is on both sides. More players bring more places. */
  private updatePlaces({ bees, hornets }: MeadowPlaces) {
    for (const [side, { taken, total }] of [bees, hornets].entries()) {
      const label = this.places[side]!;
      setText(label, t('menu.places', { taken, total }));
      label.style.setProperty('--v', String(total ? taken / total : 1));
    }
  }

  /** The button waits for the models, because the insect stands beside the window. */
  private updateLineage(me: Peek['me']) {
    const { root, show } = this.lineage;
    setVisible(root, !!me?.kin);
    root.disabled = !this.ready || this.busy;
    if (me) show({ points: me.pts, free: this.side === HORNET ? me.free.hornet : me.free.bee });
  }

  private savedLifeText(me: Peek['me']): string {
    if (!me) return '';
    if (this.side === HORNET) return me.hornet ? t('menu.savedHornet') : '';
    if (me.bee) {
      const { age } = me.bee;
      return t('menu.savedBee', { day: Math.floor(age) + 1, job: jobName(jobForAge(age)) });
    }
    return me.lives > 0 ? t('lifeCard.life', { n: me.lives + 1 }) : '';
  }

  private updateWorldState(peek: Peek) {
    const season = Math.floor(calendar(peek.now).season);
    const players = peek.players ? t('menu.playersOnline', { n: peek.players }) : '';
    const bots = t('menu.bots', { n: Math.max(0, peek.col.bees + peek.col.hornets - peek.players) });
    const bees = t('status.bees', { n: peek.col.pop });
    this.worldState.replaceChildren(
      icon(SEASON_ICONS[season]!),
      createElement('span', '', {}, [t(SEASONS[season]!), bees, players, bots].filter(Boolean).join(' · ')),
    );
  }

  open() {
    this.busy = false;
    this.root.classList.remove('out');
    setVisible(this.root, true);
    this.updatePlayButton();
  }

  close() {
    this.root.classList.add('out');
    setTimeout(() => {
      if (this.root.classList.contains('out')) setVisible(this.root, false);
    }, CLOSE_MS);
  }

  get visible() {
    return !this.root.hidden && !this.root.classList.contains('out');
  }
}

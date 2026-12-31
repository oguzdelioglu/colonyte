// The display during the game. This class puts its parts together and updates them; the parts are in ./hud.
import { Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../shared/protocol.ts';
import type { GameClient } from '../game/game.ts';
import type { Colony, Session } from '../game/session.ts';
import { onLanguageChange, t } from '../i18n/index.ts';
import { Choice } from './choice.ts';
import { createElement, HEXAGON_PATH, type IconName, setVisible } from './dom.ts';
import { type Announcement, AnnouncementStage } from './fest.ts';
import { FoeMarks } from './foes.ts';
import { ColonyInfo } from './hud/colony-info.ts';
import { Compass } from './hud/compass.ts';
import type { HudContext } from './hud/context.ts';
import { CoveredBoxes } from './hud/covered-boxes.ts';
import { DamageFeedback } from './hud/damage.ts';
import { introduceEnemies } from './hud/enemy-introductions.ts';
import { EvadeWarning } from './hud/evade-warning.ts';
import { EventStrip } from './hud/event-strip.ts';
import { Gauges } from './hud/gauges.ts';
import { KeyHints } from './hud/key-hints.ts';
import { NameTags } from './hud/name-tags.ts';
import { listenToServer } from './hud/server-events.ts';
import { SprayWarning } from './hud/spray-warning.ts';
import { StatusScreens } from './hud/status-screens.ts';
import { DANGER_SIGNAL } from './hud/symbols.ts';
import { TaskCard } from './hud/task-card.ts';
import { Tips } from './hud/tips.ts';
import { Toasts, type ToastTone } from './hud/toasts.ts';
import { WorkPrompt } from './hud/work-prompt.ts';
import { WorldMap } from './hud/world-map.ts';
import { WorldMarkers } from './hud/world-markers.ts';
import { ZoneTitle } from './hud/zone-title.ts';
import { area } from './place.ts';
import { hasFlag } from './player-state.ts';
import { onSettings, settings } from './store.ts';

export { DUTY_ICON, SIGNAL_LOOKS } from './hud/symbols.ts';

/** Parts that do not need every frame are updated this often. */
const SLOW_UPDATE_SECONDS = 0.08;
/** While a pursuer is this near, only urgent announcements appear. */
const DANGER_DISTANCE = 160;

/** The shape of a comb cell, to which the gauges are clipped. */
function createClipPath(): HTMLElement {
  const holder = createElement('div');
  holder.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><clipPath id="hx"><path d="${HEXAGON_PATH}"/></clipPath></defs></svg>`;
  return holder;
}

export class Hud {
  root = createElement('div', 'off', { id: 'hud' });
  readonly choice = new Choice();
  /** For sounds and vibration. */
  onCue: (name: string, v?: number) => void = () => {};
  /** The player wants to go on in this tab. */
  onContinueHere: () => void = () => {};
  /** The player asked for another task. */
  onSkip: () => void = () => {};
  /** Whether a landing place is near. */
  canLand = false;
  /** The lesson is to take off: the button for it should stand out. */
  shouldTakeOff = false;

  private readonly game: GameClient;
  private readonly session: Session;
  private readonly context: HudContext;
  private readonly toasts = new Toasts();
  private readonly fest = new AnnouncementStage();
  private readonly foeMarks: FoeMarks;
  private readonly worldMarkers: WorldMarkers;
  private readonly nameTags: NameTags;
  private readonly damage: DamageFeedback;
  private readonly evadeWarning: EvadeWarning;
  private readonly gauges: Gauges;
  private readonly taskCard: TaskCard;
  private readonly compass: Compass;
  private readonly map: WorldMap;
  private readonly eventStrip: EventStrip;
  private readonly zoneTitle: ZoneTitle;
  private readonly colonyInfo: ColonyInfo;
  private readonly tips: Tips;
  private readonly workPrompt: WorkPrompt;
  private readonly keyHints: KeyHints;
  private readonly statusScreens: StatusScreens;
  private readonly sprayWarning: SprayWarning;
  private readonly covered = new CoveredBoxes(() => this.coveringElements());
  /** State of the connection. */
  private readonly connection = createElement('div', 'net');
  private untilSlowUpdate = 0;

  constructor(game: GameClient, session: Session) {
    this.game = game;
    this.session = session;
    const context: HudContext = {
      game,
      session,
      root: this.root,
      toasts: this.toasts,
      fest: this.fest,
      time: 0,
      isShown: false,
      cue: (name, value) => this.onCue(name, value),
    };
    this.context = context;
    this.foeMarks = new FoeMarks(game);
    this.worldMarkers = new WorldMarkers(context);
    this.nameTags = new NameTags(context);
    this.damage = new DamageFeedback(context);
    this.evadeWarning = new EvadeWarning(context);
    this.gauges = new Gauges(context);
    this.taskCard = new TaskCard(context, this.choice, () => this.onSkip());
    this.compass = new Compass(context);
    this.map = new WorldMap(context);
    this.eventStrip = new EventStrip(context);
    this.zoneTitle = new ZoneTitle(context);
    this.colonyInfo = new ColonyInfo(context);
    this.tips = new Tips(context);
    this.workPrompt = new WorkPrompt(context, this.tips);
    this.keyHints = new KeyHints(context);
    this.statusScreens = new StatusScreens(context, () => this.help());
    this.sprayWarning = new SprayWarning(context);

    this.fest.onBusy = (on) => this.root.classList.toggle('festive', on);
    this.fest.onShow = (fest) => this.cueAnnouncement(fest);
    this.choice.onOpen = (kind) => this.onCue(kind);
    this.choice.onShut = (same) => {
      if (same) this.taskCard.refresh(true);
    };
    setVisible(this.connection, false);
    this.build();
    document.body.append(this.root);
    onLanguageChange(() => {
      this.build();
      this.colony(this.session.colony);
    });
    listenToServer(context, {
      choice: this.choice,
      colonyInfo: this.colonyInfo,
      damage: this.damage,
      evadeWarning: this.evadeWarning,
      eventStrip: this.eventStrip,
      foeMarks: this.foeMarks,
      gauges: this.gauges,
      sprayWarning: this.sprayWarning,
      taskCard: this.taskCard,
      tips: this.tips,
      workPrompt: this.workPrompt,
    });
    game.net.listen('welcome', () => this.reset());
    this.followSettings();
  }

  private cueAnnouncement({ kind }: Announcement) {
    if (kind === 'duty') this.onCue('duty');
    else if (kind === 'urgent' || kind === 'enemy') this.onCue('warn');
  }

  private followSettings() {
    let shownKeys = JSON.stringify(settings.keys);
    onSettings(() => {
      const page = document.documentElement;
      page.style.setProperty('--hz', String(settings.hud));
      page.classList.toggle('no-compass', !settings.compass);
      page.classList.toggle('cb', settings.cb);
      page.classList.toggle('calm', settings.calm);
      if (!settings.tips) this.tips.hide();
      const keys = JSON.stringify(settings.keys);
      if (keys !== shownKeys) {
        shownKeys = keys;
        this.build();
      }
    });
  }

  /** Creates everything that contains texts or keys. Runs again when the language or the keys change. */
  private build() {
    const builtParts = [
      this.gauges,
      this.evadeWarning,
      this.taskCard,
      this.colonyInfo,
      this.map,
      this.workPrompt,
      this.damage,
      this.statusScreens,
    ];
    for (const part of builtParts) part.build();
    // Later elements cover earlier ones.
    this.root.replaceChildren(
      createClipPath(),
      this.evadeWarning.root,
      this.foeMarks.root,
      this.worldMarkers.root,
      this.nameTags.root,
      ...this.damage.arrows,
      this.damage.hitMark,
      this.gauges.cells,
      this.gauges.life,
      this.taskCard.root,
      createElement('div', 'compass', {}, this.compass.canvas),
      this.eventStrip.root,
      this.zoneTitle.root,
      this.colonyInfo.corner,
      this.map.small,
      this.choice.root,
      this.workPrompt.root,
      this.workPrompt.grade,
      this.keyHints.root,
      this.tips.root,
      this.fest.root,
      this.toasts.root,
      this.map.large,
      ...this.statusScreens.roots,
      this.connection,
    );
    this.statusScreens.hide();
    for (const element of [this.workPrompt.root, this.evadeWarning.root, this.zoneTitle.root])
      setVisible(element, false);
    this.eventStrip.rebuild();
    this.keyHints.reset();
    this.colonyInfo.reopenPanel();
    this.taskCard.refresh(false);
  }

  /** A new life begins. */
  private reset() {
    this.choice.clear();
    this.eventStrip.stop();
    this.evadeWarning.endPraise();
    this.zoneTitle.reset();
    this.taskCard.reset();
    this.fest.clear();
    this.foeMarks.clear();
    this.tips.reset();
    this.worldMarkers.clear();
  }

  show(on: boolean) {
    this.context.isShown = on;
    this.toasts.isEnabled = on;
    this.root.classList.toggle('off', !on);
    if (on) return;
    this.choice.clear();
    this.statusScreens.hide();
    setVisible(this.evadeWarning.root, false);
    this.colonyInfo.closePanel();
    this.map.toggle(false);
  }

  /** Shows the state of the connection, or hides it when the message is empty. here: offer to go on in this tab. */
  status(message: string, here = false) {
    this.connection.replaceChildren();
    setVisible(this.connection, !!message);
    if (!message) return;
    this.connection.append(message);
    if (here) {
      const onclick = () => this.onContinueHere();
      this.connection.append(createElement('button', 'btn go', { type: 'button', onclick }, t('app.continueHere')));
    }
  }

  /** The wounded player calls for help. */
  help() {
    this.session.help();
    this.onCue('sig', DANGER_SIGNAL);
  }

  /** A message with the same key takes the place of the one that is still visible. */
  toast(message: string, symbol: IconName, tone: ToastTone = '', seconds = 4, key = '') {
    this.toasts.show(message, symbol, { tone, seconds, key });
  }

  colony(colony: Colony | null) {
    this.colonyInfo.update(colony);
  }

  /** Whether the large map covers the picture. */
  get isMapOpen() {
    return this.map.isOpen;
  }

  toggleMap() {
    this.colonyInfo.closePanel();
    this.map.toggle();
  }

  toggleColony() {
    this.map.toggle(false);
    this.colonyInfo.togglePanel();
  }

  update(dt: number) {
    this.context.time += dt;
    const { self } = this.game.net;
    if (!self || !this.context.isShown) return;
    const isInside = hasFlag(self, Flag.inside);
    const isHelpless = self.mode === Mode.dead || self.hp <= 0 || self.mode === Mode.held;
    this.tips.updateTime(dt, isHelpless);

    const hasPrompt = this.workPrompt.update(self);
    this.canLand = this.workPrompt.canLand;
    this.shouldTakeOff = this.keyHints.shouldTakeOff(self);
    this.keyHints.update(self, isInside, hasPrompt);
    this.statusScreens.update(self);
    this.updateMarkers(self, dt, isHelpless);
    this.evadeWarning.update(self, dt);
    this.choice.update(dt);
    this.root.classList.toggle('choosing', !!this.choice.open);
    this.fest.hold = (this.game.threats.hunter?.distance ?? 1e9) < DANGER_DISTANCE || self.mode === Mode.held;
    this.fest.update(dt);
    this.taskCard.updateTime(dt);

    this.untilSlowUpdate -= dt;
    if (this.untilSlowUpdate > 0) return;
    this.untilSlowUpdate = SLOW_UPDATE_SECONDS;
    this.updateSlowParts(self, isInside);
  }

  private updateMarkers(self: SelfState, dt: number, isHelpless: boolean) {
    this.covered.update(dt);
    // The markers share the area, so that they keep their distance from each other.
    const markerArea = area(this.game, this.covered.boxes);
    const isDead = self.mode === Mode.dead;
    this.worldMarkers.update(self, isHelpless, markerArea);
    this.foeMarks.update(dt, markerArea, isDead || self.hp <= 0);
    this.nameTags.update(self, isDead);
  }

  private updateSlowParts(self: SelfState, isInside: boolean) {
    this.eventStrip.update();
    this.zoneTitle.update(self, isInside, SLOW_UPDATE_SECONDS);
    this.gauges.update(self, isInside);
    this.taskCard.updateProgress();
    if (self.kind !== Kind.hornet) introduceEnemies(this.context, this.tips);
    this.sprayWarning.update(self);
    if (settings.compass) this.compass.update(self, isInside);
    this.map.update(self, isInside);
    this.tips.update(self, isInside);
  }

  /** Elements that markers must not go under, in groups that count as one box. */
  private coveringElements(): Element[][] {
    const messages = this.fest.busy ? this.fest.root : this.toasts.root;
    return [
      [this.taskCard.root],
      [this.eventStrip.root],
      [this.choice.root],
      [this.zoneTitle.root],
      [this.map.small],
      [this.gauges.cells, this.gauges.life],
      [...messages.children],
      ...[...document.querySelectorAll('#touch .tb')].map((button) => [button]),
    ];
  }
}

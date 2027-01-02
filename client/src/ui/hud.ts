// The display during the game. This class puts its parts together and updates them; the parts are in ./hud.
import { Mode } from '../../../shared/actions.ts';
import { Kind } from '../../../shared/constants.ts';
import { Flag, type SelfState } from '../../../shared/protocol.ts';
import type { GameClient } from '../game/game.ts';
import { type RankNews, RankTracker } from '../game/rank-tracker.ts';
import type { Colony, Session } from '../game/session.ts';
import { onLanguageChange, t, tierName } from '../i18n/index.ts';
import { Choice } from './choice.ts';
import { createElement, HEXAGON_PATH, type IconName, setVisible, usesKeys } from './dom.ts';
import { type Announcement, AnnouncementStage } from './fest.ts';
import { FoeMarks } from './foes.ts';
import { ChatBox } from './hud/chat-box.ts';
import { ColonyInfo } from './hud/colony-info.ts';
import { Compass } from './hud/compass.ts';
import { isInContest } from './hud/contest.ts';
import type { HudContext } from './hud/context.ts';
import { Countdown } from './hud/countdown.ts';
import { CoveredBoxes } from './hud/covered-boxes.ts';
import { DamageFeedback } from './hud/damage.ts';
import { introduceEnemies } from './hud/enemy-introductions.ts';
import { EvadeWarning } from './hud/evade-warning.ts';
import { EventStrip } from './hud/event-strip.ts';
import { FamilyCorner } from './hud/family-corner.ts';
import { FamilyHerald } from './hud/family-news.ts';
import { FlightNote } from './hud/flight-note.ts';
import { Gauges } from './hud/gauges.ts';
import { HaulChip } from './hud/haul-chip.ts';
import { JointHerald } from './hud/joint-news.ts';
import { KeyHints } from './hud/key-hints.ts';
import { LineageNews } from './hud/lineage-news.ts';
import { LoadFlights } from './hud/load-flights.ts';
import { NameTags } from './hud/name-tags.ts';
import { PartyPanel } from './hud/party-panel.ts';
import { ResultNews } from './hud/result-news.ts';
import { Scoreboard } from './hud/scoreboard.ts';
import { listenToServer } from './hud/server-events.ts';
import { SmellMeter } from './hud/smell-meter.ts';
import { SprayWarning } from './hud/spray-warning.ts';
import { StatusScreens } from './hud/status-screens.ts';
import { DANGER_SIGNAL } from './hud/symbols.ts';
import { TaskCard } from './hud/task-card.ts';
import { TaskReport } from './hud/task-report.ts';
import { Tips } from './hud/tips.ts';
import { Toasts, type ToastTone } from './hud/toasts.ts';
import { WorkPrompt } from './hud/work-prompt.ts';
import { WorldMap } from './hud/world-map.ts';
import { WorldMarkers } from './hud/world-markers.ts';
import { ZoneTitle } from './hud/zone-title.ts';
import { isChild } from './people.ts';
import { area } from './place.ts';
import { hasFlag } from './player-state.ts';
import { onSettings, settings } from './store.ts';

export { DUTY_ICON, SIGNAL_LOOKS } from './hud/symbols.ts';

/** Parts that do not need every frame are updated this often. */
const SLOW_UPDATE_SECONDS = 0.08;
/** While a pursuer is this near, only urgent announcements appear. */
const DANGER_DISTANCE = 160;

/** Someone who is passed again and again hears of it only this often. */
const RANK_LOSS_PAUSE_SECONDS = 60;

function rankNewsText(news: RankNews): string {
  const { place } = news;
  switch (news.kind) {
    case 'first':
      return t('notices.rankFirst');
    case 'entered':
      return t('notices.rankEntered', { place });
    case 'tier':
      return t('notices.rankTier', { tier: tierName(news.tier), place });
    case 'lost':
      return t('notices.rankLost', { name: news.name, place });
    case 'passed':
      if (news.places > 1) return t('notices.rankClimbed', { n: news.places, place });
      return t('notices.rankPassed', { name: news.name, place });
  }
}

/** The key caps in all texts depend on these. */
const capSettings = () => JSON.stringify([settings.keys, settings.padKeys, settings.padLook, settings.padSwap]);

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
  /** The player touched the list of the party. */
  onParty: () => void = () => {};
  /** Whether a landing place is near. */
  canLand = false;
  /** The lesson or the prompt says to take off: the button for it should stand out. */
  shouldTakeOff = false;

  /** During the tour of the screen nothing new appears, and the small map is visible everywhere. */
  private isOnTour = false;
  private readonly game: GameClient;
  private readonly session: Session;
  private readonly context: HudContext;
  private readonly toasts = new Toasts();
  private readonly fest = new AnnouncementStage();
  private readonly foeMarks: FoeMarks;
  private readonly worldMarkers: WorldMarkers;
  private readonly nameTags: NameTags;
  private readonly familyCorner: FamilyCorner;
  private readonly damage: DamageFeedback;
  private readonly evadeWarning: EvadeWarning;
  private readonly gauges: Gauges;
  private readonly taskCard: TaskCard;
  private readonly taskReport: TaskReport;
  private readonly compass: Compass;
  private readonly map: WorldMap;
  private readonly eventStrip: EventStrip;
  private readonly haulChip = new HaulChip();
  private readonly zoneTitle: ZoneTitle;
  private readonly colonyInfo: ColonyInfo;
  private readonly partyPanel: PartyPanel;
  readonly chat: ChatBox;
  private readonly rankTracker = new RankTracker();
  private readonly lineageNews: LineageNews;
  private readonly familyHerald: FamilyHerald;
  private readonly resultNews: ResultNews;
  private readonly scoreboard: Scoreboard;
  private readonly tips: Tips;
  private readonly workPrompt: WorkPrompt;
  private readonly loadFlights: LoadFlights;
  private readonly countdown: Countdown;
  private readonly flightNote: FlightNote;
  private readonly smellMeter: SmellMeter;
  private readonly keyHints: KeyHints;
  private readonly statusScreens: StatusScreens;
  private readonly sprayWarning: SprayWarning;
  private readonly covered = new CoveredBoxes(() => this.coveringElements());
  /** Everything at the top of the screen, see createGroups. */
  private groups: HTMLElement = createElement('div');
  /** State of the connection. */
  private readonly connection = createElement('div', 'net');
  private untilSlowUpdate = 0;
  /** Being passed is not mentioned before this time. */
  private nextRankLossAt = 0;
  /** The last change of the own place, which waits for a quiet moment. */
  private rankNews: RankNews | null = null;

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
    this.familyCorner = new FamilyCorner(context);
    this.damage = new DamageFeedback(context);
    this.evadeWarning = new EvadeWarning(context);
    this.gauges = new Gauges(context);
    this.taskCard = new TaskCard(context, this.choice, () => this.onSkip());
    this.taskReport = new TaskReport(context, this.taskCard);
    this.compass = new Compass(context);
    this.map = new WorldMap(context);
    this.eventStrip = new EventStrip(context);
    this.zoneTitle = new ZoneTitle(context);
    this.colonyInfo = new ColonyInfo(context);
    this.scoreboard = new Scoreboard(context, this.rankTracker, () => this.onCue('tap'));
    this.partyPanel = new PartyPanel(context, () => this.onParty());
    this.chat = new ChatBox(context, () => [...this.groups.children].flatMap(({ children }) => [...children]));
    this.tips = new Tips(context);
    this.workPrompt = new WorkPrompt(context, this.tips);
    this.loadFlights = new LoadFlights(context, this.gauges);
    this.countdown = new Countdown(context);
    this.flightNote = new FlightNote(context);
    this.smellMeter = new SmellMeter(context);
    this.keyHints = new KeyHints(context);
    this.statusScreens = new StatusScreens(context, () => this.help());
    this.sprayWarning = new SprayWarning(context);
    this.lineageNews = new LineageNews(context);
    this.familyHerald = new FamilyHerald(context);
    this.resultNews = new ResultNews(context);

    this.fest.onBusy = (on) => this.root.classList.toggle('festive', on);
    this.fest.onShow = (fest) => this.cueAnnouncement(fest);
    this.choice.ownPerks = () => game.perks;
    this.choice.isHornet = () => session.kind === Kind.hornet;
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
      damage: this.damage,
      evadeWarning: this.evadeWarning,
      eventStrip: this.eventStrip,
      familyHerald: this.familyHerald,
      foeMarks: this.foeMarks,
      gauges: this.gauges,
      haulChip: this.haulChip,
      jointHerald: new JointHerald(context, this.countdown),
      lineageNews: this.lineageNews,
      resultNews: this.resultNews,
      sprayWarning: this.sprayWarning,
      taskCard: this.taskCard,
      tips: this.tips,
      workPrompt: this.workPrompt,
      updateColony: (colony) => this.colony(colony),
    });
    game.net.listen('welcome', () => this.reset());
    this.followRanking();
    this.followSettings();
  }

  private followRanking() {
    const { session } = this;
    if (session.ranking) this.rankTracker.update(session.ranking);
    this.game.net.listen('ranking', (ranking) => {
      this.rankNews = this.rankTracker.update(ranking) ?? this.rankNews;
      this.colonyInfo.update(session.colony);
      this.scoreboard.update();
    });
  }

  /** Tells of a new place in the ranking, unless the player has an enemy or an announcement to look at. */
  private tellRankNews(self: SelfState) {
    const news = this.rankNews;
    if (!news || this.fest.hold || this.fest.busy || self.hp <= 0 || self.mode === Mode.dead) return;
    this.rankNews = null;
    const { place } = news;
    const isLoss = news.kind === 'lost';
    if (isLoss && this.context.time < this.nextRankLossAt) return;
    this.nextRankLossAt = this.context.time + RANK_LOSS_PAUSE_SECONDS;
    this.toast(rankNewsText(news), 'queen', isLoss ? '' : 'good', 6, 'rank');
    this.onCue(isLoss ? 'soft' : 'level', place);
  }

  private cueAnnouncement({ kind }: Announcement) {
    if (kind === 'duty' || kind === 'tale') this.onCue('duty');
    else if (kind === 'urgent' || kind === 'enemy') this.onCue('warn');
  }

  private followSettings() {
    let shownCaps = capSettings();
    onSettings(() => {
      const page = document.documentElement;
      page.style.setProperty('--hz', String(settings.hud));
      page.classList.toggle('no-compass', !settings.compass);
      page.classList.toggle('no-minimap', !settings.minimap);
      page.classList.toggle('cb', settings.cb);
      page.classList.toggle('calm', settings.calm);
      if (!settings.tips) this.tips.hide();
      const caps = capSettings();
      if (caps === shownCaps) return;
      shownCaps = caps;
      this.build();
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
      this.flightNote,
      this.damage,
      this.statusScreens,
    ];
    for (const part of builtParts) part.build();
    this.groups = this.createGroups();
    // Later elements cover earlier ones.
    this.root.replaceChildren(
      createClipPath(),
      this.covered.safeArea,
      this.evadeWarning.root,
      this.foeMarks.root,
      this.worldMarkers.root,
      this.familyCorner.root,
      this.nameTags.root,
      ...this.damage.arrows,
      this.damage.hitMark,
      this.colonyInfo.corner,
      this.groups,
      this.loadFlights.root,
      this.workPrompt.root,
      this.workPrompt.grade,
      this.countdown.root,
      this.flightNote.root,
      this.smellMeter.root,
      this.keyHints.root,
      this.chat.root,
      this.map.large,
      this.scoreboard.root,
      ...this.statusScreens.roots,
      this.connection,
    );
    this.statusScreens.hide();
    for (const element of [this.workPrompt.root, this.flightNote.root, this.evadeWarning.root, this.zoneTitle.root])
      setVisible(element, false);
    this.eventStrip.rebuild();
    this.haulChip.rebuild();
    this.keyHints.reset();
    this.partyPanel.rebuild();
    this.scoreboard.rebuild();
    this.chat.rebuild();
    this.taskCard.refresh(false);
  }

  /** On touch screens these groups are laid out beside and below each other, so that nothing covers anything else. */
  private createGroups(): HTMLElement {
    const { gauges, colonyInfo, map, eventStrip, haulChip, choice, fest, zoneTitle, toasts, tips, statusScreens } =
      this;
    gauges.life.append(colonyInfo.clock);
    const group = (name: string, ...parts: Node[]) => createElement('div', name, {}, ...parts);
    return group(
      'hud-top',
      group('hud-own', this.taskCard.root, group('hud-body', gauges.cells, gauges.life), this.partyPanel.root),
      group('hud-extra', eventStrip.root, haulChip.root, choice.root),
      group('hud-side', map.small),
      group(
        'hud-news',
        group('compass', this.compass.canvas),
        statusScreens.ballRoot,
        fest.root,
        zoneTitle.root,
        toasts.root,
        tips.root,
      ),
    );
  }

  /** A new life begins. */
  private reset() {
    this.rankNews = null;
    this.lineageNews.reset();
    this.familyHerald.reset();
    this.resultNews.reset();
    this.chat.reset();
    this.choice.clear();
    this.countdown.stop();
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
    this.taskReport.update();
    if (on) return;
    this.choice.clear();
    this.statusScreens.hide();
    setVisible(this.evadeWarning.root, false);
    this.closePanels();
  }

  /** Closes the league, the large map and the chat. */
  closePanels() {
    this.chat.close();
    this.scoreboard.toggle(false);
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
    this.scoreboard.update();
  }

  /** Whether the large map covers the picture. */
  get isMapOpen() {
    return this.map.isOpen;
  }

  setOnTour(isOnTour: boolean) {
    this.isOnTour = isOnTour;
    this.map.isOnTour = isOnTour;
    this.tips.isOnTour = isOnTour;
    if (isOnTour) {
      this.closePanels();
      this.tips.hide();
      this.choice.fold();
    }
  }

  toggleMap() {
    this.scoreboard.toggle(false);
    this.map.toggle();
  }

  /** Whether the panel with the league and the colony is open. */
  get isBoardOpen() {
    return this.scoreboard.isOpen;
  }

  /** Children have no place in the league. */
  toggleBoard() {
    if (isChild()) return;
    this.map.toggle(false);
    this.scoreboard.toggle();
  }

  /** Moves the list of the open league. Returns false when there is nothing to move. */
  scrollBoard(pixels: number): boolean {
    return this.scoreboard.scroll(pixels);
  }

  /** 0: the ranking of this week, 1: of all time, 2: of the families, 3: the champions. */
  chooseBoard(index: number) {
    this.scoreboard.chooseBoard(index);
  }

  /** The ranking before or after the one that is shown. */
  stepBoard(step: number) {
    this.scoreboard.stepBoard(step);
  }

  update(dt: number) {
    this.context.time += dt;
    const { self } = this.game.net;
    if (!self || !this.context.isShown) return;
    const isInside = hasFlag(self, Flag.inside);
    const isHelpless = self.mode === Mode.dead || self.hp <= 0 || self.mode === Mode.held;
    this.tips.updateTime(dt, isHelpless);

    const isFirstFlight = this.keyHints.shouldTakeOff(self);
    const hasPrompt = this.workPrompt.update(self, dt, this.keyHints.isFlightLesson, isFirstFlight);
    const { isWayOn } = this.workPrompt;
    this.shouldTakeOff = isFirstFlight || isWayOn;
    this.canLand = this.workPrompt.canLand;
    this.loadFlights.update(self, dt);
    this.countdown.update(dt);
    this.flightNote.update(self);
    this.smellMeter.update();
    this.keyHints.update(self, isInside, hasPrompt, isWayOn);
    this.statusScreens.update(self);
    this.updateMarkers(self, dt, isHelpless);
    this.partyPanel.update(self);
    this.chat.update();
    this.evadeWarning.update(self, dt);
    this.choice.update(dt);
    this.root.classList.toggle('choosing', this.choice.isSpread);
    this.fest.hold = (this.game.threats.hunter?.distance ?? 1e9) < DANGER_DISTANCE || self.mode === Mode.held;
    if (this.fest.hold) this.makeRoomInDanger();
    this.fest.hold ||= this.isOnTour || this.countdown.isOn || isInContest(this.game.guide.duty);
    this.fest.update(dt);
    this.taskCard.updateTime(dt);

    this.untilSlowUpdate -= dt;
    if (this.untilSlowUpdate > 0) return;
    this.untilSlowUpdate = SLOW_UPDATE_SECONDS;
    this.updateSlowParts(self, isInside);
  }

  /** The cards and the panel of the league hide the enemy, or need the stick for looking around. */
  private makeRoomInDanger() {
    this.choice.fold();
    if (!usesKeys()) this.scoreboard.toggle(false);
  }

  private updateMarkers(self: SelfState, dt: number, isHelpless: boolean) {
    if (this.covered.update(dt)) this.chat.makeRoom();
    // The markers share the area, so that they keep their distance from each other.
    const markerArea = area(this.game, this.covered.boxes, this.covered.safeMargin);
    const isDead = self.mode === Mode.dead;
    this.worldMarkers.update(self, isHelpless, markerArea);
    this.foeMarks.update(dt, markerArea, isDead || self.hp <= 0);
    this.nameTags.update(self, isDead, this.covered.boxes);
    this.familyCorner.update(isDead, this.covered.boxes);
  }

  private updateSlowParts(self: SelfState, isInside: boolean) {
    this.tellRankNews(self);
    this.resultNews.update(self);
    this.lineageNews.update(self, SLOW_UPDATE_SECONDS);
    this.familyHerald.update(self);
    this.eventStrip.update();
    this.zoneTitle.update(self, isInside, SLOW_UPDATE_SECONDS);
    this.gauges.update(self, isInside);
    this.taskCard.updateProgress();
    this.taskReport.update();
    if (self.kind !== Kind.hornet) introduceEnemies(this.context, this.tips);
    this.sprayWarning.update(self);
    if (settings.compass) this.compass.update(self, isInside);
    this.map.update(self, isInside);
    this.tips.update(self, isInside);
  }

  /** Elements that markers must not go under, in groups that count as one box. */
  private coveringElements(): Element[][] {
    return [
      [this.taskCard.root],
      [this.eventStrip.root],
      [this.choice.root],
      [this.zoneTitle.root],
      [this.map.small],
      [this.gauges.cells, this.gauges.life],
      [this.haulChip.root],
      [this.partyPanel.root],
      [this.chat.root],
      [this.flightNote.root],
      ...this.statusScreens.roots.map((root) => [root]),
      [...this.fest.root.children],
      [...this.toasts.root.children],
      [this.tips.root],
      ...[...document.querySelectorAll('#touch .tb')].map((button) => [button]),
    ];
  }
}

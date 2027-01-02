// The window with everything about a player. What happens now comes with the state of every second; the rest is asked for
// again every few seconds as long as the window is open. Only what has changed is drawn anew.
import type { AdminAccountDetail, AdminArrival, AdminLife, AdminPerson, AdminVisit } from '../../../shared/admin.ts';
import { JOBS, Kind } from '../../../shared/constants.ts';
import { ENTRIES } from '../../../shared/notebook.ts';
import { DEEDS, titleFor } from '../../../shared/ranking.ts';
import { VISIT_DAYS } from '../../../shared/retention.ts';
import { amount, dateAndTime, deedName, distance, jobName, longDate, t, titleName } from '../i18n/index.ts';
import { bondName } from '../ui/bond.ts';
import { createElement, setText, setVisible } from '../ui/dom.ts';
import { WAY_NAMES } from '../ui/login/ways.ts';
import { PERK_LOOKS } from '../ui/perks.ts';
import { createSureButton } from './card.ts';
import type { Company } from './company.ts';
import { Facts } from './facts.ts';
import {
  createSign,
  describeArrival,
  kindName,
  originText,
  placeOf,
  showArrival,
  showMeter,
  showOrigin,
  symbolOf,
  taskOf,
  togetherText,
} from './person.ts';
import { countryName, duration, languageName, text } from './texts.ts';

const REFRESH_MS = 3000;
const COPIED_MS = 1500;
const MAX_LEVEL = 5;
const MUTE_HOURS = 24;
const CM_PER_M = 100;
const INVITERS = { all: 'party.fromAll', friends: 'party.fromFriends', none: 'party.fromNobody' } as const;

export interface DetailActions {
  onRequest: (key: string) => void;
  onKick: (person: AdminPerson) => void;
  onBan: (person: AdminPerson | null, detail: AdminAccountDetail | null) => void;
  onLift: (id: number) => void;
  /** hours 0: the player can write in the chat again */
  onMute: (key: string, hours: number) => void;
  onErase: (key: string) => void;
  onTakeName: (key: string) => void;
}

/** A part of the window that is only drawn again when its data has changed. */
class Section {
  readonly root: HTMLElement;
  private readonly content = createElement('div', 'content');
  private shown = '';

  constructor(className: string, title: string) {
    this.root = createElement('section', className, { hidden: true }, createElement('h3', '', {}, title), this.content);
  }

  /** Without data the section is hidden. */
  show<Data>(data: Data | null, build: (data: Data) => Node[]) {
    const now = JSON.stringify(data);
    if (now === this.shown) return;
    this.shown = now;
    setVisible(this.root, data !== null);
    this.content.replaceChildren(...(data === null ? [] : build(data)));
  }
}

export class DetailWindow {
  private readonly actions: DetailActions;
  private readonly symbol = createElement('span', 'who-icon');
  private readonly name = createElement('h2');
  private readonly leads = createSign('queen', text('company.leads'));
  private readonly status = createElement('span', 'status');
  private readonly kick = createElement('button', '', { type: 'button' }, text('people.kick'));
  private readonly mute = createSureButton(text('chat.muteDay'), text('chat.muteSure'), () =>
    this.actions.onMute(this.key, MUTE_HOURS),
  );
  private readonly takeName = createSureButton(text('reports.takeName'), text('reports.sure'), () =>
    this.actions.onTakeName(this.key),
  );
  private readonly ban = createElement('button', 'danger', { type: 'button' }, text('people.ban'));
  private readonly health = createElement('i', 'meter');
  private readonly energy = createElement('i', 'meter energy');
  private readonly now = new Facts({
    place: text('people.where'),
    health: text('people.health'),
    energy: text('people.energy'),
    heat: text('detail.heat'),
    task: text('detail.task'),
    idle: text('detail.idle'),
    since: text('detail.since'),
    ping: text('detail.ping'),
  });
  private readonly nowSection = createElement(
    'section',
    's-now',
    {},
    createElement('h3', '', {}, text('detail.now')),
    this.now.root,
  );
  /** With whom the player plays right now. */
  private readonly company = new Facts({
    doing: text('detail.now'),
    beside: text('company.screen'),
    leader: text('company.leader'),
    mates: text('detail.mates'),
    together: text('detail.together'),
    shares: text('detail.task'),
  });
  private readonly connection = new Facts({
    ip: text('detail.ip'),
    country: text('filter.country'),
    device: text('detail.device'),
    lang: text('detail.language'),
    neighbours: text('detail.neighbours'),
  });
  private readonly first = new Facts({
    from: text('source.from'),
    page: text('source.page'),
    campaign: text('source.campaign'),
    at: text('source.when'),
  });
  private readonly last = new Facts({
    from: text('source.from'),
    page: text('source.page'),
    campaign: text('source.campaign'),
  });
  private readonly player = new Facts({
    points: text('accounts.points'),
    week: text('detail.week'),
    lineage: text('detail.lineage'),
    lives: text('detail.life'),
    best: text('detail.best'),
    played: text('detail.played', { days: VISIT_DAYS }),
    family: text('chat.family'),
    bonds: text('detail.bonds'),
    friends: t('party.friends'),
    inviters: text('detail.inviters'),
    logins: text('detail.logins'),
  });
  private readonly banned = new Section('s-banned', text('accounts.banned'));
  private readonly muted = new Section('s-banned', text('chat.muted'));
  private readonly bee = new Section('s-life', kindName(Kind.bee));
  private readonly hornet = new Section('s-life', kindName(Kind.hornet));
  private readonly deeds = new Section('s-deeds', text('detail.deeds'));
  private readonly visits = new Section('s-visits', text('detail.visits', { days: VISIT_DAYS }));
  private readonly erase = createElement(
    'section',
    's-erase',
    { hidden: true },
    createElement('p', 'note', {}, text('detail.eraseNote')),
    createSureButton(text('detail.erase'), text('detail.eraseSure'), () => this.actions.onErase(this.key)),
  );
  private readonly dialog: HTMLDialogElement;

  /** The account, or '' for a visitor who has none; then the number of the connection counts. */
  private key = '';
  private id = -1;
  private person: AdminPerson | null = null;
  private detail: AdminAccountDetail | null = null;
  private timer = 0;

  constructor(actions: DetailActions) {
    this.actions = actions;
    this.kick.addEventListener('click', () => this.person && actions.onKick(this.person));
    this.ban.addEventListener('click', () => actions.onBan(this.person, this.detail));
    const close = createElement(
      'button',
      'quiet',
      { type: 'button', onclick: () => this.dialog.close() },
      text('detail.close'),
    );
    const company = createElement(
      'section',
      's-company',
      { hidden: true },
      createElement('h3', '', {}, text('detail.company')),
      this.company.root,
    );
    const connection = createElement(
      'section',
      's-connection',
      {},
      createElement('h3', '', {}, text('people.connection')),
      this.connection.root,
    );
    const arrival = createElement(
      'section',
      's-arrival',
      {},
      createElement('h3', '', {}, text('source.first')),
      this.first.root,
      createElement('h3', '', {}, text('source.last')),
      this.last.root,
    );
    const player = createElement(
      'section',
      's-player',
      {},
      createElement('h3', '', {}, text('people.player')),
      this.player.root,
    );
    this.dialog = createElement(
      'dialog',
      'detail',
      {
        onclose: () => clearInterval(this.timer),
        // a press beside the window
        onclick: ({ target }) => {
          if (target === this.dialog) this.dialog.close();
        },
      },
      createElement(
        'div',
        'frame',
        {},
        createElement(
          'div',
          'top',
          {},
          this.symbol,
          createElement('div', '', {}, createElement('span', 'named', {}, this.name, this.leads), this.status),
          createElement('div', 'c-actions', {}, this.kick, this.mute, this.takeName, this.ban, close),
        ),
        this.banned.root,
        this.muted.root,
        createElement(
          'div',
          'sections',
          {},
          this.nowSection,
          company,
          arrival,
          connection,
          player,
          this.bee.root,
          this.hornet.root,
          this.deeds.root,
        ),
        this.visits.root,
        this.erase,
      ),
    );
    document.body.append(this.dialog);
  }

  open({ key, id = -1 }: { key: string; id?: number }, people: AdminPerson[], company: Company, now: number) {
    this.key = key;
    this.id = id;
    this.detail = null;
    this.person = null;
    clearInterval(this.timer);
    this.timer = window.setInterval(() => this.refresh(), REFRESH_MS);
    this.showDetail();
    this.update(people, company, now);
    if (!this.dialog.open) this.dialog.showModal();
    this.refresh();
    this.dialog.scrollTop = 0;
  }

  /** The account is gone. */
  hide() {
    if (this.dialog.open) this.dialog.close();
  }

  close() {
    clearInterval(this.timer);
    this.dialog.remove();
  }

  /** Asks for what is stored about the account. */
  refresh() {
    if (this.dialog.open && this.key) this.actions.onRequest(this.key);
  }

  receive(key: string, detail: AdminAccountDetail | null) {
    if (key !== this.key) return;
    this.detail = detail;
    this.showDetail();
  }

  /** Every second. */
  update(people: AdminPerson[], company: Company, now: number) {
    const own = people.filter(({ key, id }) => (this.key ? key === this.key : id === this.id));
    const person = own.find(({ state }) => state !== 'menu') ?? own[0] ?? null;
    this.person = person;
    // a visitor has begun to play
    if (!this.key && person?.key) {
      this.key = person.key;
      this.refresh();
    }
    this.showNow(person, now);
    this.showCompany(person, company, now);
    this.showHead();
    this.showConnection();
  }

  // ---- drawing ----

  private showHead() {
    const { person, detail } = this;
    const kind = person && person.state !== 'menu' ? person.kind : (detail?.account.kind ?? -1);
    if (this.dialog.dataset.kind !== String(kind)) {
      this.dialog.dataset.kind = String(kind);
      this.symbol.replaceChildren(symbolOf(kind));
    }
    setText(this.name, person?.name || detail?.account.name || text('detail.visitor'));
    const seen = detail ? text('accounts.seen', { time: dateAndTime(new Date(detail.account.seen)) }) : '';
    const status = person ? `${text('accounts.online')} · ${placeOf(person)}` : seen || text('detail.gone');
    setText(this.status, status);
    this.status.classList.toggle('on', !!person);
    setVisible(this.kick, !!person && person.state !== 'menu');
    setVisible(this.mute, !!detail && !detail.muted);
    setVisible(this.takeName, !!detail);
    setVisible(this.ban, !detail?.ban && !!(person || detail));
  }

  private showNow(person: AdminPerson | null, now: number) {
    setVisible(this.nowSection, !!person);
    if (!person) return;
    const { state, hp, energy, heat, idle, ping, since } = person;
    const isPlaying = state === 'playing';
    this.now.set('place', placeOf(person));
    this.showShare('health', this.health, isPlaying, hp);
    this.showShare('energy', this.energy, isPlaying, energy);
    this.now.set('heat', isPlaying ? `${heat} °C` : '');
    this.now.set('task', taskOf(person));
    this.now.set('idle', state === 'menu' ? '' : duration(idle));
    this.now.set('since', duration((now - since) / 1000));
    this.now.set('ping', `${ping} ms`);
  }

  private showCompany(person: AdminPerson | null, company: Company, now: number) {
    const { key } = this;
    const party = company.partyOf({ key });
    const beside = person ? company.besideOf(person) : [];
    const facts = this.company;
    setVisible(this.leads, company.isLeader({ key }));
    setVisible(facts.root.parentElement!, !!party || beside.length > 0);
    facts.set('doing', person ? togetherText(person, company) : '');
    const showMates = (name: 'beside' | 'mates', mates: readonly { key: string; name: string }[]) => {
      const shown = mates.map((mate) => `${mate.key} ${mate.name} ${this.stepWith(mate.key)}`).join();
      facts.set(name, shown, () => mates.map((mate) => this.linkToMate(mate)));
    };
    showMates('beside', beside);
    const isHere = (member: { key: string }) => member.key === key || beside.some((one) => one.key === member.key);
    showMates('mates', party?.members.filter((member) => !isHere(member)) ?? []);
    const [leader] = party?.members ?? [];
    facts.set('leader', leader ? `${leader.key} ${leader.name}` : '', () => {
      const sign = createSign('queen', text('company.leads'));
      return [createElement('span', 'named', {}, this.linkTo(leader!.key, leader!.name), sign)];
    });
    facts.set('together', party ? duration((now - party.since) / 1000) : '');
    facts.set('shares', party ? text(party.shares ? 'detail.shared' : 'detail.ownTasks') : '');
  }

  /** How strong the bond with somebody is, 0..5. */
  private stepWith(key: string): number {
    const { party = [], bonds = [] } = this.detail ?? {};
    return [...party, ...bonds].find((one) => one.key === key)?.step ?? 0;
  }

  /** The way to the window of somebody who plays with this player, and the bond of the two. */
  private linkToMate({ key, name }: { key: string; name: string }): HTMLElement {
    if (!key) return createElement('span', '', {}, text('people.menu'));
    const bond = createElement('small', '', {}, bondName(this.stepWith(key)));
    return createElement('span', 'named', {}, this.linkTo(key, name), bond);
  }

  private showShare(name: 'health' | 'energy', meter: HTMLElement, isShown: boolean, percent: number) {
    showMeter(meter, text(`people.${name}`), percent);
    this.now.set(name, isShown ? `${percent}%` : '', () => [meter, `${percent}%`]);
  }

  private showConnection() {
    const from = this.person ?? this.detail?.account;
    const unknown = text('detail.unknown');
    const ip = from?.ip ?? '';
    this.connection.set('ip', ip || unknown, () =>
      ip ? [createElement('code', '', {}, ip), copyButton(ip)] : [unknown],
    );
    this.connection.set('country', countryName(from?.country ?? '') || unknown);
    this.connection.set('device', from?.device || unknown, () => {
      const line = createElement('span', 'from');
      showOrigin(line, { country: '', device: from?.device ?? '' }, unknown);
      return [line];
    });
    showArrivalFacts(this.last, from ?? null);
    const first = this.detail?.first ?? null;
    showArrivalFacts(this.first, first);
    this.first.set('at', first ? dateAndTime(new Date(first.at)) : '');
    this.connection.set('lang', languageName(from?.lang ?? '') || unknown);
  }

  private showDetail() {
    const { detail } = this;
    this.showHead();
    this.showConnection();
    const others = detail?.neighbours ?? [];
    this.connection.set('neighbours', others.length ? JSON.stringify(others) : '', () =>
      others.map(({ key, name }) => this.linkTo(key, name)),
    );
    this.showPlayer(detail);
    this.banned.show(detail?.ban ?? null, (ban) => {
      const end = ban.until ? text('bans.until', { time: dateAndTime(new Date(ban.until)) }) : text('bans.forGood');
      const facts = createElement('span', '', {}, [end, ban.reason].filter(Boolean).join(' · '));
      return [facts, createSureButton(text('bans.lift'), text('bans.liftSure'), () => this.actions.onLift(ban.id))];
    });
    this.muted.show(detail?.muted || null, (until) => [
      createElement('span', '', {}, text('bans.until', { time: dateAndTime(new Date(until)) })),
      createSureButton(text('chat.unmute'), text('bans.liftSure'), () => this.actions.onMute(this.key, 0)),
    ]);
    this.bee.show(detail?.bee ?? null, describeLife);
    this.hornet.show(detail?.hornet ?? null, describeLife);
    this.deeds.show(detail && Object.values(detail.deeds).some(Boolean) ? detail.deeds : null, (deeds) => [
      factList(DEEDS.filter((deed) => deeds[deed]).map((deed) => [deedName(deed), amount(deeds[deed] ?? 0)])),
    ]);
    this.visits.show(detail?.visits.length ? detail.visits : null, (visits) => [visitTable(visits)]);
    setVisible(this.erase, !!detail);
  }

  private showPlayer(detail: AdminAccountDetail | null) {
    const { player } = this;
    setVisible(player.root.parentElement!, !!detail);
    if (!detail) return;
    const { account, best, weekPoints, place, weekPlace, visitCount, playSeconds, friends, inviters } = detail;
    const { lineage: level, entries, family, bonds } = detail;
    const placed = (points: number, at: number) =>
      `${amount(points)}${at ? ` · ${text('detail.place', { n: at })}` : ''}`;
    player.set('points', `${placed(account.points, place)} · ${titleName(titleFor(account.points))}`);
    player.set('week', placed(weekPoints, weekPlace));
    player.set('lineage', text('detail.lineageLevel', { level, n: entries, of: ENTRIES }));
    player.set('lives', amount(account.lives + 1));
    player.set('best', text('people.day', { n: Math.floor(best) + 1 }));
    const visits = text('detail.visitCount', { n: visitCount });
    player.set('played', visitCount ? `${duration(playSeconds)} · ${visits}` : text('detail.unknown'));
    player.set('family', family ? `${family.name} · ${text('families.level', { n: family.level })}` : '');
    player.set('bonds', bonds.length ? JSON.stringify(bonds) : '', () =>
      bonds.map(({ key, name, step }) =>
        createElement('span', '', {}, this.linkTo(key, name), createElement('small', '', {}, ` ${bondName(step)}`)),
      ),
    );
    player.set('friends', friends.join(', '));
    player.set('inviters', t(INVITERS[inviters]));
    const since = (at: number) => t('login.since', { date: longDate(new Date(at)) });
    player.set('logins', detail.logins.map(({ way, at }) => `${t(WAY_NAMES[way])} (${since(at)})`).join(', '));
  }

  private linkTo(key: string, name: string): HTMLElement {
    const open = { type: 'button', onclick: () => this.switchTo(key) };
    return createElement('button', 'link', open, name || text('bans.nobody'));
  }

  private switchTo(key: string) {
    this.key = key;
    this.id = -1;
    this.person = null;
    this.detail = null;
    this.dialog.scrollTop = 0;
    this.refresh();
  }
}

function showArrivalFacts(facts: Pick<Facts<'from' | 'page' | 'campaign'>, 'set'>, arrival: AdminArrival | null) {
  if (!arrival) {
    facts.set('from', text('source.unknown'));
    facts.set('page', '');
    facts.set('campaign', '');
    return;
  }
  const { source, referrer, campaign, invited } = arrival;
  const { name } = describeArrival(arrival);
  facts.set('from', `${name}${invited}`, () => {
    const line = createElement('span', 'from');
    showArrival(line, { source, referrer: '', campaign: '', invited });
    return [line];
  });
  facts.set('page', referrer);
  facts.set('campaign', campaign);
}

function copyButton(value: string): HTMLButtonElement {
  const button = createElement('button', 'small', { type: 'button' }, text('detail.copy'));
  button.addEventListener('click', () => {
    void navigator.clipboard?.writeText(value).then(() => {
      setText(button, text('detail.copied'));
      setTimeout(() => setText(button, text('detail.copy')), COPIED_MS);
    });
  });
  return button;
}

const factList = (facts: [name: string, value: Node | string][]) =>
  createElement(
    'dl',
    'facts',
    {},
    ...facts.map(([name, value]) =>
      createElement('div', '', {}, createElement('dt', '', {}, name), createElement('dd', '', {}, value)),
    ),
  );

function levelDots(level: number): HTMLElement {
  const dots = createElement('span', 'dots', { role: 'img', 'aria-label': `${level}/${MAX_LEVEL}` });
  for (let i = 0; i < MAX_LEVEL; i++) dots.append(createElement('i', i < level ? 'on' : ''));
  return dots;
}

const perkName = (key: string) => {
  const look = PERK_LOOKS[key];
  return look ? t(look.name) : key;
};

function describeLife({ age, hp, energy, levels, perks, trait, born, flown }: AdminLife): Node[] {
  const facts: [string, Node | string][] = [
    [text('detail.age'), text('people.day', { n: Math.floor(age) + 1 })],
    [text('people.condition'), `${text('people.health')} ${hp}% · ${text('people.energy')} ${energy}%`],
    ...JOBS.map((job): [string, Node] => [jobName(job), levelDots(levels[job])]),
  ];
  if (perks.length) facts.push([text('detail.perks'), perks.map(perkName).join(', ')]);
  if (trait) facts.push([text('detail.trait'), perkName(trait)]);
  if (flown) facts.push([text('detail.flown'), distance(flown * CM_PER_M)]);
  if (born) facts.push([text('detail.born'), dateAndTime(new Date(born))]);
  return [factList(facts)];
}

function arrivalCell(visit: AdminVisit): HTMLElement {
  const line = createElement('span', 'from');
  showArrival(line, visit);
  return line;
}

function visitTable(visits: AdminVisit[]): HTMLElement {
  const cells = (tag: 'th' | 'td', values: (Node | string)[]) =>
    createElement('tr', '', {}, ...values.map((value) => createElement(tag, '', {}, value)));
  const head = cells('th', [
    text('detail.begin'),
    text('detail.length'),
    text('filter.kind'),
    text('source.from'),
    text('people.connection'),
    text('detail.ip'),
  ]);
  const rows = visits.map((visit) =>
    cells('td', [
      dateAndTime(new Date(visit.start)),
      duration((visit.until - visit.start) / 1000),
      kindName(visit.kind),
      arrivalCell(visit),
      originText(visit) || text('people.unknown'),
      visit.ip,
    ]),
  );
  return createElement(
    'div',
    'table',
    { tabindex: 0 },
    createElement('table', '', {}, createElement('thead', '', {}, head), createElement('tbody', '', {}, ...rows)),
  );
}

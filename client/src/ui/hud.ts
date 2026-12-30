// Oyun içi gösterge: beden, görev, pusula, dünya işaretleri, bağlam düğmesi, bildirimler ve tehlike anları.
import { Btn, DASH, DT, Kind, LIFE_DAYS, MOVE } from '../../../shared/constants.ts';
import { Hint, Mode } from '../../../shared/actions.ts';
import { EntFlag, Flag, type SelfState } from '../../../shared/protocol.ts';
import { bearing, calendar, sunDir } from '../../../shared/seasons.ts';
import { FLOWERS, GARDEN } from '../../../shared/world.ts';
import { clamp, wrapPi } from '../engine/math.ts';
import type { GameClient } from '../game/game.ts';
import type { Mark, MarkKind } from '../game/guide.ts';
import type { ThreatKind } from '../game/threat.ts';
import type { Colony, Session } from '../game/session.ts';
import { HEX, ICON, h, html, icon, keycap, rich, show, svg, text, touch, type IconName } from './dom.ts';
import { RINGS } from '../../../shared/rings.ts';
import { FestStage } from './fest.ts';
import { FOE, FoeMarks } from './foes.ts';
import {
  LESSONS,
  dist,
  duty,
  event,
  fill,
  hint,
  job,
  kg,
  lang,
  num,
  onLang,
  stage,
  t,
  zone,
  type Key,
} from './i18n.ts';
import { area, place, type Area, type Box } from './place.ts';
import { load, onSettings, save, settings } from './store.ts';
import { Choice, perkRow, pips } from './choice.ts';
import { DWELLERS, GROUNDS } from '../../../shared/wild.ts';
import { KIND_OF } from '../game/threat.ts';
import { buzz } from '../game/haptics.ts';
import { SEASONS } from './menu.ts';

const hexSvg = (inner: string) => `<svg class="h" viewBox="0 0 52 60" aria-hidden="true">${inner}</svg>`;
/** Petek hücresi biçimli gösterge: sıvı düzeyi --v ile yükselir. */
class Gauge {
  el: HTMLElement;
  private n: HTMLElement;
  private v = -1;
  private s = '';
  private c = '';
  constructor(ic: IconName, color: string, x: number, y: number, label: string) {
    this.el = h('div', 'gz', { role: 'img', 'aria-label': label, style: `left:${x}px;top:${y}px;--k:${color}` });
    this.el.innerHTML = `${hexSvg(`<path class="b" d="${HEX}"/><g clip-path="url(#hx)"><g class="q"><path class="w" d="M-30 1.500q6.500-4 13 0t13 0 13 0 13 0 13 0 13 0V64H-30z"/></g></g><path class="r" d="${HEX}"/>`)}<div class="i">${svg(ic)}<span></span></div>`;
    this.n = this.el.querySelector('span')!;
  }
  set(v: number, label = '', cls = '') {
    v = clamp(v);
    if (Math.abs(v - this.v) > 0.004) {
      this.el.style.setProperty('--v', v.toFixed(3));
      cls += Math.abs(v - this.v) > 0.03 ? ' mv' : '';
      this.v = v;
    }
    if (label !== this.s) {
      this.s = label;
      this.n.textContent = label;
    }
    const c = `gz ${cls}`.trim();
    if (c !== this.c) {
      this.c = c;
      this.el.className = c;
    }
  }
}
const MARK: Record<MarkKind, IconName> = {
  goal: 'come',
  hive: 'home',
  nest: 'nest',
  exit: 'exit',
  site: 'flower',
  food: 'drop',
  dance: 'dance',
  alarm: 'alarm',
  sos: 'sos',
  signal: 'come',
  friend: 'friend',
  event: 'star',
};
const EVENT_ICON: Record<string, IconName> = { flow: 'flower', ants: 'ant', moths: 'moth', swarm: 'dragonfly' };
export const SIG: [Key, IconName][] = [
  ['sigCome', 'come'],
  ['sigFood', 'flower'],
  ['sigDanger', 'alarm'],
  ['sigEmpty', 'empty'],
  ['sigThanks', 'thanks'],
  ['sigFollow', 'follow'],
];
const COLOR: Record<MarkKind, string> = {
  goal: '#f5b335',
  hive: '#f5b335',
  nest: '#f5b335',
  exit: '#f5b335',
  site: '#ffd76a',
  food: '#ffd76a',
  dance: '#ffd76a',
  alarm: '#ef6d4b',
  sos: '#ef6d4b',
  signal: '#b9d66b',
  friend: '#8fd3ee',
  event: '#b9d66b',
};
export const DUTY_ICON: Record<string, IconName> = {
  trash: 'trash',
  moth: 'moth',
  ant: 'ant',
  crab: 'crab',
  dodge: 'dash',
  field: 'flower',
  race: 'flag',
  dew: 'resin',
  trip: 'bag',
  mantis: 'mantis',
  lizard: 'lizard',
  dragonfly: 'dragonfly',
  grub: 'grub',
  loot: 'drop',
  clean: 'hex',
  feed: 'drop',
  queen: 'queen',
  build: 'hex',
  honey: 'drop',
  guard: 'guard',
  resin: 'resin',
  nectar: 'drop',
  pollen: 'pollen',
  dance: 'dance',
  water: 'water',
  prey: 'sting',
  bite: 'sting',
  nestfood: 'nest',
  sap: 'drop',
  warm: 'warm',
  emerge: 'exit',
  ask: 'drop',
  exit: 'exit',
  sip: 'flower',
  orient: 'come',
  patrol: 'guard',
  groom: 'use',
  give: 'drop',
  flowers: 'flower',
  taste: 'flower',
  visit: 'eye',
  follow: 'dance',
  defend: 'hornet',
  rescue: 'sos',
};
/** Düşman türünün ilk görüldüğünde anlatılan kartı. */
const MEET: Partial<Record<ThreatKind, [Key, Key, IconName, number]>> = {
  hornet: ['enHornet', 'enHornetD', 'hornet', 190],
  web: ['enWeb', 'enWebD', 'web', 60],
  spider: ['enWeb', 'enWebD', 'web', 50],
  frog: ['enFrog', 'enFrogD', 'frog', 120],
  bird: ['enBird', 'enBirdD', 'bird', 300],
  crab: ['enCrab', 'enCrabD', 'crab', 20],
  mantis: ['enMantis', 'enMantisD', 'mantis', 60],
  dragonfly: ['enDragonfly', 'enDragonflyD', 'dragonfly', 150],
  lizard: ['enLizard', 'enLizardD', 'lizard', 75],
  ant: ['enAnt', 'enAntD', 'ant', 24],
};
const path = new Map<IconName, Path2D>(),
  p2 = (n: IconName) => {
    let p = path.get(n);
    if (!p) path.set(n, (p = new Path2D(ICON[n])));
    return p;
  };
interface Pin {
  el: HTMLElement;
  d: HTMLElement;
  ar: HTMLElement;
  label: HTMLElement;
  far: HTMLElement;
  ic: IconName;
  cls: string;
}

export class Hud {
  root = h('div', 'off', { id: 'hud' });
  private g: GameClient;
  private s: Session;
  private gz!: Record<string, Gauge>;
  private life!: HTMLElement;
  private lifeT!: HTMLElement;
  private card!: HTMLElement;
  private ct!: HTMLElement;
  private cd!: HTMLElement;
  private cn!: HTMLElement;
  private cb!: HTMLElement;
  private cf!: HTMLElement;
  private cw!: HTMLElement;
  private ci!: HTMLElement;
  private cl!: HTMLElement;
  private fest = new FestStage();
  private foe: FoeMarks;
  private why = '';
  private ttl = 0;
  private lastN = { k: '', n: 0 };
  private comp = h('canvas');
  private col!: HTMLElement;
  private prompt!: HTMLElement;
  private pk!: HTMLElement;
  private pt!: HTMLElement;
  private ring!: HTMLElement;
  private chips = h('div', 'chips');
  private toasts = h('div', 'toasts', { role: 'status', 'aria-live': 'polite' });
  private tipEl = h('div', 'tip sh');
  private marks = h('div');
  private names = h('div');
  private pins = new Map<string, Pin>();
  private tags = new Map<number, { el: HTMLElement; s: HTMLElement }>();
  private dmg: HTMLElement[] = [];
  private tick = h('i', 'tick');
  private mash!: HTMLElement;
  private mashM!: HTMLElement;
  private mashT!: HTMLElement;
  private down!: HTMLElement;
  private downN!: HTMLElement;
  private ball!: HTMLElement;
  private ballM!: HTMLElement;
  private ballB!: HTMLElement;
  private ballS!: HTMLElement;
  private panel: HTMLElement | null = null;
  private net = h('div', 'net');
  private chipKey = '';
  private slow = 0; /** arayüzün kapladığı yerler: işaretler altına girmez */
  private boxes: Box[] = [];
  private boxT = 0;
  private cellsEl!: HTMLElement;
  private t = 0;
  private doneUntil = 0;
  private seenTips: Set<string>;
  private tipT = 0;
  private tipNext = 3;
  private lastTip = new Map<string, number>();
  private site: { x: number; z: number; sp: number } | null = null;
  private shown = false;
  private followT = -9;
  private last: SelfState | null = null;
  private spray = 0;
  private sprayT = 0;
  readonly choice = new Choice();
  private evade!: HTMLElement;
  private evT!: HTMLElement;
  private evR!: HTMLElement;
  private slip = 0;
  private ev = h('div', 'evt');
  private evl: { k: string; n: number; goal: number; until: number } | null = null;
  private perkEl = h('span', 'pk');
  private ground = h('div', 'ground');
  private zone = { at: -1, t: 0, shown: -1, last: -99, left: 0 };
  /** ses ve titreşim için */ onCue: (name: string, v?: number) => void = () => {};
  onHere: () => void = () => {}; /** oyuncu başka görev istedi */
  onSkip: () => void = () => {};
  canLand = false; /** ders: havalanma düğmesi öne çıksın */
  lift = false;
  private gr!: HTMLElement;
  private inZone = false; /** units held to the end in a row */
  private dull = 0;
  constructor(g: GameClient, s: Session) {
    this.g = g;
    this.s = s;
    this.foe = new FoeMarks(g);
    this.fest.onBusy = (on) => this.root.classList.toggle('festive', on);
    this.fest.onShow = (f) => {
      if (f.kind === 'duty') this.onCue('duty');
      else if (f.kind === 'urgent' || f.kind === 'enemy') this.onCue('warn');
    };
    this.seenTips = new Set(load('tips').split(',').filter(Boolean));
    this.choice.onShut = (same) => {
      if (same) this.duty(true);
    };
    this.choice.onOpen = (k) => this.onCue(k);
    this.build();
    document.body.append(this.root);
    onLang(() => {
      this.build();
      this.colony(this.s.col);
    });
    this.events();
    let keys = JSON.stringify(settings.keys);
    onSettings(() => {
      const e = document.documentElement;
      e.style.setProperty('--hz', String(settings.hud));
      e.classList.toggle('no-compass', !settings.compass);
      e.classList.toggle('cb', settings.cb);
      e.classList.toggle('calm', settings.calm);
      if (!settings.tips) this.tipEl.classList.add('bye');
      const k = JSON.stringify(settings.keys);
      if (k !== keys) {
        keys = k;
        this.build();
      }
    });
  }
  private build() {
    const L = 0,
      G = (ic: IconName, c: string, i: number, row: number, k: Key) =>
        new Gauge(ic, c, L + i * 55 + (row ? 0 : 27.5), row ? 50 : 1, t(k));
    this.gz = {
      energy: G('bolt', '#f5b335', 0, 1, 'energy'),
      hp: G('heart', '#e8654a', 1, 1, 'hp'),
      heat: G('therm', '#f08a3c', 2, 1, 'heat'),
      nectar: G('flower', '#e9a02a', 0, 0, 'nectar'),
      pollen: G('pollen', '#ffd76a', 1, 0, 'pollen'),
      water: G('water', '#5fb9dc', 2, 0, 'water'),
      resin: G('resin', '#a3502a', 3, 0, 'resin'),
      jelly: G('queen', '#e8dcb8', 3, 1, 'jelly'),
      dash: G('dash', '#ffe9b0', 4, 1, 'dashL'),
    };
    const cells = (this.cellsEl = h('div', 'cells', {}, ...Object.values(this.gz).map((x) => x.el)));
    const def = h('div');
    def.innerHTML = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs><clipPath id="hx"><path d="${HEX}"/></clipPath></defs></svg>`;
    this.lifeT = h('span');
    this.life = h('div', 'life sh', {}, this.lifeT, h('i'), this.perkEl);
    this.evT = h('b', 'sh');
    this.evR = h('span', 'er');
    this.evR.innerHTML = hexSvg(`<path class="o" d="${HEX}"/><path class="c" d="${HEX}"/>`);
    this.evade = h('div', 'evade', {}, this.evR, this.evT);
    this.ct = h('h2');
    this.cd = h('p');
    this.cf = h('span', 'far');
    this.cw = h('span');
    this.cd.append(this.cw, this.cf);
    this.cl = h('small', 'les');
    this.ci = h('div', 'di');
    this.cn = h('b', 'n');
    this.cb = h('div', 'bar', {}, h('i'));
    const sk = h('button', 'skip', {
      type: 'button',
      tabindex: -1,
      'aria-label': t('kSkip'),
      onclick: () => this.onSkip(),
    });
    sk.innerHTML = `<span class="kb">${keycap('skip')} ${t('another')}</span><span class="ti">${svg('skip')}</span>`;
    this.card = h(
      'section',
      'duty',
      { 'aria-live': 'polite' },
      this.ci,
      h('div', 'dh', {}, this.cl, this.ct),
      this.cn,
      this.cd,
      this.cb,
      sk,
    );
    this.col = h('div', 'colony sh');
    this.pk = h('b');
    this.pt = h('span', 'sh');
    this.ring = h('span', 'ring');
    this.ring.innerHTML = hexSvg(
      `<path class="a" d="${HEX}"/><path class="z" pathLength="1" d="${HEX}"/><path class="p" pathLength="1" d="${HEX}"/>`,
    );
    this.ring.append(this.pk);
    this.gr = h('b', 'grade sh', { role: 'status' });
    this.prompt = h('div', 'prompt', {}, this.ring, this.pt);
    this.dmg = [0, 1, 2].map(() => h('i', 'dmg'));
    this.mashM = h('div', 'meter', {}, h('i'));
    this.mashT = h('p', 'sh');
    const mb = h(
      'button',
      'btn',
      {
        type: 'button',
        tabindex: -1,
        onpointerdown: (e: Event) => {
          e.preventDefault();
          this.press();
        },
      },
      t('mash'),
    );
    this.mash = h('div', 'mash', {}, h('h2', 'sh', {}, t('mash')), this.mashT, this.mashM, mb);
    (this.mash as any)._b = mb;
    this.downN = h('span');
    const c = h('div', 'count');
    c.innerHTML = hexSvg(`<path class="a" d="${HEX}"/><path class="p" pathLength="1" d="${HEX}"/>`);
    c.append(this.downN);
    let hold = 0;
    const give = h('button', 'btn', {
        type: 'button',
        tabindex: -1,
        onpointerdown: () => {
          hold = window.setTimeout(() => this.s.giveUp(), 900);
        },
        onpointerup: () => clearTimeout(hold),
        onpointerleave: () => clearTimeout(hold),
      }),
      call = h('button', 'btn hot', { type: 'button', tabindex: -1, onclick: () => this.help() });
    html(call, `${touch() ? svg('sos') : keycap('use')} ${t('callHelp')}`);
    html(give, `${touch() ? '' : keycap('give')} ${t('giveUp')} <small style="opacity:.7">(${t('hold')})</small>`);
    this.down = h(
      'div',
      'down',
      {},
      h('h2', 'sh', {}, t('down')),
      c,
      h('p', 'sh', {}, t('downD')),
      h('div', 'row', {}, call, give),
    );
    (this.down as any)._c = c;
    this.ballB = h('b', 'sh');
    this.ballS = h('span', 'sh');
    this.ballM = h('div', 'meter', {}, h('i'), h('u', '', { style: `left:${((44 - 33) / 13) * 100}%` }));
    this.ball = h('div', 'ball', {}, this.ballB, this.ballM, this.ballS);
    this.root.replaceChildren(
      def,
      this.evade,
      this.foe.root,
      this.marks,
      this.names,
      ...this.dmg,
      this.tick,
      cells,
      this.life,
      this.card,
      h('div', 'compass', {}, this.comp),
      this.ev,
      this.ground,
      this.col,
      this.choice.root,
      this.prompt,
      this.gr,
      this.chips,
      this.tipEl,
      this.fest.root,
      this.toasts,
      this.mash,
      this.down,
      this.ball,
      this.net,
    );
    for (const e of [this.mash, this.down, this.ball, this.prompt, this.net, this.card, this.evade, this.ground])
      show(e, false);
    show(this.ev, !!this.evl);
    this.perkEl.replaceChildren(...perkRow(this.g.perks));
    this.chipKey = '';
    if (this.panel) {
      this.panel = null;
      this.toggleColony();
    }
    this.duty(false);
  }
  private events() {
    const N = this.g.net,
      on = (k: string, f: (m: any) => void) => N.listen(k, f),
      nm = (m: any) => m.by || (lang === 'tr' ? 'Bir arı' : 'A bee');
    on('offer', (m) => {
      if (this.shown) this.choice.offer(m.l, m.cur, m.s);
    });
    on('perk', (m) => this.choice.perk(m.l, m.n));
    on('perked', () => this.choice.picked());
    on('late', () => {
      this.toast(t('nLate'), 'flag', 'bad', 4, 'late');
      this.onCue('late');
    });
    on('aim', () => {
      this.slip = 0;
      this.onCue('aim');
    });
    on('slain', (m) => {
      const k = KIND_OF[m.k];
      if (k)
        this.toast(
          t(m.own ? 'nSlain' : 'nShare', { f: t(FOE[k][1]) }) + (m.xp ? `  +${m.xp}` : ''),
          FOE[k][0],
          'good',
          4,
          'slain',
        );
    });
    on('event', (m) => {
      this.evl = { k: m.k, n: m.n, goal: m.goal, until: this.t + m.s };
      this.event();
      if (m.fresh && this.shown) {
        const [a, b] = event(m.k, m.zone);
        this.fest.push({
          kind: 'event',
          small: t('evNow'),
          title: a,
          sub: rich(b),
          icon: EVENT_ICON[m.k] ?? 'star',
          sec: 4,
        });
        this.onCue('event');
      }
    });
    on('evend', (m) => {
      this.evl = null;
      this.event();
      if (!this.shown) return;
      const [a] = event(m.k);
      if (m.ok) {
        this.fest.push({
          kind: 'event',
          small: a,
          title: t('evOk'),
          sub: rich(t(m.mine ? 'evOkD' : 'evOkN')),
          icon: 'star',
          sec: 3.4,
        });
        this.onCue('level');
      } else
        this.toast(
          m.lost ? t('evLost', { n: Math.round(m.lost) }) : t('evLate'),
          EVENT_ICON[m.k] ?? 'star',
          'bad',
          6,
          'ev',
        );
    });
    on('work', (m) => this.grade(m.q, m.n));
    on('duty', (m) => {
      this.ttl = m.ttl ?? 0;
      if (this.choice.open === 'offer' && m.who !== undefined) this.choice.drop();
      if (m.k in RINGS && this.lastN.k === m.k && m.n > this.lastN.n) {
        this.onCue('ring');
        this.flash(this.cn);
      }
      this.lastN = { k: m.k, n: m.n };
      if (this.t >= this.doneUntil) this.duty(true);
    });
    on('done', (m) => {
      if (!this.shown) return;
      this.doneUntil = this.t + 1.6;
      this.card.classList.add('ok');
      text(this.cw, t('nDone'));
      text(this.cf, '');
      text(this.cn, '');
      this.cb.style.setProperty('--v', '1');
      this.onCue('done');
      const [a] = duty(m.k, m.step, m.zone),
        rw = [
          m.e > 0 ? t('rewE', { n: m.e }) : '',
          m.xp > 0 ? t('rewX', { n: m.xp, j: job(m.job) }) : '',
          m.total % 5 === 0 ? t('totalN', { n: m.total }) : '',
        ].filter(Boolean);
      this.fest.push({
        kind: 'done',
        small: t('doneT'),
        title: a,
        sub: rw.map((x) => `<span>${x}</span>`).join(''),
        icon: 'check',
        sec: 2,
      });
    });
    on('calm', () => this.toast(t('calm'), 'check', 'good', 4, 'calm'));
    on('level', (m) => {
      this.fest.push({
        kind: 'level',
        small: job(m.job),
        title: t('levelT', { j: job(m.job), l: m.lv }),
        sub: `<span>${t('levelD')}</span>`,
        icon: 'star',
        sec: 2.4,
      });
      this.onCue('level');
    });
    on('hurt', (m) => {
      this.hurtFrom(m.x, m.z, m.c);
      const v = this.g.pred.view;
      if (m.d >= 1) this.foe.num(`−${m.d}`, v.x, v.y + 0.5, v.z, 'me');
      this.flash(this.gz.hp!.el);
      this.onCue('hurt', m.d);
    });
    on('hit', (m) => {
      this.tick.className = m.end ? 'tick kill' : 'tick';
      this.flash(this.tick);
      this.foe.hit(m.id, m.d, m.hp, !!m.end, !!m.crit);
      this.onCue(m.end ? 'end2' : m.crit ? 'crit' : 'hit', m.d);
      if (m.crit) this.slip = 0;
    });
    on('alarm', () => {
      if (!this.has('hunt') && !this.card.classList.contains('hot'))
        this.toast(t('nAlarm'), 'alarm', 'bad', 5, 'alarm');
      this.onCue('alarm');
    });
    on('frog', () => {
      this.toast(t('nFrog'), 'frog', 'bad', 4, 'frog');
      this.onCue('warn');
    });
    on('hunt', () => {
      this.drop('alarm');
      this.toast(t('nHunt'), 'sting', 'bad', 4, 'hunt');
      this.onCue('warn');
    });
    on('coming', (m) => {
      this.toast(m.n ? t('nComing', { n: m.n }) : t('nAlone'), m.n ? 'thanks' : 'sos', m.n ? 'good' : '', 6, 'coming');
      if (m.n) this.onCue('soft');
    });
    on('bird', (m) => {
      this.toast(t(m.w === 2 ? 'nBird2' : 'nBird1'), 'bird', 'bad', 5, 'bird');
      this.onCue(m.w === 2 ? 'screech' : 'warn');
    });
    on('dodge', () => {
      this.slip = 2.4;
      this.onCue('dodge');
    });
    on('hz', (m) => {
      this.spray = m.spray ? this.t : 0;
    });
    on('web', (m) => {
      if (m.on === 2) this.onCue('web');
    });
    on('spray', (m) => {
      if (!m.on) {
        if (this.spray) this.toast(t('nSprayEnd'), 'check', '', 5);
        this.spray = 0;
        return;
      }
      this.spray = this.t + (m.s ?? 0);
      this.toast(m.s > 0 ? t('nSpray', { s: m.s }) : t('nSpray0'), 'alarm', 'bad', 8, 'spray');
      this.onCue('warn');
    });
    on('colony', (m) => {
      const k = (
        {
          queendead: ['nQueenDead', 'queen', 'bad'],
          newqueen: ['nNewQueen', 'queen', 'good'],
          swarm: ['nSwarm', 'hex', 'good'],
          collapse: ['nCollapse', 'hex', 'bad'],
        } as Record<string, [Key, IconName, string]>
      )[m.e];
      if (k) {
        this.toast(t(k[0]), k[1], k[2], 8);
        this.onCue(k[2] === 'bad' ? 'warn' : 'level');
      }
    });
    on('groomed', (m) => {
      this.toast(t('nGroomed', { n: nm(m) }), 'thanks', 'good', 4, 'groomed');
      this.onCue('soft');
    });
    on('grabbed', () => this.onCue('grabbed'));
    on('fed', (m) => {
      this.toast(t('nFed', { n: nm(m) }), 'drop', 'good', 4, 'fed');
      this.onCue('soft');
    });
    on('ask', (m) => {
      this.toast(t('nAsk', { n: nm(m) }), 'drop', '', 6, 'ask' + m.id);
      this.onCue('soft');
    });
    on('nodance', () => this.toast(t('nNoDance'), 'dance', '', 5, 'dance0'));
    on('danceroom', () => this.toast(t('nDanceRoom'), 'dance', '', 5, 'dance0'));
    on('dance', (m) => {
      const f = FLOWERS[m.sp];
      this.toast(
        t('nDance', {
          n: nm(m),
          f: f ? (lang === 'tr' ? f.tr : f.en) : '',
          d: dist(Math.hypot(m.x - this.g.world.gate(0)[0], m.z - this.g.world.gate(0)[2])),
        }),
        'dance',
        'good',
        6,
        'dance',
      );
      if (m.k <= 1) this.onCue('soft');
    });
    on('followers', (m) => {
      if (this.t - this.followT > 5) {
        this.followT = this.t;
        this.toast(t('nFollow', { n: m.n }), 'dance', 'good', 4, 'follow');
      }
    });
    on('sos', (m) => {
      this.toast(t('nSos', { n: nm(m) }), 'sos', 'bad', 6, 'sos' + m.id);
      this.onCue('warn');
    });
    on('saved', (m) => {
      this.toast(t('nSaved', { n: nm(m) }), 'thanks', 'good', 6);
      this.onCue('level');
    });
    on('rescued', (m) => {
      this.toast(t('nRescued', { n: nm(m) }), 'thanks', 'good', 6);
      this.onCue('level');
    });
    on('bornfrom', (m) => {
      this.toast(t('nBorn', { n: nm(m) }), 'thanks', 'good', 7);
      this.onCue('level');
    });
    on('raised', (m) => this.toast(t('nRaised', { n: nm(m) }), 'thanks', 'good', 7));
    on('friend', (m) => {
      this.toast(t('nFriend', { n: nm(m) }), 'friend', 'good', 7);
      this.onCue('level');
    });
    on('ballkill', () => {
      this.toast(t('nBallkill'), 'warm', 'good', 7);
      this.onCue('level');
    });
    on('sig', (m) => {
      const q = SIG[m.k];
      if (!q) return;
      const o = N.remotes.get(m.id);
      if (m.id !== N.self?.id)
        this.toast(`${o?.net.name ?? ''}: ${t(q[0])}`, q[1], m.k === 2 ? 'bad' : '', 4, 'sig' + m.id);
      this.onCue('sig', m.k);
    });
    on('me', (m) => {
      this.site = m.site || null;
      this.perkEl.replaceChildren(...perkRow([...(m.perks ?? []), ...(m.trait ? [m.trait] : [])]));
    });
    on('col', (m) => this.colony(m));
    on('welcome', () => {
      this.choice.clear();
      this.evl = null;
      this.event();
      this.slip = 0;
      this.zone = { at: -1, t: 0, shown: -1, last: -99, left: 0 };
      this.doneUntil = 0;
      this.fest.clear();
      this.foe.clear();
      (this.card as any)._k = '';
      this.lastN.k = '';
      this.last = null;
      this.tipNext = this.t + 2;
      for (const p of this.pins.values()) p.el.remove();
      this.pins.clear();
    });
  }
  show(on: boolean) {
    this.shown = on;
    this.root.classList.toggle('off', !on);
    if (!on) {
      this.choice.clear();
      for (const e of [this.mash, this.down, this.ball, this.evade]) show(e, false);
      if (this.panel) this.toggleColony();
    }
  }
  /** Bağlantı durumu kutusu. */
  status(m: string, here = false) {
    this.net.replaceChildren();
    show(this.net, !!m);
    if (m) {
      this.net.append(m);
      if (here) this.net.append(h('button', 'btn go', { type: 'button', onclick: () => this.onHere() }, t('here')));
    }
  }
  private flash(e: HTMLElement) {
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
  }
  private press() {
    const i = this.g.input;
    i.touchBtn |= Btn.up;
    setTimeout(() => {
      i.touchBtn &= ~Btn.up;
    }, 55);
  }
  help() {
    this.s.help();
    this.onCue('sig', 2);
  }
  private hurtFrom(x: number, z: number, c: string) {
    const v = this.g.pred.view,
      dx = x - v.x,
      dz = z - v.z;
    if (Math.hypot(dx, dz) < 0.05 || c === 'cold' || c === 'hunger' || c === 'heat' || c === 'age') return;
    const e = this.dmg.shift()!;
    this.dmg.push(e);
    e.style.transform = `rotate(${bearing(dx, dz) + this.g.input.yaw}rad)`;
    const ic =
      c === 'hornet'
        ? 'hornet'
        : c === 'spider' || c === 'sting' || c === 'frog' || c === 'bird'
          ? ({ spider: 'web', sting: 'sting', frog: 'frog', bird: 'bird' } as const)[c]
          : c in FOE
            ? FOE[c as ThreatKind][0]
            : 'alarm';
    html(e, `<span style="transform:rotate(${-(bearing(dx, dz) + this.g.input.yaw)}rad)">${svg(ic)}</span>`);
    this.flash(e);
  }

  private has(key: string) {
    return [...this.toasts.children].some((e) => (e as HTMLElement).dataset.k === key && !e.classList.contains('bye'));
  }
  private drop(key: string) {
    for (const e of [...this.toasts.children]) if ((e as HTMLElement).dataset.k === key) e.remove();
  }
  toast(m: string, ic: IconName, tone = '', sec = 4, key = '') {
    if (!this.shown) return;
    if (key)
      for (const e of this.toasts.children)
        if ((e as HTMLElement).dataset.k === key && !e.classList.contains('bye')) {
          const l = e.lastElementChild!;
          if (l.textContent !== m) l.textContent = m;
          return;
        }
    const e = h('div', `toast ${tone}`, { 'data-k': key }, icon(ic), h('span', '', {}, m));
    this.toasts.append(e);
    const kill = () => {
      e.classList.add('bye');
      setTimeout(() => e.remove(), 420);
    };
    setTimeout(kill, sec * 1000);
    const live = [...this.toasts.children].filter((x) => !x.classList.contains('bye'));
    if (live.length > 3) live[0]!.remove();
  }
  /** once: yalnız ilk kez oynayana. */
  private tip(k: Key, once = false, sec = 6.5, v?: Record<string, string>) {
    if (
      !settings.tips ||
      this.tipT > 0 ||
      this.t < this.tipNext ||
      (once && this.seenTips.has(k)) ||
      this.t - (this.lastTip.get(k) ?? -999) < 240
    )
      return;
    this.lastTip.set(k, this.t);
    this.tipT = sec;
    this.tipNext = this.t + sec + 5;
    html(this.tipEl, rich(t(k, v)));
    this.tipEl.classList.remove('bye');
    if (once) {
      this.seenTips.add(k);
      save('tips', [...this.seenTips].join(','));
    }
  }
  private tips(s: SelfState, inside: boolean) {
    const G = this.g,
      bee = s.kind === Kind.bee,
      fly = s.mode === Mode.fly,
      step = G.guide.duty?.step ?? 99;
    if (s.mode === Mode.cell || s.hp <= 0 || s.mode === Mode.held) return;
    if (s.heat < 31 && s.mode === Mode.walk)
      this.tip(bee && G.scene.cal.season >= 3 && inside ? 'tipWinter' : 'tipCold');
    if (s.heat > 41.5 && !s.clingers && s.mode !== Mode.cling) this.tip('tipHot');
    if (s.energy < 28) this.tip(bee ? 'tipTired' : 'tipTiredH');
    if (step >= 1 && s.mode === Mode.walk) this.tip(touch() ? 'tipMoveT' : 'tipMove', true);
    if (fly) this.tip('tipAir', true, 8);
    if (!bee) {
      if (s.flags & Flag.holding) this.tip('tipCarry', true, 8);
      if (!inside && G.scene.at.night > 0.62) this.tip('tipNightH');
      return;
    }
    if (!inside && fly && step === 7) this.tip('tipLand', true);
    if (G.assist.foe && G.assist.foe.d < 30 && s.mode === Mode.fly && !this.fest.busy) this.tip('tipAttack', true, 7);
    if (inside && s.mode === Mode.walk && step >= 3 && G.guide.step?.cell !== undefined) this.tip('tipWalk', true, 7);
    if (G.guide.idle > 95 && s.mode !== Mode.cling) this.tip(touch() ? 'tipSkipT' : 'tipSkip');
    if (!inside && G.scene.wx.rain > 0.3 && !(s.flags & Flag.sheltered)) this.tip('tipRain');
    if (!inside && G.scene.at.night > 0.62) this.tip('tipNight');
    if (!inside && (s.nectar > 0.95 || s.pollen > 0.97)) this.tip('tipFull');
    if (!inside && fly && step > 7) this.tip('tipVision', true, 8);
    if (s.age > 38) this.tip('tipOld');
    if ((this.s.col?.players ?? 0) > 1 && step > 7) this.tip('tipWheel', true, 8);
  }

  // ---- görev kartı ----
  private duty(fresh: boolean) {
    const d = this.g.guide.duty;
    show(this.card, !!d);
    if (!d) return;
    const [a, b] = duty(d.k, d.step, d.zone),
      hot = d.who !== undefined,
      ic = DUTY_ICON[d.k] ?? 'come',
      L =
        d.step < LESSONS[0]
          ? [d.step + 1, LESSONS[0]]
          : d.step >= 20 && d.step < 20 + LESSONS[1]
            ? [d.step - 19, LESSONS[1]]
            : null,
      key = d.k + d.step + (d.zone ?? '') + (d.who ?? '');
    text(this.ct, a);
    this.why = b;
    html(this.ci, `${hexSvg(`<path class="f" d="${HEX}"/>`)}${svg(ic)}`);
    {
      const risk = !L && !hot ? (d.risk ?? 1) : 0,
        st = !L && !hot && this.g.streak > 1;
      html(
        this.cl,
        L
          ? t('lesson', { n: L[0]!, t: L[1]! })
          : hot
            ? t('urgent')
            : `${risk > 1 ? pips(risk) : ''}${st ? `<span>${t('streakN', { n: this.g.streak })}</span>` : ''}`,
      );
      show(this.cl, !!L || hot || risk > 1 || st);
    }
    this.card.classList.remove('ok');
    this.card.classList.toggle('hot', hot);
    this.card.classList.toggle('noskip', d.k === 'emerge' || (d.step >= 20 && d.step < 99));
    if (fresh && (this.card as any)._k !== key) {
      (this.card as any)._k = key;
      this.flash(this.card);
      if (hot) this.drop('alarm');
      if (this.shown && this.choice.open === 'offer' && !hot) (this.card as any)._k = '';
      else if (this.shown)
        this.fest.push({
          kind: hot ? 'urgent' : 'duty',
          small: hot ? t('urgent') : L ? t('lesson', { n: L[0]!, t: L[1]! }) : t('newDuty'),
          title: a,
          sub: rich(b),
          icon: ic,
          sec: hot ? 3.4 : 3,
          to: () => (this.card.hidden ? null : this.card.getBoundingClientRect()),
        });
    }
    this.dutyN();
    this.now();
  }
  private dutyN() {
    const d = this.g.guide.duty;
    if (!d) return;
    const one = d.goal <= 1 || !Number.isFinite(d.goal),
      pct = d.k === 'water' || d.k === 'resin' || d.k === 'dew' || d.k === 'trip' || d.goal <= 1;
    if (d.k === 'race' && d.ttl !== undefined && this.ttl > 0) {
      text(this.cn, `${Math.floor(d.n)}/${d.goal} · ${t('secs', { n: Math.ceil(this.ttl) })}`);
      this.cn.classList.toggle('rush', this.ttl < 8);
    } else
      text(
        this.cn,
        d.who !== undefined
          ? t('secs', { n: Math.max(0, Math.ceil(this.ttl)) })
          : one
            ? ''
            : pct
              ? `%${Math.round((d.n / d.goal) * 100)}`
              : `${Math.floor(d.n)}/${Math.round(d.goal)}`,
      );
    this.cb.style.setProperty('--v', clamp(d.n / Math.max(1e-6, d.goal)).toFixed(3));
    show(this.cb, !(one && d.n <= 0));
  }
  /** Kartın ikinci satırı: şu an yapılacak iş ve uzaklığı. */
  private now() {
    const G = this.g.guide,
      S = G.step,
      d = G.duty;
    if (!d || this.doneUntil) return;
    html(
      this.cw,
      rich(
        S
          ? fill(t(S.say), { z: zone(d.zone ?? 9), f: S.foe ? t(FOE[S.foe][1]).toLocaleLowerCase(lang) : '' })
          : this.why,
      ),
    );
    text(this.cf, S?.p && G.far > 4 ? dist(G.far) : '');
    this.card.classList.toggle('rest', S?.say === 'sRest');
  }
  /** Koloni olayının şeridi. */
  private event() {
    const e = this.evl;
    show(this.ev, !!e);
    this.root.classList.toggle('has-ev', !!e);
    if (!e) {
      this.ev.replaceChildren();
      return;
    }
    if (this.ev.dataset.k !== e.k || !this.ev.childElementCount) {
      this.ev.dataset.k = e.k;
      const n = h('b', 'n'),
        s = h('span', 's');
      this.ev.replaceChildren(
        icon(EVENT_ICON[e.k] ?? 'star'),
        h('span', 'a', {}, event(e.k)[0]),
        n,
        s,
        h('div', 'bar', {}, h('i')),
      );
    }
    text(this.ev.querySelector('.n')!, `${Math.floor(e.n)}/${e.goal}`);
    const l = Math.max(0, Math.ceil(e.until - this.t));
    text(this.ev.querySelector('.s')!, `${Math.floor(l / 60)}:${String(l % 60).padStart(2, '0')}`);
    this.ev.style.setProperty('--v', clamp(e.n / e.goal).toFixed(3));
    this.ev.classList.toggle('rush', l < 20);
  }
  /** Yeni bir bölgeye girince adı, tehlikesi ve sakinleri kısaca görünür. */
  private grounds(s: SelfState, inside: boolean, dt: number) {
    const Z = this.zone;
    if (Z.left > 0 && (Z.left -= dt) <= 0) {
      this.ground.classList.add('bye');
      setTimeout(() => {
        if (this.zone.left <= 0) show(this.ground, false);
      }, 400);
    }
    const z = inside || s.hp <= 0 ? -1 : this.g.world.zone(s.x, s.z);
    if (z !== Z.at) {
      Z.at = z;
      Z.t = 0;
      return;
    }
    Z.t += dt;
    if (
      z < 0 ||
      z > 8 ||
      Z.t < 1.4 ||
      z === Z.shown ||
      this.fest.busy ||
      this.t - Z.last < 12 ||
      this.g.threats.hunter ||
      (this.g.guide.duty?.step ?? 99) < 7
    )
      return;
    Z.shown = z;
    Z.last = this.t;
    Z.left = 3.6;
    const g = GROUNDS[z]!,
      who = [...new Set(DWELLERS[z] ?? [])]
        .map((k) => KIND_OF[k])
        .filter((k) => !!k && !(s.kind === Kind.hornet && k === 'hornet'));
    this.ground.innerHTML = `<h3 class="sh"></h3><p class="sh">${pips(g.risk)}<span>${t(`risk${g.risk}` as Key)}</span>${who.map((k) => svg(FOE[k!][0])).join('')}</p>`;
    this.ground.firstElementChild!.textContent = zone(z);
    this.ground.classList.remove('bye');
    show(this.ground, true);
  }
  /** Kaçınma uyarısı: vuruş yaklaştıkça daralan petek. Son anda parlar; o an atılmak hasarı bütünüyle önler. */
  private dodge(s: SelfState, dt: number) {
    const A = this.g.threats.aim,
      v = this.g.pred.view,
      ok = s.hp > 0 && s.mode !== Mode.held;
    if (this.slip > 0) this.slip -= dt;
    const on = ok && (!!A || this.slip > 0);
    show(this.evade, on);
    this.root.classList.toggle('aiming', !!A && on);
    if (!on) return;
    const q = this.g.project(v.x, v.y, v.z),
      x = q ? q[0] : this.g.view.w / 2,
      y = q ? q[1] : this.g.view.h * 0.55;
    this.evade.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    if (A) {
      const u = clamp(A.t / A.s),
        left = A.s - A.t,
        can = !!(s.flags & Flag.dash) && this.g.pred.body.dash <= 0;
      this.evade.className = `evade${left < DASH.safe ? ' now' : ''}${can ? '' : ' no'}`;
      this.evR.style.setProperty('--z', (2.7 - 1.7 * u).toFixed(3));
      html(this.evT, can ? `${keycap('dash')} ${t('evade')}` : t('evadeNo'));
    } else {
      this.evade.className = 'evade slip';
      html(this.evT, t('slipped'));
    }
  }
  /** Bir düşman türü ilk kez yaklaşınca ne olduğu ve ne yapılacağı anlatılır. */
  private meet(bee: boolean) {
    if (!bee || this.fest.busy) return;
    for (const q of this.g.threats.list) {
      const m = MEET[q.kind];
      if (!m || this.seenTips.has(m[0]) || (q.d > m[3] && !q.hot)) continue;
      this.seenTips.add(m[0]);
      save('tips', [...this.seenTips].join(','));
      this.fest.push({
        kind: 'enemy',
        small: t('sigDanger'),
        title: t(m[0]),
        sub: rich(t(m[1])),
        icon: m[2],
        sec: 6.5,
      });
      return;
    }
  }

  // ---- koloni ----
  colony(c: Colony | null) {
    if (!c) return;
    const cal = calendar(this.g.net.epoch ? this.g.net.now() : Date.now() / 1000),
      k = Math.floor(cal.season),
      H = Math.floor(cal.day * 24),
      M = Math.floor((cal.day * 24 - H) * 6) * 10,
      wx = this.g.scene.wx,
      night = sunDir(cal.day)[1]! < -0.07 /* sahnenin saati bir kare geriden gelir */,
      ic: IconName = wx.snow > 0.3 || k === 3 ? 'snow' : wx.rain > 0.15 ? 'rain' : night ? 'moon' : 'sun';
    this.col.replaceChildren(
      h(
        'div',
        '',
        {},
        `${t(SEASONS[k]!)} · ${String(H).padStart(2, '0')}:${String(M).padStart(2, '0')}`,
        h('small', '', {}, `${t('popN', { n: num(c.pop) })} · ${t('honeyKg', { n: kg(c.honey) })}`),
        ...(c.hornets ? [h('small', 'hn', {}, t('hornetsN', { n: c.hornets }))] : []),
      ),
      icon(ic),
    );
    if (this.panel) this.fillPanel();
  }
  toggleColony() {
    document.documentElement.classList.toggle('panel-on', !this.panel);
    if (this.panel) {
      this.panel.remove();
      this.panel = null;
      return;
    }
    this.panel = h('aside', 'panel', { 'aria-label': t('colony'), onclick: () => this.toggleColony() });
    this.fillPanel();
    this.root.append(this.panel);
  }
  private fillPanel() {
    const c = this.s.col,
      p = this.panel;
    if (!c || !p) return;
    const row = (k: Key, v: string, bar = -1, color = '') => {
        const l = h('li', '', {}, h('span', '', {}, t(k)), h('b', '', {}, v));
        if (bar >= 0) {
          const b = h('div', 'mb', {}, h('i'));
          b.style.setProperty('--v', String(clamp(bar)));
          if (color) b.style.setProperty('--k', color);
          l.append(b);
        }
        return l;
      },
      cal = calendar(this.g.net.now()),
      k = Math.floor(cal.season),
      me = this.g.net.self?.id,
      short = c.pop * 5.8 - c.honey - c.nectar * 0.6; /* ölçülen kış tüketimi: arı başına 5,8 düzey */
    p.replaceChildren(
      h('h2', '', {}, t('colony'), h('small', '', {}, t('genN', { n: c.gen }))),
      h(
        'ul',
        'rows',
        {},
        row('pop', num(c.pop), c.pop / 6000),
        row('honey', `${kg(c.honey)} kg`, c.honey / 45000),
        row('pollen', `${kg(c.pollen, 0.2)} kg`, c.pollen / 15000, '#ffd76a'),
        row('brood', num(c.brood), c.brood / 2400, '#e8dcb8'),
        row('temp', `${num(c.temp, 1)} °C`, (c.temp - 10) / 28, '#f08a3c'),
        row('gate', `%${Math.round(c.gate * 100)}`, c.gate, '#a3502a'),
      ),
      h('p', c.queen ? '' : 'warn', {}, t(c.queen ? 'queenOk' : 'queenNo')),
      h('p', short > 0 ? 'warn' : '', {}, short > 0 ? t('winterNo', { g: num((short / 15) * 0.35) }) : t('winterOk')),
      ...(c.top.length
        ? [
            h('h3', '', {}, t('topT')),
            h(
              'ul',
              'rows',
              {},
              ...c.top.map((x) =>
                h(
                  'li',
                  '',
                  {},
                  h('span', '', x.id === me ? { style: 'color:var(--pollen);font-weight:600' } : {}, x.n),
                  h('b', '', {}, num(x.s)),
                ),
              ),
            ),
          ]
        : []),
      h(
        'p',
        '',
        { style: 'color:var(--soft);font-size:13.5px' },
        `${t('playersN', { n: c.players })} · ${t('seasonLeft', { m: Math.max(1, Math.round(cal.left / 60)), s: t(SEASONS[(k + 1) % 4]!) })}`,
      ),
    );
  }

  // ---- pusula ----
  private compass(s: SelfState, inside: boolean) {
    const c = this.comp,
      w = c.clientWidth,
      H = c.clientHeight,
      r = Math.min(2, devicePixelRatio);
    if (!w) return;
    if (c.width !== Math.round(w * r)) {
      c.width = Math.round(w * r);
      c.height = Math.round(H * r);
    }
    const x = c.getContext('2d')!;
    x.setTransform(r, 0, 0, r, 0, 0);
    x.clearRect(0, 0, w, H);
    const head = -this.g.input.yaw,
      span = 2.5,
      X = (b: number) => {
        const d = wrapPi(b - head);
        return Math.abs(d) > span / 2 ? null : w / 2 + (d / span) * w;
      },
      fade = (px: number) => clamp((Math.min(px, w - px) / w) * 7);
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.shadowColor = 'rgba(0,0,0,.75)';
    x.shadowBlur = 4;
    const dirs =
      lang === 'tr' ? ['K', 'KD', 'D', 'GD', 'G', 'GB', 'B', 'KB'] : ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (let i = 0; i < 24; i++) {
      const p = X((i * Math.PI) / 12);
      if (p === null) continue;
      x.globalAlpha = fade(p) * (i % 3 ? 0.4 : 0.92);
      x.fillStyle = '#fff4d9';
      if (i % 3) x.fillRect(p - 0.75, 8, 1.5, 5);
      else {
        x.font = `600 ${i % 6 ? 11 : 13}px Rubik,sans-serif`;
        x.fillText(dirs[i / 3]!, p, 11);
      }
    }
    const draw = (b: number, ic: IconName, color: string, size: number, back = false) => {
      let p = X(b);
      const off = p === null;
      if (off) {
        if (!back) return;
        p = wrapPi(b - head) > 0 ? w - 13 : 13;
      }
      x.save();
      x.globalAlpha = off ? 0.85 : Math.max(0.25, fade(p!));
      x.translate(p! - size / 2, 31 - size / 2);
      x.scale(size / 24, size / 24);
      x.fillStyle = color;
      x.fill(p2(ic), 'evenodd');
      x.restore();
    };
    const L = this.g.scene.at.light;
    if (!inside && L && this.g.scene.at.night < 0.5) draw(bearing(L.x, L.z), 'sun', '#ffe9a8', 15);
    let goal: Mark | null = null;
    for (const m of this.g.guide.marks.values()) {
      if (m.y < -9000) continue;
      const dx = m.x - s.x,
        dz = m.z - s.z;
      if (Math.hypot(dx, dz) < 3) continue;
      if (m.kind === 'goal') {
        goal = m;
        continue;
      }
      draw(
        bearing(dx, dz),
        m.kind === 'signal'
          ? (SIG[Number(m.icon)]?.[1] ?? 'come')
          : m.kind === 'event'
            ? (EVENT_ICON[m.icon ?? ''] ?? 'star')
            : MARK[m.kind],
        COLOR[m.kind],
        m.kind === 'event' ? 19 : 16,
        m.kind === 'event' || m.kind === 'hive' || m.kind === 'alarm' || m.kind === 'sos',
      );
    }
    for (const q of this.g.threats.list)
      if (
        q.kind !== 'web' &&
        q.kind !== 'bee' &&
        q.kind !== 'grub' &&
        (q.hot || q.d < (q.kind === 'hornet' ? 420 : 110))
      )
        draw(bearing(q.x - s.x, q.z - s.z), FOE[q.kind][0], q.hot ? '#ff5a3c' : '#ef8a6d', q.hot ? 20 : 16, q.hot);
    if (goal) draw(bearing(goal.x - s.x, goal.z - s.z), this.goalIcon(), '#ffcf5a', 21, true);
    x.globalAlpha = 1;
    x.shadowBlur = 0;
    x.fillStyle = '#f5b335';
    x.beginPath();
    x.moveTo(w / 2 - 5, 0);
    x.lineTo(w / 2 + 5, 0);
    x.lineTo(w / 2, 6);
    x.fill();
  }
  private goalIcon(): IconName {
    return DUTY_ICON[this.g.guide.duty?.k ?? ''] ?? 'come';
  }

  // ---- dünya işaretleri ----
  private pinFor(m: Mark): Pin {
    const ic: IconName =
      m.kind === 'goal'
        ? this.goalIcon()
        : m.kind === 'signal'
          ? (SIG[Number(m.icon)]?.[1] ?? 'come')
          : m.kind === 'event'
            ? (EVENT_ICON[m.icon ?? ''] ?? 'star')
            : MARK[m.kind];
    let p = this.pins.get(m.key);
    if (p && p.ic !== ic) {
      p.ic = ic;
      p.d.querySelector('.iw')!.replaceWith(icon(ic));
    }
    if (!p) {
      const ar = h('i', 'ar'),
        d = h('div', 'd');
      const far = h('span', 'sh'),
        label = h('span', 'l sh'),
        el = h('div', '', {}, h('div', '', {}, label, d, far));
      d.innerHTML = hexSvg(`<path class="f" d="${HEX}"/>`);
      d.append(icon(ic), ar);
      p = { el, d, ar, label, far, ic, cls: '' };
      this.pins.set(m.key, p);
      this.marks.append(el);
    }
    return p;
  }
  private pinsUpdate(s: SelfState, hide: boolean, A: Area) {
    const G = this.g,
      seen = new Set<string>();
    if (!hide && settings.marks)
      for (const m of [...G.guide.marks.values()].sort(
        (a, b) => Number(b.kind === 'goal') - Number(a.kind === 'goal'),
      )) {
        if (
          !m.world ||
          m.y < -9000 ||
          (m.kind === 'alarm' && (s.mode === Mode.cling || s.clingers > 0 || G.threats.hunter))
        )
          continue;
        const D = Math.hypot(m.x - s.x, m.y - s.y, m.z - s.z);
        if (
          m.kind === 'goal' &&
          (D < 1.6 || (G.guide.step?.foe && G.threats.list.some((q) => q.id === G.guide.step!.who)))
        )
          continue; /* avın kendi işareti yeter */
        const keep =
            m.kind === 'goal' || m.kind === 'sos' || m.kind === 'alarm' || m.kind === 'signal' || m.kind === 'food',
          q = place(G, A, m.x, m.y, m.z, keep);
        if (!q) continue;
        const p = this.pinFor(m);
        seen.add(m.key);
        const cls = `mk ${m.kind}${D > 900 && m.kind !== 'goal' ? ' far' : ''}${m.kind === 'goal' && G.guide.step?.tone === 1 ? ' hot' : ''}`;
        if (p.cls !== cls) {
          p.cls = cls;
          p.el.className = cls;
        }
        p.el.style.transform = `translate(${q.x.toFixed(1)}px,${q.y.toFixed(1)}px)`;
        show(p.ar, q.ang !== null);
        if (q.ang !== null) p.ar.style.transform = `rotate(${q.ang}rad)`;
        text(
          p.label,
          m.kind === 'signal'
            ? t(SIG[Number(m.icon)]?.[0] ?? 'sigCome')
            : m.kind === 'event'
              ? event(m.icon ?? '')[0]
              : m.label,
        );
        text(p.far, D > 3 ? dist(D) : '');
      }
    for (const [k, p] of this.pins)
      if (!seen.has(k)) {
        p.el.remove();
        this.pins.delete(k);
      }
  }
  /** Yalnız gerçek oyuncuların adı görünür; botlar kalabalıktır. */
  private tagsUpdate(s: SelfState, hide: boolean) {
    const G = this.g,
      seen = new Set<number>();
    if (!hide && settings.names)
      for (const [id, o] of G.net.remotes) {
        const f = o.net.flags;
        if (f & EntFlag.bot || o.net.kind > Kind.hornet || (o.net.kind === Kind.hornet && s.kind !== Kind.hornet))
          continue;
        const p = G.seen(id);
        if (!p) continue;
        const d = Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z);
        if (d > 190) continue;
        const q = G.project(
          p.x,
          p.y + (o.net.kind === Kind.hornet ? 1.7 : 1) * (MOVE[o.net.kind]?.scale ?? 0.4) * 2.2 + 0.2,
          p.z,
        );
        if (!q || q[0] < 0 || q[0] > G.view.w || q[1] < 0 || q[1] > G.view.h) continue;
        let e = this.tags.get(id);
        if (!e) {
          const n = h('span', 'sh', {}, o.net.name),
            el = h('div', `nm${f & EntFlag.friend ? ' fr' : ''}${o.net.kind === Kind.hornet ? ' hr' : ''}`, {}, n);
          e = { el, s: n };
          this.tags.set(id, e);
          this.names.append(el);
        }
        seen.add(id);
        e.el.style.transform = `translate(${q[0].toFixed(1)}px,${q[1].toFixed(1)}px)`;
        e.el.style.opacity = clamp(1.3 - d / 150).toFixed(2);
      }
    for (const [id, e] of this.tags)
      if (!seen.has(id)) {
        e.el.remove();
        this.tags.delete(id);
      }
  }

  // ---- bağlam düğmesi ve yan düğmeler ----
  /** Result of the last timed press: 2 on time, 1 held to the end, 0 too early. */
  private grade(q: number, n: number) {
    this.dull = q === 1 ? this.dull + 1 : q === 2 ? 0 : this.dull;
    if (q === 2) this.onCue('fine');
    text(this.gr, q === 2 ? `${t('gFine')}${n > 1 ? ` ×${n}` : ''}` : t(q ? 'gSlow' : 'gEarly'));
    this.gr.className = 'grade sh';
    void this.gr.offsetWidth;
    this.gr.className = `grade sh go g${q}`;
    if (this.dull >= 3) {
      this.dull = 0;
      this.tip('tipZone');
    }
  }
  private hurtNear(s: SelfState) {
    for (const [id] of this.g.net.remotes) {
      const p = this.g.seen(id);
      if (p && p.mode === Mode.down && Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 4.5) return true;
    }
    return false;
  }
  private context(s: SelfState, inside: boolean) {
    const G = this.g,
      bee = s.kind === Kind.bee,
      fly = s.mode === Mode.fly,
      free = s.hp > 0 && s.mode !== Mode.held;
    let label = '',
      key = keycap('use'),
      v = 0;
    this.canLand = false;
    const who = () => {
      const o = G.net.remotes.get(s.hintRef);
      return o ? o.net.name : '';
    };
    if (free) {
      if (
        s.hint > Hint.land &&
        s.hint !== Hint.inspect &&
        s.hint !== Hint.dance &&
        s.mode !== Mode.dance &&
        s.mode !== Mode.cling
      ) {
        label = hint(s.hint, who());
        v = s.prog;
        if (s.pace) {
          let n = 0;
          for (const i of G.pred.pending) if (i.btn & Btn.use) n++;
          v = Math.min(1, v + s.pace * n * DT);
        }
      } else if (fly) {
        const q = G.assist.spot;
        if (q && (q.d < 34 || G.assist.busy === 'land')) {
          this.canLand = true;
          const f = q.id >= 0 ? FLOWERS[G.world.flowers[q.id]!.sp] : null;
          label = f ? t('tLandF', { f: lang === 'tr' ? f.tr : f.en }) : t('tLand');
        }
      }
    }
    const work = !!label && s.sweet > 0,
      now = work && !!(G.input.btn & Btn.use) && v >= s.sweet && v <= s.sweet + s.wide,
      spent = !!label && !!s.spent;
    if (now && !this.inZone) this.onCue('zone');
    this.inZone = now;
    if (now) label = t('gNow');
    else if (spent) label = t('gSpent');
    if (work) this.tip('tipZone', true, 9);
    this.prompt.classList.toggle('work', work);
    this.prompt.classList.toggle('now', now);
    this.prompt.classList.toggle('spent', spent);
    if (work) {
      this.ring.style.setProperty('--z', s.sweet.toFixed(3));
      this.ring.style.setProperty('--w', s.wide.toFixed(3));
    }
    show(this.prompt, !!label);
    if (label) {
      html(this.pk, key);
      text(this.pt, label);
      this.ring.style.setProperty('--v', clamp(v).toFixed(3));
      this.prompt.classList.toggle('on', !!(G.input.btn & Btn.use));
    }
    const step = G.guide.duty?.step ?? 99,
      up = s.mode === Mode.walk && !!(s.flags & Flag.canFly);
    this.lift = free && up && (step === 5 || step === 20);
    if (touch()) return;
    const foe = G.assist.foe,
      near = !!foe && foe.d < 26,
      hurt = this.hurtNear(s),
      c: [string, string][] = [];
    if (free && s.mode === Mode.cling) c.push(['warm', t('tShiver')], ['up', t('tLet')]);
    else if (free) {
      if (s.mode === Mode.dance) c.push(['dance', t('tStop')]);
      else if (s.flags & Flag.danceReady) c.push(['dance', t('tDance')]);
      if (bee) {
        if (near) c.push(['attack', t('tAttack')]);
        if (near && foe!.kind === 'hornet') c.push(['guard', t('tClingH')]);
        if (near && !foe!.meek && s.flags & Flag.dash) c.push(['dash', t('kDash')]);
        if (s.flags & Flag.holding) c.push(['guard', t('tDrop')]);
        else if (hurt && !near) c.push(['guard', t('tCarry')]);
      } else {
        if (s.flags & Flag.holding) c.push(['guard', t('tDrop')]);
        else if (near && !(s.flags & Flag.prey)) c.push(['guard', t('tGrabH')], ['attack', t('tBite')]);
        else if (hurt && !(s.flags & Flag.prey)) c.push(['guard', t('tGrab')]);
      }
      if ((s.heat < 33 || G.guide.duty?.k === 'warm') && s.mode === Mode.walk) c.push(['warm', t('tWarm')]);
      if (up && (!label || s.hint === Hint.rest || !bee || !inside || step === 5)) c.push(['up', t('tFly')]);
    }
    const k = c.map((q) => q.join()).join('|') + inside;
    if (k !== this.chipKey) {
      this.chipKey = k;
      this.chips.replaceChildren(
        ...c.map(([b, l]) => {
          const e = h('div', 'sh');
          e.innerHTML = keycap(b);
          e.append(l);
          return e;
        }),
      );
    }
  }
  private danger(s: SelfState) {
    const held = s.mode === Mode.held && s.hp > 0,
      dn = s.hp <= 0 && s.mode !== Mode.dead;
    show(this.mash, held);
    if (held) {
      const w = !!(s.flags & Flag.web),
        b = (this.mash as any)._b as HTMLElement,
        tch = touch();
      show(b, tch);
      show(this.mash.firstElementChild as HTMLElement, !tch);
      html(this.mashT, `${rich(t(w ? 'inWeb' : 'held'))}. ${tch ? t('mashT') : rich(t('mashD'))}`);
      this.mashM.style.setProperty('--v', s.prog.toFixed(3));
    }
    show(this.down, dn);
    this.root.classList.toggle('isdown', dn);
    if (dn) {
      text(this.downN, String(Math.max(0, Math.ceil(s.prog * 60))));
      ((this.down as any)._c as HTMLElement).style.setProperty('--v', s.prog.toFixed(3));
    }
    const cl = s.mode === Mode.cling,
      bl = cl || (s.kind === Kind.hornet && s.clingers > 0);
    show(this.ball, bl);
    if (bl) {
      let n = s.clingers;
      if (cl) {
        n = 1;
        for (const [id, o] of this.g.net.remotes) {
          const p = this.g.seen(id);
          if (o.net.kind === Kind.bee && p && p.mode === Mode.cling && Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 5)
            n++;
        }
      }
      text(this.ballB, cl ? `${t('ballT')}: ${num(33 + s.meter * 13, 1)} °C` : t('ballOn', { n }));
      this.ballM.style.setProperty('--v', s.meter.toFixed(3));
      text(this.ballS, cl ? t('ballD', { n }) : t('ballShake'));
    }
  }

  update(dt: number) {
    this.t += dt;
    const s = this.g.net.self;
    if (!s || !this.shown) return;
    const inside = !!(s.flags & Flag.inside),
      bee = s.kind !== Kind.hornet,
      g = this.gz,
      dead = s.mode === Mode.dead,
      busy = dead || s.hp <= 0 || s.mode === Mode.held;
    if (this.tipT > 0 && ((this.tipT -= dt) <= 0 || busy)) {
      this.tipT = 0;
      this.tipEl.classList.add('bye');
    }
    this.context(s, inside);
    this.danger(s);
    if ((this.boxT -= dt) < 0) {
      this.boxT = 0.3;
      this.boxes = [];
      for (const g of [
        [this.card],
        [this.ev],
        [this.choice.root],
        [this.ground],
        [this.cellsEl, this.life],
        this.fest.busy ? [...this.fest.root.children] : [...this.toasts.children],
        ...[...document.querySelectorAll('#touch .tb')].map((e) => [e]),
      ]) {
        const b: Box = [1e9, 1e9, -1, -1];
        for (const e of g) {
          const r = e.getBoundingClientRect();
          if (r.width > 8 && r.height > 8) {
            b[0] = Math.min(b[0], r.left);
            b[1] = Math.min(b[1], r.top);
            b[2] = Math.max(b[2], r.right);
            b[3] = Math.max(b[3], r.bottom);
          }
        }
        if (b[2] > 0) this.boxes.push(b);
      }
    }
    const A = area(this.g, this.boxes);
    this.pinsUpdate(s, busy, A);
    this.foe.update(dt, A, dead || s.hp <= 0);
    this.tagsUpdate(s, dead);
    this.dodge(s, dt);
    this.choice.update(dt);
    this.root.classList.toggle('choosing', !!this.choice.open);
    this.fest.hold = (this.g.threats.hunter?.d ?? 1e9) < 160 || s.mode === Mode.held;
    this.fest.update(dt);
    this.ttl = Math.max(0, this.ttl - dt);
    if (this.doneUntil && this.t > this.doneUntil) {
      this.doneUntil = 0;
      this.duty(true);
    }
    if ((this.slow -= dt) > 0) return;
    this.slow = 0.08;
    this.event();
    this.grounds(s, inside, 0.08);
    g.energy!.set(s.energy / 100, String(Math.round(s.energy)), s.energy < 22 ? 'low' : '');
    g.hp!.set(s.hp / 100, String(Math.ceil(s.hp)), s.hp < 35 ? 'low' : '');
    g.heat!.set((s.heat - 14) / 32, `${Math.round(s.heat)}°`, s.heat < 30 ? 'cold' : s.heat > 42 ? 'low' : '');
    g.heat!.el.style.setProperty('--k', s.heat < 30 ? '#79b8ff' : s.heat > 42 ? '#ff5a30' : '#f08a3c');
    const ld = (k: string, v: number, on = v > 0.015) => g[k]!.set(v, '', on ? '' : 'gone');
    ld('nectar', s.nectar);
    ld('pollen', s.pollen);
    ld('water', s.water);
    ld('resin', s.resin);
    ld('jelly', s.jelly, bee && inside && s.jelly > 0.03);
    {
      const c = this.g.pred.body.dash,
        all = s.flags & Flag.quick ? DASH.quick : DASH.cool;
      g.dash!.set(1 - c / all, '', !(s.flags & Flag.dash) && c <= 0 ? 'gone' : c > 0 ? 'wait' : '');
    }
    const st = stage(s.age);
    text(
      this.lifeT,
      bee
        ? `${t('day', { d: Math.floor(s.age) + 1 })} · ${job(st)}`
        : `${t('hornet')} · ${t('nestSugar')} ${this.s.col?.nest ?? 0}`,
    );
    (this.life.lastElementChild as HTMLElement).style.setProperty('--v', clamp(s.age / LIFE_DAYS).toFixed(3));
    if (!this.doneUntil) {
      this.dutyN();
      this.now();
    }
    this.meet(bee);
    if (
      this.spray &&
      this.t > this.spray &&
      s.hp > 0 &&
      Math.hypot(s.x - GARDEN.x, s.z - GARDEN.z) < 270 &&
      s.y < 130 &&
      this.t > this.sprayT
    ) {
      this.sprayT = this.t + 5;
      this.toast(t('nSprayIn'), 'alarm', 'bad', 4.5, 'spray');
      this.onCue('warn');
    }
    if (settings.compass) this.compass(s, inside);
    this.tips(s, inside);
    this.last = s;
  }
}

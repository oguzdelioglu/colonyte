// Açılış ekranı: arkada orijinal makro sahne, solda isim, taraf ve başlama düğmesi. Üyelik yok.
import { h, icon, logo, text, show } from './dom.ts';
import { job, lang, num, setLang, stage, t, type Key } from './i18n.ts';
import { calendar } from '../../../shared/seasons.ts';
import { PATHS, REPO } from '../links.ts';
import { recoverSheet, settingsSheet } from './panels.ts';
import type { Session } from '../game/session.ts';

export const SEASONS: Key[] = ['spring', 'summer', 'autumn', 'winter'];
const SEASON_ICON = ['flower', 'sun', 'empty', 'snow'] as const;
export class Menu {
  root = h('div', '', { id: 'menu' });
  side = 0;
  private s: Session;
  private name = h('input', '', {
    maxlength: 16,
    autocomplete: 'off',
    autocapitalize: 'words',
    spellcheck: 'false',
    enterkeyhint: 'go',
    id: 'name',
  });
  private go = h('button', 'btn go', { type: 'submit' });
  private note = h('p', 'm-note', { role: 'status' });
  private saved = h('p', 'm-saved');
  private now = h('span', 'now');
  private sides: HTMLButtonElement[] = [];
  private quota = h('em');
  private mark!: HTMLElement;
  private p = 0;
  private touched = false; /** modeller hazır mı */
  ready = false;
  private queued = false;
  busy = false;
  onPlay: (name: string, side: number) => void = () => {};
  onSide: (side: number) => void = () => {};
  onTap: () => void = () => {};
  constructor(s: Session) {
    this.s = s;
    this.name.value = s.name;
    this.name.addEventListener('input', () => {
      this.touched = true;
      this.name.closest('.field')?.classList.remove('bad');
    });
    this.build();
    document.body.append(this.root);
  }
  /** Dil değişince de yeniden kurulur. */
  build() {
    const pick = (k: number, a: Key, d: Key, extra: Node | null) => {
      const b = h(
        'button',
        'side',
        { type: 'button', role: 'radio', 'data-k': k, onclick: () => this.choose(k) },
        h('b', '', {}, t(a)),
        h('span', '', {}, t(d)),
        extra,
      );
      this.sides[k] = b;
      return b;
    };
    this.name.placeholder = t('namePh');
    this.mark = h('h1', '', {});
    this.mark.innerHTML = logo();
    const form = h(
      'form',
      'm-form',
      {
        onsubmit: (e: Event) => {
          e.preventDefault();
          this.submit();
        },
      },
      h('label', 'field', {}, h('span', '', {}, t('name')), this.name),
      h(
        'div',
        'pick',
        { role: 'radiogroup', 'aria-label': t('sides') },
        pick(0, 'bee', 'beeD', null),
        pick(1, 'hornet', 'hornetD', this.quota),
      ),
      this.note,
      h('div', 'm-go', {}, this.go, this.saved),
    );
    this.root.replaceChildren(
      h(
        'div',
        'm-top',
        {},
        h(
          'button',
          'btn quiet',
          {
            type: 'button',
            'aria-label': t('lang'),
            onclick: () => {
              this.onTap();
              setLang(lang === 'tr' ? 'en' : 'tr');
            },
          },
          lang === 'tr' ? 'English' : 'Türkçe',
        ),
        h(
          'button',
          'btn quiet',
          {
            type: 'button',
            'aria-label': t('settings'),
            onclick: () => {
              this.onTap();
              settingsSheet();
            },
          },
          icon('gear'),
        ),
      ),
      h(
        'main',
        'm-main',
        {},
        this.mark,
        h('p', 'm-tag', {}, t('tagline')),
        h('p', 'm-intro', {}, t('intro')),
        form,
        h(
          'a',
          'm-guide',
          { href: PATHS[lang] },
          icon('book'),
          h('span', '', {}, h('b', '', {}, t('guideAll')), h('small', '', {}, t('guideD'))),
        ),
      ),
      h(
        'footer',
        'm-foot',
        {},
        this.now,
        h('a', 'link src', { href: REPO, target: '_blank', rel: 'noopener' }, icon('github'), t('srcL')),
        h(
          'button',
          'link',
          {
            type: 'button',
            onclick: () => {
              this.onTap();
              recoverSheet(this.s);
            },
          },
          t('recoverT'),
        ),
      ),
    );
    this.choose(this.side, true);
    this.progress(this.p);
    this.refresh();
  }
  choose(k: number, quiet = false) {
    if (!quiet) this.onTap();
    this.side = k;
    this.sides.forEach((b, i) => {
      b.setAttribute('aria-checked', String(i === k));
      b.tabIndex = i === k ? 0 : -1;
    });
    this.say('');
    this.refresh();
    this.onSide(k);
  }
  progress(p: number) {
    this.p = p;
    this.mark.style.setProperty('--p', String(p));
    if (!this.ready) this.label();
  }
  private label() {
    const w = !this.ready || this.busy;
    this.go.classList.toggle('wait', w);
    this.go.style.setProperty('--p', this.busy ? '100%' : `${Math.round(this.p * 100)}%`);
    const me = this.s.peek?.me;
    text(
      this.go,
      this.busy
        ? t('connecting')
        : !this.ready
          ? t('loadingP', { p: Math.round(this.p * 100) })
          : this.side === 1
            ? t('playHornet')
            : t(me?.bee ? 'resume' : 'play'),
    );
  }
  setReady() {
    this.ready = true;
    this.p = 1;
    this.label();
    if (this.queued) this.submit();
  }
  say(m: string, bad = false) {
    this.note.className = `m-note${bad ? ' err' : ''}`;
    text(this.note, m);
  }
  submit() {
    const n = this.name.value.trim();
    if (!n) {
      const f = this.name.closest('.field')!;
      f.classList.remove('bad');
      void (f as HTMLElement).offsetWidth;
      f.classList.add('bad');
      this.say(t('needName'), true);
      this.name.focus();
      return;
    }
    if (this.side === 1 && this.full()) {
      this.say(t('quotaFull'), true);
      return;
    }
    this.onTap();
    if (!this.ready) {
      this.queued = true;
      return;
    }
    this.queued = false;
    this.name.blur();
    this.busy = true;
    this.label();
    this.onPlay(n, this.side);
  }
  private full() {
    const p = this.s.peek;
    return !!p && !p.me?.hornet && p.quota.have >= p.quota.cap;
  }
  /** Sunucudan gelen son durum: kayıtlı ömür, kota, mevsim ve nüfus. */
  refresh() {
    const p = this.s.peek,
      me = p?.me;
    if (me?.name && !this.touched && !this.name.value) this.name.value = me.name;
    this.quota.textContent = p ? t('quota', { n: p.quota.have, c: p.quota.cap }) : '';
    this.sides[1]?.setAttribute('aria-disabled', String(this.full()));
    const s =
      this.side === 1
        ? me?.hornet
          ? t('savedHornet')
          : ''
        : me?.bee
          ? t('savedBee', { d: Math.floor(me.bee.age) + 1, j: job(stage(me.bee.age)) })
          : me && me.lives > 0
            ? t('livesN', { n: me.lives + 1 })
            : '';
    this.saved.textContent = s;
    show(this.saved, !!s);
    if (p) {
      const c = calendar(p.now),
        k = Math.floor(c.season);
      this.now.replaceChildren(
        icon(SEASON_ICON[k]!),
        h(
          'span',
          '',
          {},
          `${t(SEASONS[k]!)} · ${t('popN', { n: num(p.col.pop) })} · ${p.players ? t('players', { n: p.players }) : t('playersNone')}`,
        ),
      );
    }
    if (this.s.status === 'offline') this.say(t('serverDown'), true);
    else if (this.note.textContent === t('serverDown')) this.say('');
    this.label();
  }
  open() {
    this.busy = false;
    this.root.classList.remove('out');
    show(this.root, true);
    this.label();
  }
  close() {
    this.root.classList.add('out');
    setTimeout(() => {
      if (this.root.classList.contains('out')) show(this.root, false);
    }, 520);
  }
  get visible() {
    return !this.root.hidden && !this.root.classList.contains('out');
  }
}

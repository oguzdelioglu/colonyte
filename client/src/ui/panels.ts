// Pencereler: mola, ayarlar, kontroller, davet, kurtarma kodu. <dialog> odağı ve Esc'yi kendisi yönetir.
import { h, icon, moveKeys, show, text, touch, type IconName } from './dom.ts';
import { lang, num, onLang, setLang, t, type Key } from './i18n.ts';
import { PATHS } from '../links.ts';
import { BASE, GROUPS, RANGE, change, reset, settings, type Settings } from './store.ts';
import { ACTIONS, DEFAULTS, actionOf, bind, keyName, primary, type Action } from '../game/keys.ts';
import { qrSvg } from './qr.ts';
import type { Session } from '../game/session.ts';

let cur: { el: HTMLDialogElement; build: () => HTMLElement[]; done: () => void } | null = null;
export const sheetOpen = () => cur !== null;
/** Tek pencere açık kalır; yenisi öncekinin yerine geçer. done: pencere kapanınca. */
export function sheet(build: () => HTMLElement[], done: () => void = () => {}, cls = '') {
  closeSheet(true);
  const el = h('dialog', `modal ${cls}`.trim()),
    box = h('div', 'sheet');
  box.append(...build());
  el.append(box);
  document.body.append(el);
  el.addEventListener('cancel', (e) => {
    e.preventDefault();
    if (stopBind) stopBind();
    else closeSheet();
  });
  el.addEventListener('pointerdown', (e) => {
    if (e.target === el) closeSheet();
  });
  cur = { el, build, done };
  el.showModal();
  (box.querySelector('.go,.tab[aria-selected=true],.btn,button,input') as HTMLElement | null)?.focus({
    preventScroll: true,
  });
}
export function closeSheet(silent = false) {
  const c = cur;
  if (!c) return;
  cur = null;
  stopBind?.();
  document.documentElement.classList.remove('docked', 'dock-hud');
  c.el.close();
  c.el.remove();
  if (!silent) c.done();
}
onLang(() => {
  if (cur) cur.el.firstElementChild!.replaceChildren(...cur.build());
});

// Tıklama olayı işleve geçirilmez: closeSheet onu 'silent' sanıp önceki pencereye dönmeyi atlardı.
const back = () => h('button', 'btn', { type: 'button', onclick: () => closeSheet() }, t('back')),
  line = () => h('div', 'hr');
const item = (ic: IconName, k: Key, f: () => void, cls = 'btn') =>
  h('button', cls, { type: 'button', onclick: () => f() }, icon(ic), t(k));
/** Yerel ağ adresi http olduğundan pano arayüzü yoktur; o zaman gizli bir alandan kopyalanır. */
const copy = async (s: string) => {
  try {
    await navigator.clipboard.writeText(s);
    return true;
  } catch {
    /* aşağıda */
  }
  const i = h('input', '', { value: s, readonly: true }),
    was = document.activeElement as HTMLElement | null;
  i.style.cssText = 'position:fixed;top:0;opacity:0';
  (cur?.el ?? document.body).append(i);
  i.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    /* izin yok */
  }
  i.remove();
  was?.focus({ preventScroll: true });
  return ok;
};

type Tab = keyof typeof GROUPS;
const TABS: [Tab, IconName, Key][] = [
  ['camera', 'camera', 'tabCam'],
  ['view', 'screen', 'tabView'],
  ['control', 'keys', 'tabCtl'],
  ['sound', 'note', 'tabSnd'],
  ['hud', 'layers', 'tabHud'],
];
/** Yenilenince geçerli olan ayarlar: sayfa açılırkenki değerleriyle karşılaştırılır. */
const BOOT = { quality: settings.quality, grass: settings.grass, hair: settings.hair },
  stale = () =>
    settings.quality !== BOOT.quality ||
    Math.abs(settings.grass - BOOT.grass) > 0.02 ||
    Math.abs(settings.hair - BOOT.hair) > 0.02;
type Num = { [K in keyof Settings]: Settings[K] extends number ? K : never }[keyof Settings];
type Bool = { [K in keyof Settings]: Settings[K] extends boolean ? K : never }[keyof Settings];
const pct = (v: number) => (lang === 'tr' ? `%${Math.round(v * 100)}` : `${Math.round(v * 100)}%`),
  times = (v: number) => `${num(v, 2)}×`,
  signed = (v: number) => (Math.abs(v) < 0.005 ? '0' : `${v > 0 ? '+' : '−'}${Math.round(Math.abs(v) * 100)}`);
let tab: Tab = 'camera',
  stopBind: (() => void) | null = null;
/** live: oyun arkada sürüyor. Pencere kenara yanaşır ve arka plan kararmaz; değişen ayar anında görülür. */
export function settingsSheet(ret: () => void = () => {}, live = false) {
  const re = h('button', 'btn', { type: 'button', onclick: () => location.reload() }, icon('reset'), t('reload')),
    reBox = h('div', 'reload', {}, h('p', '', {}, t('qNote')), re),
    sync = () => show(reBox, stale());
  const label = (k: Key, note?: Key) => h('span', '', {}, t(k), note ? h('small', '', {}, t(note)) : null);
  const slide = (k: Key, key: Num, f: (v: number) => string, note?: Key) => {
    const [lo, hi] = RANGE[key]!,
      two = lo < 0;
    const out = h('output', '', {}, f(settings[key])),
      e = h('input', two ? 'mid' : '', {
        type: 'range',
        min: lo,
        max: hi,
        step: 0.01,
        value: settings[key],
        'aria-label': t(k),
        oninput: () => {
          let n = Number(e.value);
          if (two && Math.abs(n) < 0.05) n = 0;
          paint(n);
          change({ [key]: n } as Partial<Settings>);
          sync();
        },
        ondblclick: () => {
          e.value = String(BASE[key]);
          e.dispatchEvent(new Event('input'));
        },
      }),
      paint = (n: number) => {
        e.style.setProperty('--v', `${((n - lo) / (hi - lo)) * 100}%`);
        text(out, f(n));
      };
    paint(settings[key]);
    return h('div', 'set sl', {}, label(k, note), out, e);
  };
  const sw = (k: Key, key: Bool, note?: Key, f: () => void = () => {}) => {
    const e = h('button', 'sw', {
      type: 'button',
      role: 'switch',
      'aria-checked': String(settings[key]),
      'aria-label': t(k),
      onclick: () => {
        const v = !settings[key];
        e.setAttribute('aria-checked', String(v));
        change({ [key]: v } as Partial<Settings>);
        f();
      },
    });
    return h('div', 'set', {}, label(k, note), e);
  };
  const seg = <T extends string | number>(k: Key, v: T, o: [T, string][], f: (v: T) => void, note?: Key) => {
    const bs = o.map(([id, n]) =>
      h(
        'button',
        '',
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(id === v),
          onclick: () => {
            bs.forEach((b, i) => b.setAttribute('aria-checked', String(o[i]![0] === id)));
            f(id);
          },
        },
        n,
      ),
    );
    return h(
      'div',
      `set${o.length > 2 ? ' wide' : ''}`,
      {},
      label(k, note),
      h('div', 'seg', { role: 'radiogroup', 'aria-label': t(k) }, ...bs),
    );
  };
  const head = (k: Key) => h('h3', '', {}, t(k));
  /** Tuş atama satırı: düğmeye basılır, ardından yeni tuşa ya da fare düğmesine. Esc vazgeçer. */
  const binder = (): HTMLElement => {
    const dl = h('div', 'binds'),
      draw = () =>
        dl.replaceChildren(
          ...ACTIONS.map((a) => {
            const b = h(
              'button',
              `bind${settings.keys[a] ? ' own' : ''}`,
              { type: 'button', 'aria-label': `${t(ACT[a])}: ${keyName(primary(a))}`, onclick: () => listen(a, b) },
              keyName(primary(a)),
            );
            return h('div', '', {}, h('span', '', {}, t(ACT[a])), b);
          }),
        );
    const listen = (a: Action, b: HTMLButtonElement) => {
      stopBind?.();
      b.classList.add('wait');
      text(b, t('bindWait'));
      const done = () => {
          removeEventListener('keydown', key, true);
          removeEventListener('mousedown', mouse, true);
          stopBind = null;
          draw();
        },
        set = (c: string) => {
          const ok = bind(a, c);
          done();
          if (!ok) {
            const x = dl.children[ACTIONS.indexOf(a)]?.lastElementChild;
            x?.classList.add('no');
          }
          (dl.children[ACTIONS.indexOf(a)]?.lastElementChild as HTMLElement | undefined)?.focus({
            preventScroll: true,
          });
        };
      const key = (e: KeyboardEvent) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (e.code === 'Escape') done();
          else set(e.code);
        },
        mouse = (e: MouseEvent) => {
          e.preventDefault();
          e.stopImmediatePropagation();
          if (e.button === 0 && e.target !== b && !(e.target as HTMLElement).closest('.bind')) {
            done();
            return;
          }
          set(`Mouse${e.button}`);
        };
      stopBind = done;
      setTimeout(() => {
        if (stopBind !== done) return;
        addEventListener('keydown', key, true);
        addEventListener('mousedown', mouse, true);
      }, 60);
    };
    draw();
    return dl;
  };
  const root = document.documentElement;
  const page: Record<Tab, () => (HTMLElement | null)[]> = {
    camera: () => [
      slide('camDist', 'dist', times),
      slide('camFov', 'fov', times),
      slide('camHigh', 'height', signed),
      slide('camSide', 'side', signed, 'camSideD'),
      slide('camSoft', 'soft', pct, 'camSoftD'),
      slide('camFollow', 'follow', pct, 'camFollowD'),
      head('hLook'),
      slide('sens', 'sens', times),
      slide('sensY', 'sensY', times),
      touch() ? slide('sensT', 'sensT', times) : slide('sensP', 'sensP', times),
      sw('invert', 'invert'),
      sw('invertX', 'invertX'),
      head('hMotion'),
      sw('shakeL', 'shake', 'shakeD'),
      slide('shakeK', 'shakeK', pct),
      slide('rushL', 'rush', pct, 'rushD'),
      slide('bankL', 'bank', pct),
    ],
    view: () => [
      seg(
        'quality',
        settings.quality,
        [
          ['', t('qAuto')],
          ['high', t('qHigh')],
          ['mid', t('qMid')],
          ['low', t('qLow')],
        ],
        (quality) => {
          change({ quality });
          sync();
        },
      ),
      slide('resL', 'res', pct),
      sw('autoL', 'auto', 'autoD'),
      slide('lightL', 'light', pct),
      slide('bloomL', 'bloom', pct),
      sw('dofL', 'dof', 'dofD'),
      h(
        'div',
        'set',
        {},
        label('shadowL', 'shadowD'),
        ((): HTMLElement => {
          const e = h('button', 'sw', {
            type: 'button',
            role: 'switch',
            'aria-label': t('shadowL'),
            'aria-checked': String(settings.shadow >= 1),
            onclick: () => {
              const v = settings.shadow < 1;
              e.setAttribute('aria-checked', String(v));
              change({ shadow: v ? 1 : 0 });
            },
          });
          return e;
        })(),
      ),
      slide('grassL', 'grass', pct),
      slide('hairL', 'hair', pct),
      head('hFlow'),
      seg(
        'fpsL',
        settings.fps,
        [
          [0, t('fpsFree')],
          [30, '30'],
          [60, '60'],
          [120, '120'],
        ],
        (fps) => change({ fps }),
      ),
      sw('meterL', 'meter', 'meterD'),
    ],
    control: () => [
      sw('aidLand', 'aidLand', 'aidLandD'),
      sw('aidFoe', 'aidFoe', 'aidFoeD'),
      sw('buzzL', 'buzz', 'buzzD'),
      ...(touch()
        ? [head('hTouch'), slide('padL', 'pad', pct), slide('padAL', 'padA', pct), sw('leftyL', 'lefty', 'leftyD')]
        : [
            sw('runLock', 'runLock', 'runLockD'),
            sw('tap2', 'tap2', 'tap2D'),
            head('hKeys'),
            h('p', '', {}, t('bindD')),
            binder(),
          ]),
    ],
    sound: () => [
      slide('sound', 'vol', pct),
      slide('vFx', 'vFx', pct),
      slide('vWing', 'vWing', pct),
      slide('vAmb', 'vAmb', pct),
      slide('vUi', 'vUi', pct),
    ],
    hud: () => [
      seg(
        'lang',
        lang,
        [
          ['tr', 'Türkçe'],
          ['en', 'English'],
        ],
        (l) => setLang(l),
      ),
      slide('hudL', 'hud', pct),
      sw('marksL', 'marks', 'marksD'),
      sw('namesL', 'names'),
      sw('numsL', 'nums'),
      sw('compL', 'compass'),
      sw('tipsL', 'tips'),
      head('hAccess'),
      sw('cbL', 'cb', 'cbD'),
      sw('calmL', 'calm', 'calmD'),
    ],
  };
  const build = () => {
    stopBind?.();
    const body = h('div', 'sbody', { role: 'tabpanel' }),
      bar = h('div', 'tabs', { role: 'tablist' });
    const open = (k: Tab, focus = false) => {
      stopBind?.();
      tab = k;
      root.classList.toggle('dock-hud', live && k === 'hud');
      for (const b of bar.children) {
        const on = (b as HTMLElement).dataset.k === k;
        b.setAttribute('aria-selected', String(on));
        (b as HTMLElement).tabIndex = on ? 0 : -1;
        if (on && focus) (b as HTMLElement).focus();
        if (on) (b as HTMLElement).scrollIntoView?.({ inline: 'nearest', block: 'nearest' });
      }
      body.setAttribute('aria-label', t(TABS.find((x) => x[0] === k)![2]));
      body.replaceChildren(...page[k]().filter((x) => x !== null));
      body.scrollTop = 0;
    };
    for (const [k, ic, n] of TABS)
      bar.append(
        h(
          'button',
          'tab',
          {
            type: 'button',
            role: 'tab',
            'data-k': k,
            onclick: () => open(k),
            onkeydown: (e: Event) => {
              const d =
                (e as KeyboardEvent).key === 'ArrowRight' ? 1 : (e as KeyboardEvent).key === 'ArrowLeft' ? -1 : 0;
              if (d) {
                e.preventDefault();
                open(TABS[(TABS.findIndex((x) => x[0] === tab) + d + TABS.length) % TABS.length]![0], true);
              }
            },
          },
          icon(ic),
          h('span', '', {}, t(n)),
        ),
      );
    open(tab);
    sync();
    return [
      h('h2', '', {}, t('settings')),
      bar,
      body,
      reBox,
      h(
        'div',
        'sfoot',
        {},
        h(
          'button',
          'btn',
          {
            type: 'button',
            onclick: () => {
              reset(tab);
              open(tab);
              sync();
            },
          },
          icon('reset'),
          t('defaults'),
        ),
        back(),
      ),
    ];
  };
  sheet(build, ret, `sets${live ? ' dock' : ''}`);
  root.classList.toggle('docked', live);
}
const ACT: Record<Action, Key> = {
  fwd: 'kFwd',
  back: 'kBack',
  left: 'kLeft',
  right: 'kRight',
  up: 'kUp',
  down: 'kDown',
  sprint: 'kSprint',
  dash: 'kDash',
  use: 'kUse',
  attack: 'kAttack',
  guard: 'kGuard',
  warm: 'kWarm',
  dance: 'kDance',
  vision: 'kVision',
  wheel: 'kWheel',
  skip: 'kSkip',
  colony: 'kColony',
  give: 'kGive',
  pause: 'kPause',
};
const TOUCH: [IconName, Key][] = [
  ['use', 'kUse'],
  ['up', 'kUp'],
  ['down', 'kDown'],
  ['sprint', 'kSprint'],
  ['dash', 'kDash'],
  ['sting', 'kAttack'],
  ['guard', 'kGuard'],
  ['warm', 'kWarm'],
  ['dance', 'kDance'],
  ['eye', 'kVision'],
  ['wheel', 'kWheel'],
  ['hex', 'kColony'],
];
/** Kısa başvuru: şu anki tuş düzeniyle. */
export function controlsSheet(ret: () => void = () => {}) {
  sheet(() => {
    const dl = h('dl', 'keys'),
      row = (ks: string[], k: Key) =>
        dl.append(h('dt', '', {}, ...ks.map((x) => h('kbd', '', {}, x))), h('dd', '', {}, t(k)));
    if (touch())
      for (const [i, k] of TOUCH) {
        const d = h('dt', 'tk');
        d.append(icon(i));
        dl.append(d, h('dd', '', {}, t(k)));
      }
    else {
      row([moveKeys()], 'kMove');
      row([t('mouse')], 'kLook');
      row([t('scroll')], 'kZoom');
      for (const a of ACTIONS.slice(4))
        row(
          a === 'wheel'
            ? [keyName(primary(a)), '1–6']
            : [
                keyName(primary(a)),
                ...(a === 'dash' || a === 'guard' || a === 'pause'
                  ? DEFAULTS[a]
                      .slice(1)
                      .filter((c) => actionOf(c) === a)
                      .map(keyName)
                  : []),
              ],
          ACT[a],
        );
    }
    return [
      h('h2', '', {}, t('controls')),
      ...(touch() ? [h('p', '', {}, t('tipMoveT')), h('p', '', {}, t('tipZoomT'))] : []),
      dl,
      line(),
      h(
        'button',
        'btn',
        {
          type: 'button',
          onclick: () => {
            tab = 'control';
            settingsSheet(ret);
          },
        },
        icon('gear'),
        t('change'),
      ),
      back(),
    ];
  }, ret);
}
/** Arkadaş bağlantısı: telefonda paylaşım menüsü, masaüstünde pano. localhost başkasında açılmaz; sunucudan ağ adresleri alınır. */
export function inviteSheet(s: Session, ret: () => void) {
  let links: [Key | null, string][] = [[null, s.invite]];
  const share = touch() && 'share' in navigator;
  const build = () => [
    h('h2', '', {}, t('invite')),
    h('p', '', {}, t('inviteD')),
    ...links.map(([k, url]) => {
      const i = h('input', 'inp', {
          readonly: true,
          value: url,
          'aria-label': t(k ?? 'invite'),
          onfocus: () => i.select(),
        }),
        b = h(
          'button',
          'btn go',
          {
            type: 'button',
            onclick: async () => {
              if (share) {
                try {
                  await navigator.share({ title: 'COLONYTE', text: t('tagline'), url });
                } catch {
                  /* vazgeçti */
                }
                return;
              }
              text(b, (await copy(url)) ? t('copied') : url);
            },
          },
          share ? t('share') : t('copyL'),
        );
      const q = h('div', 'qr');
      q.innerHTML = qrSvg(url);
      return h('div', 'invite', {}, q, h('div', '', {}, k ? h('span', '', {}, t(k)) : null, i, b));
    }),
    back(),
  ];
  sheet(build, ret);
  const mine = cur;
  if (/^(localhost|127\.|\[?::1)/.test(location.hostname))
    void fetch('/api/addr')
      .then((r) => r.json())
      .then((l: { net: string; url: string }[]) => {
        if (!l.length || cur !== mine || !mine) return;
        links = l.map((a) => [a.net === 'tailscale' ? 'invTail' : 'invLan', `${a.url}/?with=${s.inv}`]);
        mine.el.firstElementChild!.replaceChildren(...build());
      })
      .catch(() => {});
}
export function codeSheet(s: Session, ret: () => void) {
  let code = '';
  const e = h('div', 'code', { 'aria-live': 'polite' }, '· · ·');
  s.onCode = (c) => {
    code = c;
    text(e, c);
  };
  s.code();
  sheet(
    () => {
      if (code) text(e, code);
      return [h('h2', '', {}, t('code')), h('p', '', {}, t('codeD')), e, back()];
    },
    () => {
      s.onCode = () => {};
      ret();
    },
  );
}
export function recoverSheet(s: Session) {
  const i = h('input', 'inp', {
      maxlength: 14,
      autocomplete: 'off',
      autocapitalize: 'characters',
      spellcheck: 'false',
      placeholder: t('recoverPh'),
      'aria-label': t('recoverPh'),
    }),
    note = h('p', 'm-note', { role: 'status' });
  s.onRecover = (ok) => {
    note.className = `m-note${ok ? '' : ' err'}`;
    text(note, t(ok ? 'recoverOk' : 'recoverBad'));
    if (ok) setTimeout(() => closeSheet(), 900);
  };
  sheet(
    () => [
      h('h2', '', {}, t('recoverT')),
      h(
        'form',
        'm-form',
        {
          onsubmit: (e: Event) => {
            e.preventDefault();
            if (i.value.trim()) s.recover(i.value);
          },
        },
        i,
        note,
        h('button', 'btn go', { type: 'submit' }, t('recoverGo')),
      ),
      back(),
    ],
    () => {
      s.onRecover = () => {};
    },
  );
  i.focus();
}
/** Mola: oyun sürer, arın yerinde bekler. */
export function pauseSheet(s: Session, resume: () => void, quit: () => void) {
  const again = () => pauseSheet(s, resume, quit);
  sheet(() => {
    const full =
      document.fullscreenEnabled && !document.fullscreenElement
        ? [
            item('exit', 'fuller', () => {
              void document.documentElement.requestFullscreen().catch(() => {});
              closeSheet();
            }),
          ]
        : [];
    return [
      h('h2', '', {}, t('paused')),
      h(
        'div',
        'list',
        {},
        item('play', 'cont', () => closeSheet(), 'btn go'),
        item('friend', 'invite', () => inviteSheet(s, again)),
        item('gear', 'settings', () => settingsSheet(again, true)),
        item('hex', 'controls', () => controlsSheet(again)),
        item('key', 'code', () => codeSheet(s, again)),
        h('a', 'btn', { href: PATHS[lang], target: '_blank', rel: 'noopener' }, icon('book'), t('guideAll')),
        ...full,
        item('home', 'quit', () => {
          closeSheet(true);
          quit();
        }),
      ),
      h('p', '', {}, t('quitD')),
    ];
  }, resume);
}

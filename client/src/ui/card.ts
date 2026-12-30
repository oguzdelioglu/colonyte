// Yaşam Kartı: ömrün özeti 1080×1350 görsel olur; paylaşılır, kaydedilir ve yeni ömre kalıtım seçilir.
import { TRAITS } from '../../../shared/constants.ts';
import { clamp } from '../engine/math.ts';
import type { Card, Session } from '../game/session.ts';
import type { Backdrop } from './backdrop.ts';
import { PERK } from './choice.ts';
import { drawLogo, h, icon, touch } from './dom.ts';
import { causeOfDeath, distance, jobName, language, amount, longDate, t, type MessageKey } from '../i18n/index.ts';

const W = 1080,
  H = 1350,
  INK = 'rgba(17,11,4,';
const hexPath = (x: CanvasRenderingContext2D, cx: number, cy: number, r: number) => {
  x.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    x[i ? 'lineTo' : 'moveTo'](cx + Math.cos(a) * r, cy + Math.sin(a) * r);
  }
  x.closePath();
};
/** Kartta gösterilecek en anlamlı beş iz. */
function facts(c: Card): [string, string, number][] {
  const all: [MessageKey, number][] =
    c.kind === 1
      ? [
          ['lifeCard.prey', c.prey],
          ['lifeCard.huntersBeaten', c.hunts ?? 0],
          ['lifeCard.larvaeFed', c.fed],
        ]
      : [
          ['lifeCard.rescues', c.rescues],
          ['lifeCard.heatBalls', c.balls],
          ['lifeCard.huntersBeaten', c.hunts ?? 0],
          ['lifeCard.flowers', c.flowers],
          ['lifeCard.larvaeFed', c.fed],
          ['lifeCard.cellsBuilt', c.built],
          ['lifeCard.dances', c.dances],
          ['lifeCard.honeyRipened', c.honey],
          ['lifeCard.cellsCleaned', c.clean],
          ['lifeCard.pollen', c.pollen],
          ['lifeCard.nectar', c.nectar],
          ['lifeCard.prey', c.prey],
        ];
  const l = all
    .filter(([, v]) => v >= 0.5)
    .slice(0, 4)
    .map(([k, v]): [string, string, number] => [
      amount(Math.round(v)),
      t(k),
      clamp(Math.log10(v + 1) / 2.8, 0.12, 0.92),
    ]);
  const cm = c.km * 100000;
  l.push([
    cm < 95000 ? distance(Math.max(cm, 5)) : `${amount(c.km, 1)} km`,
    t('lifeCard.flown'),
    clamp(Math.log10(c.km * 1000 + 1) / 4.2, 0.12, 0.92),
  ]);
  return l;
}
const fit = (x: CanvasRenderingContext2D, s: string, max: number, size: number, weight: number, min = 24) => {
  for (; ; size -= size > 30 ? 3 : 1) {
    x.font = `${weight} ${size}px Rubik,sans-serif`;
    if (size <= min || x.measureText(s).width <= max) return size;
  }
};
export function drawCard(photo: HTMLCanvasElement, c: Card): HTMLCanvasElement {
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const x = cv.getContext('2d')!;
  x.drawImage(photo, 0, 0, W, H);
  const g = x.createLinearGradient(0, H * 0.4, 0, H);
  g.addColorStop(0, `${INK}0)`);
  g.addColorStop(0.36, `${INK}.74)`);
  g.addColorStop(0.7, `${INK}.95)`);
  g.addColorStop(1, `${INK}1)`);
  x.fillStyle = g;
  x.fillRect(0, 0, W, H);
  const L = 68,
    R = W - 68;
  x.textBaseline = 'alphabetic';
  x.fillStyle = '#fff4d9';
  fit(x, c.name, R - L, 118, 800);
  x.fillText(c.name, L - 4, 862);
  const days = c.age < 1 ? 1 : Math.floor(c.age),
    top =
      c.lv.length && c.kind !== 1 ? `${jobName(c.job)} · ${t('lifeCard.generation', { n: c.gen })}` : t('menu.hornet');
  x.fillStyle = '#ffd76a';
  x.font = '600 46px Rubik,sans-serif';
  x.fillText(c.full ? t('lifeCard.fullLife') : t('lifeCard.livedDays', { n: days }), L, 930);
  x.fillStyle = 'rgba(255,244,217,.86)';
  x.font = '400 32px Rubik,sans-serif';
  const why = c.full && c.cause === 'age' ? top : `${causeOfDeath(c.cause)}${c.by ? ` (${c.by})` : ''} · ${top}`;
  fit(x, why, R - L, 32, 400);
  x.fillText(why, L, 980);
  const F = facts(c),
    r = 100,
    gap = 12,
    w = r * Math.sqrt(3),
    y0 = 1112;
  F.forEach(([v, label, lv], i) => {
    const cx = L + w / 2 + i * (w + gap);
    x.save();
    hexPath(x, cx, y0, r);
    x.fillStyle = 'rgba(245,179,53,.1)';
    x.fill();
    x.clip();
    const yy = y0 + r - lv * 2 * r;
    const q = x.createLinearGradient(0, yy, 0, y0 + r);
    q.addColorStop(0, 'rgba(245,179,53,.78)');
    q.addColorStop(1, 'rgba(201,122,18,.86)');
    x.fillStyle = q;
    x.beginPath();
    x.moveTo(cx - w, y0 + r);
    x.lineTo(cx - w, yy);
    for (let k = 0; k <= 20; k++) x.lineTo(cx - w / 2 + (k / 20) * w, yy + Math.sin(k * 0.62 + i * 1.7) * 4);
    x.lineTo(cx + w, y0 + r);
    x.fill();
    x.restore();
    hexPath(x, cx, y0, r);
    x.lineWidth = 5;
    x.lineJoin = 'round';
    x.strokeStyle = '#f5b335';
    x.stroke();
    x.textAlign = 'center';
    x.shadowColor = 'rgba(17,11,4,.8)';
    x.shadowBlur = 10;
    x.fillStyle = '#fff4d9';
    fit(x, v, w - 34, 50, 750);
    x.fillText(v, cx, y0 + 10);
    fit(x, label, w - 26, 24, 500, 18);
    x.fillText(label, cx, y0 + 44);
    x.shadowBlur = 0;
    x.textAlign = 'left';
  });
  drawLogo(x, L + 3, 1262, 0.98);
  x.textAlign = 'right';
  x.fillStyle = 'rgba(255,244,217,.8)';
  x.font = '400 28px Rubik,sans-serif';
  x.fillText(`${t('lifeCard.life', { n: c.life })} · ${longDate(new Date(c.date * 1000))}`, R, 1293);
  return cv;
}
export class EndScreen {
  private root: HTMLElement | null = null;
  private back: Backdrop;
  private s: Session;
  onUi: () => void = () => {};
  constructor(back: Backdrop, s: Session) {
    this.back = back;
    this.s = s;
  }
  get open() {
    return this.root !== null;
  }
  /** missed: arı sen yokken öldü; yeni ömür zaten başladı, yalnız kart gösterilir. */
  async show(c: Card, missed = false, done: () => void = () => {}) {
    await document.fonts.load('700 40px Rubik').catch(() => {});
    this.hide();
    const card = drawCard(this.back.photo(c.kind, W, H), c);
    card.className = 'photo';
    card.setAttribute('role', 'img');
    card.setAttribute('aria-label', `${c.name}: ${causeOfDeath(c.cause)}`);
    const own = [...new Set(c.perks ?? [])].filter((k) => PERK[k]),
      list = [...own, ...TRAITS.filter((k) => !own.includes(k))]; /* kazanılan yetenekler önce gelir */
    let trait: string = list[0]!;
    const file = `colonyte-${c.name.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '-')}.png`,
      blob = () => new Promise<Blob>((ok) => card.toBlob((b) => ok(b!), 'image/png'));
    const save = async () => {
        this.onUi();
        const u = URL.createObjectURL(await blob()),
          a = h('a', '', { href: u, download: file });
        a.click();
        setTimeout(() => URL.revokeObjectURL(u), 4000);
      },
      share = async () => {
        this.onUi();
        const f = new File([await blob()], file, { type: 'image/png' }),
          d = {
            files: [f],
            text: `${t('lifeCard.shareText', { name: c.name, n: Math.max(1, Math.floor(c.age)) })} ${this.s.invite}`,
          };
        if (navigator.canShare?.(d)) {
          try {
            await navigator.share(d);
          } catch {
            /* vazgeçti */
          }
        } else void save();
      };
    const bs = list.map((k, i) => {
      const b = h(
        'button',
        `trait${own.includes(k) ? ' own' : ''}`,
        {
          type: 'button',
          role: 'radio',
          'aria-checked': String(i === 0),
          onclick: () => {
            this.onUi();
            trait = k;
            bs.forEach((x) => x.setAttribute('aria-checked', String(x === b)));
          },
        },
        icon(PERK[k]![2]),
        h('b', '', {}, t(PERK[k]![0])),
        h('span', '', {}, t(PERK[k]![1])),
      );
      return b;
    });
    const sh = h(
        'div',
        'row',
        {},
        ...(touch() && typeof navigator.share === 'function'
          ? [h('button', 'btn', { type: 'button', onclick: share }, icon('share'), t('pause.share'))]
          : []),
        h('button', 'btn', { type: 'button', onclick: save }, icon('save'), t('lifeCard.saveImage')),
      ),
      again = (k: number) => {
        this.onUi();
        this.s.reborn(trait, k);
      };
    const side = missed
      ? [
          h('h2', '', {}, t('notices.diedAway')),
          h('p', '', {}, causeOfDeath(c.cause)),
          sh,
          h(
            'button',
            'btn go',
            {
              type: 'button',
              onclick: () => {
                this.onUi();
                this.hide();
                done();
              },
            },
            t('lifeCard.continue'),
          ),
        ]
      : [
          h('h2', '', {}, t('lifeCard.inherit')),
          h('p', '', {}, t(own.length ? 'lifeCard.inheritAbility' : 'lifeCard.inheritTrait')),
          h(
            'div',
            `traits${list.length > 5 ? ' many' : ''}`,
            { role: 'radiogroup', 'aria-label': t('lifeCard.inherit') },
            ...bs,
          ),
          h(
            'button',
            'btn go',
            { type: 'button', onclick: () => again(c.kind) },
            t(c.kind === 1 ? 'menu.playHornet' : 'lifeCard.bornAgain'),
          ),
          sh,
          h(
            'button',
            'link',
            { type: 'button', onclick: () => again(c.kind === 1 ? 0 : 1) },
            c.kind === 1 ? t('menu.bee') : t('lifeCard.asHornet'),
          ),
        ];
    this.root = h(
      'div',
      'finale',
      { role: 'dialog', 'aria-label': t('lifeCard.title') },
      card,
      h('div', 'side2', {}, ...side),
    );
    document.body.append(this.root);
  }
  hide() {
    this.root?.remove();
    this.root = null;
  }
}

// The antennae above the bee, in tasks in which only the smell leads to the goal: on the side from which it comes more of
// the links light up, and more on both sides the nearer it is.
import { clamp } from '../../engine/math.ts';
import { createElement, setVisible } from '../dom.ts';
import type { HudContext } from './context.ts';

const LINKS = 9;
/** The right antenna, from the head outwards: the stalk, then the links on a bow. The head is at 0, 0. */
const STALK = 'M7 0 L23 -33';
const BOW = [
  [25, -40],
  [46, -82],
  [112, -80],
] as const;
/** Radius of the first and of the last link. */
const SIZES = [4.5, 8.5] as const;

const mix = (from: number, to: number, share: number) => from + (to - from) * share;
/** A point on the bow, 0..1. */
function onBow(share: number, axis: 0 | 1): number {
  const [from, top, to] = BOW;
  return mix(mix(from[axis], top[axis], share), mix(top[axis], to[axis], share), share);
}

function drawAntenna(side: 'l' | 'r'): string {
  const links = Array.from({ length: LINKS }, (_, index) => {
    const share = index / (LINKS - 1);
    const center = `cx="${onBow(share, 0).toFixed(1)}" cy="${onBow(share, 1).toFixed(1)}"`;
    return `<circle ${center} r="${mix(...SIZES, share).toFixed(1)}"/>`;
  });
  const mirror = side === 'l' ? ' transform="scale(-1 1)"' : '';
  return `<g class="sm-${side}"${mirror}><path d="${STALK}"/>${links.join('')}</g>`;
}

export class SmellMeter {
  readonly root = createElement('div', 'smell', { 'aria-hidden': 'true' });
  private readonly context: HudContext;
  private readonly left: SVGElement[];
  private readonly right: SVGElement[];

  constructor(context: HudContext) {
    this.context = context;
    this.root.innerHTML = `<svg viewBox="-122 -92 244 98">${drawAntenna('l')}${drawAntenna('r')}</svg>`;
    const linksOf = (side: string) => [...this.root.querySelectorAll<SVGElement>(`.sm-${side} circle`)];
    this.left = linksOf('l');
    this.right = linksOf('r');
    setVisible(this.root, false);
    context.game.smell.onNearer = (level) => context.cue('scent', level);
  }

  /** Runs in every frame. */
  update() {
    const { smell } = this.context.game;
    setVisible(this.root, smell.isOn);
    if (!smell.isOn) return;
    light(this.left, smell.left);
    light(this.right, smell.right);
  }
}

/** From the head outwards. The last one glows as far as it is reached. */
function light(links: readonly SVGElement[], value: number) {
  for (const [index, link] of links.entries())
    link.style.setProperty('--on', clamp(value * links.length - index).toFixed(2));
}

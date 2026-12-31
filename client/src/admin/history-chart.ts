// The number of players in the last 24 hours: a line, a value under the pointer, and the same as a table by the hour.
import type { HistorySample } from '../../../shared/admin.ts';
import { createElement, setVisible } from '../ui/dom.ts';
import { createCard } from './card.ts';
import { clock, text } from './texts.ts';

const SVG = 'http://www.w3.org/2000/svg';
const HEIGHT = 170;
const LEFT = 28;
const RIGHT = 10;
const TOP = 10;
const BOTTOM = 22;
const DAY_MS = 24 * 3600_000;
const HOUR_MS = 3600_000;
/** Without a value for this long the server was off: the line has a gap. */
const GAP_MS = 4 * 60_000;
const TICK_HOURS = 6;
const MIN_TOP = 4;

function draw<K extends keyof SVGElementTagNameMap>(name: K, attributes: Record<string, string | number>, label = '') {
  const element = document.createElementNS(SVG, name);
  for (const key in attributes) element.setAttribute(key, String(attributes[key]));
  if (label) element.textContent = label;
  return element;
}

export class HistoryChart {
  readonly root: HTMLElement;
  private readonly plot = createElement('div', 'plot');
  private readonly tooltip = createElement('div', 'tooltip', { hidden: true });
  private readonly empty = createElement('p', 'empty', {}, text('history.empty'));
  private readonly table = createElement('tbody');
  private readonly details: HTMLElement;
  private samples: HistorySample[] = [];
  private cursor: SVGElement | null = null;
  private end = Date.now();
  private width = 0;
  private top = MIN_TOP;

  constructor() {
    const head = createElement(
      'tr',
      '',
      {},
      createElement('th', '', {}, text('history.hour')),
      createElement('th', '', {}, text('history.most')),
    );
    this.details = createElement(
      'details',
      '',
      {},
      createElement('summary', '', {}, text('history.table')),
      createElement('table', '', {}, createElement('thead', '', {}, head), this.table),
    );
    const frame = createElement('div', 'chart', {}, this.plot, this.tooltip);
    this.root = createCard('c-history', text('history.title'), frame, this.empty, this.details);
    this.plot.addEventListener('pointermove', (event) => this.point(event));
    this.plot.addEventListener('pointerleave', () => this.hideCursor());
    new ResizeObserver(() => {
      if (this.plot.clientWidth !== this.width) this.render();
    }).observe(this.plot);
  }

  update(samples: HistorySample[]) {
    this.samples = samples;
    this.end = Date.now();
    this.render();
    this.fillTable();
  }

  private x = (at: number) => LEFT + (1 - (this.end - at) / DAY_MS) * (this.width - LEFT - RIGHT);
  private y = (value: number) => TOP + (1 - value / this.top) * (HEIGHT - TOP - BOTTOM);

  private render() {
    this.width = this.plot.clientWidth;
    const hasLine = this.samples.length > 1;
    setVisible(this.empty, !hasLine);
    setVisible(this.plot, hasLine);
    setVisible(this.details, hasLine);
    if (!hasLine || !this.width) return;
    const most = Math.max(...this.samples.map(([, players]) => players));
    // an even number, so that the middle line is a whole number too
    this.top = Math.max(MIN_TOP, Math.ceil((most * 1.1) / 2) * 2);
    const svg = draw('svg', { viewBox: `0 0 ${this.width} ${HEIGHT}`, width: this.width, height: HEIGHT, role: 'img' });
    svg.setAttribute('aria-label', `${text('history.title')}: ${text('top.peak')} ${most}`);
    for (const value of [0, this.top / 2, this.top]) {
      const y = this.y(value);
      svg.append(draw('line', { x1: LEFT, x2: this.width - RIGHT, y1: y, y2: y, class: 'grid' }));
      svg.append(draw('text', { x: LEFT - 8, y: y + 4, 'text-anchor': 'end' }, String(value)));
    }
    const firstTick = Math.ceil((this.end - DAY_MS) / (TICK_HOURS * HOUR_MS)) * TICK_HOURS * HOUR_MS;
    for (let at = firstTick; at < this.end; at += TICK_HOURS * HOUR_MS) {
      const x = Math.max(LEFT + 14, Math.min(this.width - RIGHT - 14, this.x(at)));
      svg.append(draw('text', { x, y: HEIGHT - 5, 'text-anchor': 'middle' }, clock(at)));
    }
    svg.append(draw('path', { d: this.linePath(), class: 'line' }));
    this.cursor = draw('g', { class: 'cursor', visibility: 'hidden' });
    this.cursor.append(draw('line', { y1: TOP, y2: HEIGHT - BOTTOM }), draw('circle', { r: 4.5 }));
    svg.append(this.cursor);
    this.plot.replaceChildren(svg);
  }

  private linePath(): string {
    let path = '';
    let before = 0;
    for (const [at, players] of this.samples) {
      const isGap = at - before > GAP_MS;
      path += `${isGap ? 'M' : 'L'}${this.x(at).toFixed(1)} ${this.y(players).toFixed(1)}`;
      before = at;
    }
    return path;
  }

  private point(event: PointerEvent) {
    if (!this.cursor) return;
    const pointerX = event.clientX - this.plot.getBoundingClientRect().left;
    const nearest = this.samples.reduce((best, sample) =>
      Math.abs(this.x(sample[0]) - pointerX) < Math.abs(this.x(best[0]) - pointerX) ? sample : best,
    );
    const [at, players, visitors] = nearest;
    const x = this.x(at);
    this.cursor.setAttribute('visibility', 'visible');
    this.cursor.setAttribute('transform', `translate(${x} 0)`);
    this.cursor.lastElementChild!.setAttribute('cy', String(this.y(players)));
    this.tooltip.replaceChildren(
      createElement('b', '', {}, text('history.at', { n: players })),
      createElement('small', '', {}, `${clock(at)} · ${text('history.visitors', { n: visitors })}`),
    );
    setVisible(this.tooltip, true);
    this.tooltip.style.left = `${Math.max(70, Math.min(this.width - 70, x))}px`;
  }

  private hideCursor() {
    this.cursor?.setAttribute('visibility', 'hidden');
    setVisible(this.tooltip, false);
  }

  private fillTable() {
    const hours = new Map<number, number>();
    for (const [at, players] of this.samples) {
      const hour = Math.floor(at / HOUR_MS) * HOUR_MS;
      hours.set(hour, Math.max(hours.get(hour) ?? 0, players));
    }
    const rows = [...hours]
      .reverse()
      .map(([hour, players]) =>
        createElement(
          'tr',
          '',
          {},
          createElement('td', '', {}, clock(hour)),
          createElement('td', '', {}, String(players)),
        ),
      );
    this.table.replaceChildren(...rows);
  }
}

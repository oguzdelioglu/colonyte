// Small building blocks of the guide page. They only join strings; texts arrive ready to show.
import { type IconName, svg } from '../../ui/dom.ts';

/** Pictures live next to the guide's code. The build adds a hash to their names. */
export const IMAGES = '../src/guide/img/';

/** A heading cell followed by the rest of the row. */
export type Row = readonly string[];
/** A term and its value. */
export type Fact = readonly [term: string, value: string];

export const icon = (name: IconName) => svg(name);
export const paragraphs = (...texts: string[]) => texts.map((text) => `<p>${text}</p>`).join('');
export const list = (...items: string[]) => `<ul>${items.map((item) => `<li>${item}</li>`).join('')}</ul>`;
export const heading = (id: string, text: string) => `<h3 id="${id}">${text}</h3>`;
export const note = (text: string) => `<p class="note">${text}</p>`;

export const steps = (items: readonly { title: string; text: string }[]) =>
  `<ol class="steps">${items.map(({ title, text }) => `<li><b>${title}</b><span>${text}</span></li>`).join('')}</ol>`;

export function table(columns: Row, rows: readonly Row[], className = ''): string {
  const head = columns.map((column) => `<th scope="col">${column}</th>`).join('');
  const body = rows
    .map(([first, ...rest]) => {
      const cells = rest.map((cell) => `<td>${cell}</td>`).join('');
      return `<tr><th scope="row">${first}</th>${cells}</tr>`;
    })
    .join('');
  return `<div class="scroll"><table class="${className}"><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

export const terms = (facts: readonly Fact[]) =>
  facts.map(([term, value]) => `<div><dt>${term}</dt><dd>${value}</dd></div>`).join('');

/** Each term with its explanation below it. */
export const definitions = (facts: readonly Fact[]) => `<dl class="terms">${terms(facts)}</dl>`;

export const image = (name: string, alt: string, width: number, height: number) =>
  `<img class="" src="${IMAGES}${name}.webp" alt="${alt}" width="${width}" height="${height}" loading="lazy" decoding="async">`;

export const figure = (picture: string, caption: string) =>
  `<figure class="wide">${picture}<figcaption>${caption}</figcaption></figure>`;

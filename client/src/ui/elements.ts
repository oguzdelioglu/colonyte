// Small helpers for creating and updating elements. The setters write only on a change, so they can run every frame.

/** Nobody can read smaller letters from the sofa (px). */
const LEAST_ON_TV = 13;

/** Attributes of a new element. A function is a listener, for example `onclick`. */
export type Attributes = Record<string, string | number | boolean | ((event: Event) => void) | undefined>;

/** Creates an element: h('p', 'note', { id: 'x' }, 'text', child). */
export function createElement<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = '',
  attributes: Attributes = {},
  ...children: (Node | string | null)[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  if (className) element.className = className;
  for (const name in attributes) {
    const value = attributes[name];
    if (typeof value === 'function') element.addEventListener(name.slice('on'.length), value);
    else if (value === true) element.setAttribute(name, '');
    else if (value !== false && value !== undefined) element.setAttribute(name, String(value));
  }
  for (const child of children) if (child !== null) element.append(child);
  return element;
}

/** The markup that each element shows, to leave it alone while nothing changes. */
const lastMarkup = new WeakMap<HTMLElement, string>();

/** Sets the text of an element. */
export const setText = (element: HTMLElement, value: string) => {
  if (element.textContent === value) return;
  element.textContent = value;
  lastMarkup.delete(element);
};

/** Shows or hides an element. */
export const setVisible = (element: HTMLElement, visible: boolean) => {
  if (element.hidden === visible) element.hidden = !visible;
};

/** Sets the markup of an element. Only for trusted markup: texts go through `rich` first. */
export function setMarkup(element: HTMLElement, markup: string) {
  if (lastMarkup.get(element) === markup) return;
  lastMarkup.set(element, markup);
  element.innerHTML = markup;
}

/** Restarts the animation that the class `on` starts. */
export function flash(element: HTMLElement) {
  element.classList.remove('on');
  // Reading the layout makes the browser notice that the class was gone.
  void element.offsetWidth;
  element.classList.add('on');
}

/** The classes of the page tell the device in use and the layout, see main/page.ts. */
const pageHas = (name: string) => document.documentElement.classList.contains(name);

/** Whether the player uses touch controls. */
export const usesTouch = () => pageHas('touch');

/** Whether the player uses a gamepad. */
export const usesPad = () => pageHas('pad');

/** Whether keyboard and mouse are in use. */
export const usesKeys = () => !usesTouch() && !usesPad();

/** Whether the display is laid out in groups, as on touch screens, so that it needs less room. */
export const usesCompact = () => pageHas('compact');

/** Whether the screen is as small as that of a phone, so that the display has to be brief. */
export const usesPhone = () => pageHas('phone');

/** The size of letters in a drawing, which are larger on a television. For all others see --least in the styles. */
export const letterSize = (pixels: number) => (pageHas('tv') ? Math.max(pixels, LEAST_ON_TV) : pixels);

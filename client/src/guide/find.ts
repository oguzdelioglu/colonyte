/** Finds an element that every page of the guide has. */
export const find = <Found extends Element>(selector: string) => document.querySelector<Found>(selector)!;

/** The chapters of the page. */
export const findChapters = () => [...document.querySelectorAll<HTMLElement>('main>section')];

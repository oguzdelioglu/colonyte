// Conditions that are looked at inside the page, as expressions for `waitUntil` and `evaluate`.

export const inMode = (mode: number) => `game.self.mode===${mode}`;
export const hasTask = (task: string) => `game.guide.duty.k===${JSON.stringify(task)}`;
/** The task is running and has a place to go to. */
export const hasTaskWithPlace = (task: string) => `${hasTask(task)}&&game.guide.step&&game.guide.step.target`;

const matches = (textContent: string, text: string | RegExp) =>
  typeof text === 'string' ? `${textContent}?.includes(${JSON.stringify(text)})` : `${text}.test(${textContent})`;

/** The first element for a selector is there and shows a text. */
export const shows = (selector: string, text: string | RegExp) =>
  matches(`document.querySelector(${JSON.stringify(selector)})?.textContent`, text);
/** One of the messages at the side of the screen shows a text. */
export const showsToast = (text: string | RegExp) =>
  `[...document.querySelectorAll('.toast')].some(toast=>${matches('toast.textContent', text)})`;
/** One of the large announcements shows a text. */
export const announces = (text: string | RegExp) =>
  `[...document.querySelectorAll('.fest')].some(fest=>${matches('fest.textContent', text)})`;

export const PAGE_IS_READY = 'window.ready===true';
export const HAS_JOINED = 'window.game&&game.joined&&game.self';
/** The dark cover between menu and game is gone. */
export const VEIL_IS_GONE = `!document.getElementById('veil').classList.contains('on')`;

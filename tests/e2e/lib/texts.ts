// The texts a test expects on the screen come from the locales, so that a new wording does not break a test.
import { en } from '../../../client/src/i18n/locales/en/index.ts';
import { tr } from '../../../client/src/i18n/locales/tr/index.ts';

export { en, tr };

/** BCP 47 tags for the browser. */
export const ENGLISH = 'en-GB';
export const TURKISH = 'tr-TR';

export const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function messageSource(message: string, values: Record<string, string | number>) {
  return message
    .split(/(\{\w+\})/)
    .map((part) => {
      const placeholder = /^\{(\w+)\}$/.exec(part)?.[1];
      if (!placeholder) return escapeRegExp(part);
      return placeholder in values ? escapeRegExp(String(values[placeholder])) : '.+';
    })
    .join('');
}

/** Finds a message on the screen. Placeholders without a value match any text. */
export const messagePattern = (message: string, values: Record<string, string | number> = {}) =>
  new RegExp(messageSource(message, values), 's');

/** Finds several messages in this order, with anything in between. */
export const messagesInOrder = (...messages: string[]) =>
  new RegExp(messages.map((message) => messageSource(message, {})).join('.*'), 's');

/** The whole text of an element, for example to tell 'Back' from 'Back to the game'. */
export const exactly = (text: string) => new RegExp(`^${escapeRegExp(text)}$`);

// Cleans player names: removes invisible characters, limits the length and replaces a name that contains a swear word.
import { isBadName, lettersOf } from './bad-words.ts';

const MAX_NAME_LENGTH = 16;

/** What different spellings of a name have in common: 'B4D', 'Bád' and 'b a a d' are the same one. */
export const nameKey = (name: string) =>
  lettersOf(name, 'en')
    .replaceAll('ı', 'i')
    .replace(/(.)\1+/gu, '$1') || name.toLocaleLowerCase('en');

/** The name as others may see it, or the fallback when nothing usable is left. */
export function cleanName(raw: string, fallback: string, length = MAX_NAME_LENGTH): string {
  const visible = raw
    .normalize('NFC')
    .replace(/[\p{C}\p{Zl}\p{Zp}<>]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  // the spread counts whole characters, so that an emoji is never cut in half
  const name = [...visible].slice(0, length).join('').trim();
  return !name || isBadName(name) ? fallback : name;
}

// Cleans what players write to each other: no control characters, no phone numbers, and stars in place of swear words.
import { isBadWord } from './bad-words.ts';

/** Single letters in a row are read as one word: "f u c k". */
const SPACED_OUT = /(?<![\p{L}\p{N}])[\p{L}\p{N}](?:[\s.*_-]+[\p{L}\p{N}](?![\p{L}\p{N}])){2,}/gu;
const LONG_NUMBER = /\+?\d(?:[\s().-]?\d){9,}/g;
const LINK =
  /https?:|www\.|\b[\p{L}\p{N}-]+\.(?:com|net|org|io|gg|me|tv|xyz|ru|co|app|link|shop|site|online|info|biz|tr|de|ly|cc)\b/iu;

export const hasLink = (text: string) => LINK.test(text);

/** The text as others may read it, at most `length` characters long; '' when nothing is left. */
export function cleanMessage(raw: string, length: number): string {
  const visible = raw
    .normalize('NFC')
    // joiners stay: many emojis need them
    .replace(/[^\P{C}\u200d]|[\p{Zl}\p{Zp}]/gu, ' ')
    // letters under piles of accents
    .replace(/(\p{M}{2})\p{M}+/gu, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  const short = [...visible].slice(0, length).join('').trim();
  const stars = (found: string) => '*'.repeat(Math.min(6, [...found].length));
  return short
    .replace(LONG_NUMBER, '***')
    .replace(SPACED_OUT, (found) => (isBadWord(found) ? '***' : found))
    .replace(/[^\s]+/gu, (word) => (isBadWord(word) ? stars(word) : word));
}

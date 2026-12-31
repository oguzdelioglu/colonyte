// Cleans what players write to each other: no control characters, no phone numbers, and stars in place of swear words.
// Unlike names, sentences are checked word by word: a harmless word may contain a bad one, as in "nazik".
import { flatten } from './names.ts';

// Three lists are compared with the flattened word, in which "ş" is "s" and "0" is "o". The last two need the letters as
// they were written: "sık" (often) and "got" are harmless.

/** Bad wherever they stand in a word. */
const ANYWHERE = 'orospu pezevenk yarrak siktir sikeyim sikerim götveren fuck nigger nigga faggot'.split(' ');
/** Bad at the beginning of a word, whatever the ending is. */
const AT_START =
  'amcık amınak gavat kahpe ibne yavşak shit bitch cunt whore slut pussy porn rapist hitler asshole'.split(' ');
/** Bad only as they stand. */
const WHOLE = 'amk aq amq rape raped nazi nazis dick dicks fag fags kys'.split(' ');
const WRITTEN_AT_START = 'sikim sikik sikiş'.split(' ');
const WRITTEN_WHOLE = new Set('sik sikis göt götü piç oç amına'.split(' '));

const flat = (words: readonly string[]) => words.map(flatten);
const [anywhere, atStart] = [flat(ANYWHERE), flat(AT_START)];
const whole = new Set(flat(WHOLE));

function isBad(written: string): boolean {
  const word = flatten(written);
  if (whole.has(word) || atStart.some((bad) => word.startsWith(bad)) || anywhere.some((bad) => word.includes(bad)))
    return true;
  const small = written.toLocaleLowerCase('tr').replace(/[^\p{L}]/gu, '');
  return WRITTEN_WHOLE.has(small) || WRITTEN_AT_START.some((bad) => small.startsWith(bad));
}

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
    .replace(SPACED_OUT, (found) => (isBad(found) ? '***' : found))
    .replace(/[^\s]+/gu, (word) => (isBad(word) ? stars(word) : word));
}

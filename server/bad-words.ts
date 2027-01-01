// Swear words in Turkish and English, and how they are recognised in disguise. They are looked for word by word, because a
// harmless word may contain a bad one: "nazik", "Yamashita".

/** Characters that are used in place of a letter. */
const LOOKALIKES: Readonly<Record<string, string>> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
};

/** The small letter of "I" is "ı" in a Turkish word and "i" in an English one, so every word is read in both ways. */
type Reading = 'tr' | 'en';
const READINGS: readonly Reading[] = ['tr', 'en'];

const NOT_LETTERS = /[^\p{L}]/gu;
/** An exclamation mark at the end is no letter. */
const EXCLAMATIONS = /^!+|!+$/g;

/** Only the letters of a text, with their look-alikes and without accents: "Sh!t" and "shít" are both "shit". */
export const lettersOf = (text: string, reading: Reading) =>
  [...text.trim().replace(EXCLAMATIONS, '').toLocaleLowerCase(reading).normalize('NFD')]
    .map((character) => LOOKALIKES[character] ?? character)
    .join('')
    .replace(NOT_LETTERS, '');
/** The same as they were written. */
const writtenLettersOf = (text: string, reading: Reading) =>
  text.toLocaleLowerCase(reading).normalize('NFC').replace(NOT_LETTERS, '');

/** A letter can be repeated ("fuuuck"), but what is double in the word has to be double: "oynayarak" is harmless. */
const patternOf = (word: string) =>
  [...word.matchAll(/(.)\1*/gu)].map(([run, letter]) => `${letter}{${[...run].length},}`).join('');
const anyOf = (words: string) => `(?:${words.split(' ').map(patternOf).join('|')})`;

/** Bad wherever they stand in a word. */
const ANYWHERE = new RegExp(
  anyOf('orospu pezevenk yarrak yarrag siktir sikeyim sikerim gotveren fuck nigger nigga faggot'),
  'u',
);
/** Bad at the beginning of a word, whatever its ending is. */
const AT_START = new RegExp(
  `^${anyOf('amcık amcik amınak aminak gavat kahpe ibne yavsak shit bullshit bitch whore pussy porno pornhub pornstar rapist hitler asshole')}`,
  'u',
);
/** Bad only as they stand. */
const WHOLE = new RegExp(
  `^${anyOf('yarak amk aq amq cunt cunts slut sluts slutty porn rape raped nazi nazis dick dicks fag fags kys')}$`,
  'u',
);
const HARMLESS = /^shi+take/;

// These two need the letters as they were written: "sık" (often) and "got" are harmless.
const WRITTEN_AT_START = /^(?:sikim|sikik|sikiş)/u;
const WRITTEN_WHOLE = new Set('sik sikis göt götü piç oç amına'.split(' '));

const isBadAsMeant = (letters: string) => ANYWHERE.test(letters) || AT_START.test(letters) || WHOLE.test(letters);
const isBadAsWritten = (letters: string) => WRITTEN_WHOLE.has(letters) || WRITTEN_AT_START.test(letters);

export function isBadWord(word: string): boolean {
  if (HARMLESS.test(lettersOf(word, 'en'))) return false;
  // "SIK" and "AMINA" have a harmless reading, and that one counts
  return (
    READINGS.some((reading) => isBadAsMeant(lettersOf(word, reading))) ||
    READINGS.every((reading) => isBadAsWritten(writtenLettersOf(word, reading)))
  );
}

/** A name can have a bad word as one of its parts, or spell it with something between the letters. */
export const isBadName = (name: string) => [name, ...name.split(/[^\p{L}\p{N}@$!]+/u)].some(isBadWord);

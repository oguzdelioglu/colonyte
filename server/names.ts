// Cleans player names: removes invisible characters, limits the length and replaces a name that contains a swear word.

const MAX_NAME_LENGTH = 16;

/** Swear words that a name must not contain, in Turkish and English. */
const BLOCKED_WORDS = [
  'orospu',
  'pezevenk',
  'yarrak',
  'amcik',
  'amcık',
  'sikis',
  'sikiş',
  'siktir',
  'sikeyim',
  'sikerim',
  'gavat',
  'kahpe',
  'ibne',
  'gotveren',
  'götveren',
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'nigger',
  'nigga',
  'faggot',
  'whore',
  'slut',
  'rape',
  'hitler',
  'nazi',
  'dick',
  'pussy',
  'porn',
];

/** Characters that are used in place of a letter to get around the filter. */
const LOOKALIKES: Record<string, string> = {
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

const collapseRepeats = (text: string) => text.replace(/(.)\1+/gu, '$1');

/** Only the letters, with their look-alikes and without repetitions: what a swear word is compared with. */
export function flatten(text: string): string {
  const letters = [...text.toLocaleLowerCase('tr')]
    .map((character) => LOOKALIKES[character] ?? character)
    .join('')
    .replace(/[^\p{L}]/gu, '');
  return collapseRepeats(letters);
}

function isOffensive(name: string): boolean {
  const flattened = flatten(name);
  return BLOCKED_WORDS.some((word) => flattened.includes(collapseRepeats(word)));
}

/** The name as others may see it, or the fallback when nothing usable is left. */
export function cleanName(raw: string, fallback: string, length = MAX_NAME_LENGTH): string {
  const visible = raw
    .normalize('NFC')
    .replace(/[\p{C}\p{Zl}\p{Zp}<>]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
  // the spread counts whole characters, so that an emoji is never cut in half
  const name = [...visible].slice(0, length).join('').trim();
  if (!name || isOffensive(name)) return fallback;
  return name;
}

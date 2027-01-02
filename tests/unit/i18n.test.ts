// The languages of the game: complete, consistent and free of text outside the locales.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { GUIDE_LANGUAGES } from '../../client/src/guide/languages.ts';
import { formatMessage, formatPercent } from '../../client/src/i18n/format.ts';
import { DEFAULT_LANGUAGE, LANGUAGE_CODES, LANGUAGES, matchLanguage } from '../../client/src/i18n/languages.ts';
import type { Message, PluralForms } from '../../client/src/i18n/types.ts';
import { LEGAL_LANGUAGES } from '../../client/src/legal/languages.ts';
import { keycap } from '../../client/src/ui/key-caps.ts';
import { JOBS, TRAITS } from '../../shared/constants.ts';
import { DEEDS, TITLE_POINTS } from '../../shared/ranking.ts';
import { FLOWERS, ZONE_KEYS } from '../../shared/world.ts';

const SOURCE_FOLDER = resolve(import.meta.dirname, '../../client/src');
const PLURAL_FORMS = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);

const isPlural = (value: object): value is PluralForms =>
  'other' in value && Object.keys(value).every((form) => PLURAL_FORMS.has(form));

/** Every message of a set of texts by its path. */
function flatten(texts: object, path = '', found = new Map<string, Message>()): Map<string, Message> {
  for (const [name, value] of Object.entries(texts)) {
    const key = path ? `${path}.${name}` : name;
    if (typeof value === 'string' || isPlural(value)) found.set(key, value);
    else flatten(value, key, found);
  }
  return found;
}
const formsOf = (message: Message): string[] => (typeof message === 'string' ? [message] : Object.values(message));
const placeholdersOf = (text: string) => [...new Set(text.match(/\{\w+\}/g) ?? [])].sort().join(' ');

const sets = {
  game: Object.fromEntries(LANGUAGE_CODES.map((code) => [code, flatten(LANGUAGES[code].messages)])),
  guide: Object.fromEntries(LANGUAGE_CODES.map((code) => [code, flatten(GUIDE_LANGUAGES[code])])),
};
/** The pages about the law read their texts as properties, so the type check finds the ones that nobody uses. */
const legal = Object.fromEntries(LANGUAGE_CODES.map((code) => [code, flatten(LEGAL_LANGUAGES[code])]));

for (const [name, languages] of Object.entries({ ...sets, legal })) {
  const source = languages[DEFAULT_LANGUAGE]!;
  for (const code of LANGUAGE_CODES) {
    test(`${name} texts in ${code}: same keys and placeholders as the source, nothing empty`, () => {
      const texts = languages[code]!;
      assert.deepEqual([...texts.keys()].sort(), [...source.keys()].sort());
      for (const [key, message] of texts) {
        const expected = placeholdersOf(formsOf(source.get(key)!).at(-1)!);
        for (const text of formsOf(message)) {
          assert.ok(text.trim(), `${key} is empty`);
          assert.equal(text, text.trim(), `${key} has spaces at its ends`);
          assert.equal(placeholdersOf(text), expected, `${key} has other placeholders`);
        }
      }
    });
  }
}

/** All code of the client outside the locales. */
function sourceFiles(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'locales' ? [] : sourceFiles(path);
    return entry.name.endsWith('.ts') ? [path] : [];
  });
}
const code = sourceFiles(SOURCE_FOLDER).map((path) => ({ path, text: readFileSync(path, 'utf8') }));

test('every text is used', () => {
  /** Looked up by a name that comes from the rules, the server or the gamepad. */
  const byName =
    /^(tasks|work|jobs|hornetJobs|causes|places|flowers|compass|abilities|titles|tiers|deeds|zones|howTo|padPlaces|readyNames|familyNames|stories)\./;
  const all = code.map((file) => file.text).join('\n');
  const unused = Object.values(sets).flatMap((languages) =>
    [...languages[DEFAULT_LANGUAGE]!.keys()].filter((key) => {
      const path = key.replaceAll('.', '\\.');
      return !byName.test(key) && !new RegExp(`['\`]${path}['\`]|\\b(game|guide)\\.${path}\\b`).test(all);
    }),
  );
  assert.deepEqual(unused, []);
});

test('texts for players are only in the locales', () => {
  const turkishLetters = /[çğıöşüÇĞİÖŞÜ]/;
  for (const { path, text } of code) {
    const withoutComments = text.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
    const literals = withoutComments.match(/'[^'\n]*'|"[^"\n]*"|`[^`]*`/g) ?? [];
    const found = literals.filter((literal) => turkishLetters.test(literal));
    // The language list has the name and the letters of every language.
    const facts = Object.values(LANGUAGES).flatMap(({ name, letters }) => [name, ...letters]);
    const allowed = path.endsWith('i18n/languages.ts') ? facts.map((fact) => `'${fact}'`) : [];
    assert.deepEqual(
      found.filter((literal) => !allowed.includes(literal)),
      [],
      path,
    );
  }
});

test('names from the rules have a text in every language', () => {
  for (const languageCode of LANGUAGE_CODES) {
    const { messages } = LANGUAGES[languageCode];
    for (const zone of ZONE_KEYS) assert.ok(messages.places[zone], zone);
    for (const job of JOBS) assert.ok(messages.jobs[job], job);
    for (const { key } of FLOWERS) assert.ok(Object.hasOwn(messages.flowers, key), key);
    for (const deed of DEEDS) assert.ok(messages.deeds[deed], deed);
    assert.equal(messages.titles.list.length, TITLE_POINTS.length);
    for (const trait of TRAITS) assert.ok(Object.hasOwn(messages.abilities, trait), trait);
  }
});

test('the key names in texts exist', () => {
  const values = new Set(['n', 'name', 'place', 'animal']);
  const { tasks, steps, tips } = LANGUAGES[DEFAULT_LANGUAGE].messages;
  for (const [key, message] of flatten({ tasks, steps, tips })) {
    for (const placeholder of placeholdersOf(formsOf(message)[0]!).split(' ').filter(Boolean)) {
      const name = placeholder.slice(1, -1);
      assert.ok(keycap(name) || values.has(name), `${key}: ${placeholder}`);
    }
  }
});

test('language of the browser, with English for all others', () => {
  assert.equal(matchLanguage(['tr-TR', 'en-US']), 'tr');
  assert.equal(matchLanguage(['de-DE', 'tr']), 'tr');
  assert.equal(matchLanguage(['de-DE', 'fr']), 'en');
  assert.equal(matchLanguage([]), 'en');
});

test('plurals, numbers and unknown placeholders', () => {
  const bees = LANGUAGES.en.messages.status.bees;
  assert.equal(formatMessage(LANGUAGES.en, bees, { n: 1 }), '1 bee');
  assert.equal(formatMessage(LANGUAGES.en, bees, { n: 1200 }), '1,200 bees');
  assert.equal(formatMessage(LANGUAGES.tr, LANGUAGES.tr.messages.status.bees, { n: 1200 }), '1.200 arı');
  assert.equal(formatMessage(LANGUAGES.en, 'Hold {use} for {n} s', { n: 2 }), 'Hold {use} for 2 s');
  assert.equal(formatPercent(LANGUAGES.en, 0.4), '40%');
  assert.equal(formatPercent(LANGUAGES.tr, 0.4), '%40');
});

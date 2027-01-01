// The filter for names and messages: what is bad in any disguise, and the harmless words that look like it.
import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanName, nameKey } from '../../server/names.ts';
import { cleanMessage } from '../../server/words.ts';
import { MAX_CHAT_LENGTH } from '../../shared/chat.ts';

const clean = (text: string) => cleanMessage(text, MAX_CHAT_LENGTH);
const isRefused = (name: string) => cleanName(name, '') === '';

test('bad words do not pass, however they are written', () => {
  const bad = [
    'fuck',
    'FUUUCK',
    'motherfucker',
    'fück',
    'Sh!t',
    'SHIT',
    'shithead',
    'BITCH',
    'nigger',
    'NIGGA',
    'DICK',
    'nazi',
    'Hitler88',
    'siktir',
    'SIKTIR',
    'SİKTİR',
    'S1kT1r',
    'orospu',
    'yarrağım',
    'yarak',
    'amk',
    'amk!!!',
    'aq',
    'göt',
    'PİÇ',
    'amına',
    'İBNE',
  ];
  for (const word of bad) {
    assert.match(clean(word), /^\*+$/, `message: ${word}`);
    assert.ok(isRefused(word), `name: ${word}`);
  }
  for (const name of ['f u c k', 'Nazi Bee', 'the.bitch', 'x_siktir_x']) assert.ok(isRefused(name), name);
});

test('harmless words stay, also those with a bad one inside', () => {
  const harmless = [
    'oynayarak',
    'koyarak',
    'sayarak',
    'Nazik',
    'Nazire',
    'Nazife',
    'Grape',
    'Draper',
    'Dickens',
    'Therapist',
    'Yamashita',
    'Siriporn',
    'Nigeria',
    'Scunthorpe',
    'cunta',
    'shiitake',
    'AMINA',
    'SIK SIK',
    'SIKIŞTIM',
    'sıkıldım',
    'Klasik',
    'got',
    'Ömer',
    'Şükrü',
    '蜂蜜',
    'Пчела',
  ];
  for (const word of harmless) {
    assert.equal(clean(word), word);
    assert.equal(cleanName(word, ''), word);
  }
});

test('spellings of one name have the same key, other names have another one', () => {
  for (const name of ['THISTLE', 'Th1stle', 'T h i s t l e', 'thıstle', 'Thístle', 'Thisstle!'])
    assert.equal(nameKey(name), nameKey('Thistle'), name);
  assert.notEqual(nameKey('Thistles'), nameKey('Thistle'));
  assert.notEqual(nameKey('🐝'), nameKey('🌼'));
  assert.ok(nameKey('🐝'));
});

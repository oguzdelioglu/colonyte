// The pages about the law say what the code does: no number is missing, nothing is stored that the privacy policy does not
// speak of, and whatever only the owner can fill in is marked as missing.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { LANGUAGE_CODES, LANGUAGES } from '../../client/src/i18n/languages.ts';
import { CHANGED, OWNER } from '../../client/src/legal/facts.ts';
import { en } from '../../client/src/legal/locales/en.ts';
import { head, LEGAL_PAGES, render } from '../../client/src/legal/page/index.ts';
import { Store } from '../../server/persist.ts';
import { chatAge, LATER_CHAT } from '../../shared/chat-rules.ts';
import { ACCOUNT_DAYS, BACKUP_DAYS, CHAT_HOURS, VISIT_DAYS } from '../../shared/retention.ts';

const CLIENT = resolve(import.meta.dirname, '../../client');

/** In which line of the privacy policy each table of the database is described; '' when it knows nothing about people. */
const TABLES: Record<string, string> = {
  bans: 'Bans and mutes',
  bonds: 'You and the others',
  codes: 'Keys and codes',
  families: 'You and the others',
  family_log: 'You and the others',
  family_members: 'You and the others',
  farewells: 'Logins',
  keys: 'Keys and codes',
  lives: 'Your account',
  login_accounts: 'Logins',
  logins: 'Logins',
  players: 'Your account',
  reports: 'Reports',
  results: 'You and the others',
  visits: 'Visits',
  world: '',
  years: '',
};
/** What the privacy policy says about a visit. */
const VISIT = 'id player start until ip country device lang kind source referrer campaign invited';

const pages = LANGUAGE_CODES.flatMap((language) => LEGAL_PAGES.map((page) => ({ language, page })));
/** What the script of a page fills in is in attributes. */
const withoutAttributes = (html: string) => html.replace(/ data-\w+="[^"]*"/g, '');

test('the pages are complete: every number is there, and every id only once', () => {
  for (const { language, page } of pages) {
    const html = head(page, language) + render(page, language);
    assert.deepEqual(withoutAttributes(html).match(/\{\w+\}|undefined|NaN|\[object/g), null, `${page} ${language}`);
    const ids = [...html.matchAll(/ id="([^"]+)"/g)].map(([, id]) => id);
    assert.deepEqual(new Set(ids).size, ids.length, `${page} ${language}`);
  }
});

test('every page has a file at its address, in its language', () => {
  for (const { language, page } of pages) {
    const file = join(CLIENT, LANGUAGES[language].legalPaths[page], 'index.html');
    assert.ok(existsSync(file), file);
    assert.match(readFileSync(file, 'utf8'), new RegExp(`<html lang="${language}">`), file);
  }
});

test('the database stores nothing that the privacy policy does not describe', () => {
  const store = new Store(':memory:');
  const query = (sql: string) => (store as any).db.prepare(sql).all() as { name: string }[];
  const tables = query(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`);
  assert.deepEqual(
    tables.map(({ name }) => name).sort(),
    Object.keys(TABLES),
    'a new table: does the privacy policy say what it is for?',
  );
  const described = new Set(en.privacy.rows.map(({ name }) => name));
  for (const [table, row] of Object.entries(TABLES)) assert.ok(!row || described.has(row), `${table}: ${row}`);
  const columns = query(`SELECT name FROM pragma_table_info('visits')`).map(({ name }) => name);
  assert.deepEqual(columns.join(' '), VISIT, 'a visit stores something new: does the privacy policy say so?');
  store.close();
});

test('the numbers and the ages for the chat come from the rules', () => {
  const text = withoutAttributes(render('privacy', 'en'));
  for (const days of [ACCOUNT_DAYS, BACKUP_DAYS, VISIT_DAYS]) assert.match(text, new RegExp(`\\b${days} days\\b`));
  assert.match(text, new RegExp(`for ${CHAT_HOURS} hours at most`));
  assert.match(text, new RegExp(`from the age of ${chatAge('')}\\b`));
  for (const { age } of LATER_CHAT) assert.match(text, new RegExp(`<dt>From ${age}</dt>`));
  assert.match(text, /Germany/);
});

test('what the owner has not given yet is marked, and the pages have a date', () => {
  const missing = [OWNER.name, OWNER.address, OWNER.email].filter((fact) => !fact).length;
  for (const { language, page } of pages) {
    assert.equal(render(page, language).split('class="gap"').length - 1, missing, `${page} ${language}`);
    assert.match(CHANGED[page], /^\d{4}-\d\d-\d\d$/);
  }
});

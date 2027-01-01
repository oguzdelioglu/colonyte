// The style files of the game share one page. A name that one file gives to a part of its own must not stand for a state
// or a kind in another file, or the part looks like both: a pin in the world once got the box of a goal of the week.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

const FOLDER = new URL('../../client/src/ui/styles/', import.meta.url);

/** Classes of the whole page. They stand beside each other and before everything else. */
const PAGE_STATES = new Set(['touch', 'pad', 'compact', 'phone', 'half', 'tv', 'lefty', 'calm', 'panel-on']);
/** The tiers of the league: they only give a colour to whatever they stand on. */
const isTier = (name: string) => name.startsWith('tr-');

/** The selectors of a style file. Those in :is(…) and its like are left out. */
function selectorsOf(css: string): string[] {
  const rules = css.replace(/\/\*.*?\*\//gs, '').matchAll(/([^{}]+)\{/g);
  return [...rules].flatMap(([, selectors]) =>
    selectors!
      .replace(/:(?:is|not|has|where)\([^()]*(?:\([^()]*\)[^()]*)*\)/g, '')
      .split(',')
      .map((selector) => selector.trim().replace(/\s+/g, ' '))
      .filter((selector) => selector && !selector.startsWith('@')),
  );
}

/** The classes that stand together for one element, for each element of a selector. */
const elementsOf = (selector: string) =>
  selector
    .split(/\s*[>+~]\s*|\s+/)
    .map((element) => [...element.matchAll(/\.([a-z][\w-]*)/gi)].map(([, name]) => name!));

const files = readdirSync(FOLDER)
  .filter((name) => name.endsWith('.css'))
  .map((name) => ({ name, selectors: selectorsOf(readFileSync(new URL(name, FOLDER), 'utf8')) }));

test('no style file gives a part the name of a state or a kind in another file', () => {
  /** Names that stand alone for a part, and the files in which they do. */
  const parts = new Map<string, Set<string>>();
  for (const { name: file, selectors } of files)
    for (const selector of selectors) {
      const name = /^\.([a-z][\w-]*)(?:::?[\w-]+(?:\([^)]*\))?)*$/i.exec(selector)?.[1];
      if (name) parts.set(name, (parts.get(name) ?? new Set()).add(file));
    }
  assert.ok(parts.size > 200, `${parts.size} parts`);

  const clashes = new Set<string>();
  for (const { name: file, selectors } of files)
    for (const selector of selectors)
      for (const [, ...kinds] of elementsOf(selector))
        for (const kind of kinds) {
          const owners = parts.get(kind);
          if (!owners || owners.has(file) || PAGE_STATES.has(kind) || isTier(kind)) continue;
          clashes.add(`.${kind} of ${[...owners].join(', ')} in ${file}: ${selector}`);
        }
  assert.deepEqual([...clashes], []);
});

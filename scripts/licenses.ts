// Third-party notices: adds licenses.txt to the build. Run on its own, it checks that the list is complete.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const NOTICES = 'THIRD_PARTY_NOTICES.md';
const SHIPPED_END = 'shipped:end';
/** Rows of the table of development tools: | license | packages | */
const LICENSE_ROW = /^\| (MIT|MIT OR Apache-2\.0|Apache-2\.0|MPL-2\.0|ISC|BSD-3-Clause) \| (.+) \|$/gm;

const root = resolve(import.meta.dirname, '..');
const read = (file: string) => readFileSync(resolve(root, file), 'utf8');

/** The parts of package-lock.json that matter here. */
interface Lockfile {
  packages: Record<string, { license?: string; dev?: boolean; devOptional?: boolean }>;
}

/** The section about everything that ships with the game, as plain text. */
export function shipped(notices = read(NOTICES)): string {
  const section = /<!-- shipped:start -->\n([\s\S]*?)<!-- shipped:end -->/.exec(notices);
  if (!section) throw new Error(`${NOTICES}: shipped section not found`);
  const text = section[1]!
    .replace(/^```.*\n/gm, '')
    .replace(/^## /gm, '=== ')
    .replaceAll('`', '')
    .trim();
  return `COLONYTE - third-party notices\n\n${text}\n`;
}

/** The list names a tool once, not each of its packages for the different platforms. */
const listedName = (name: string) =>
  name
    .replace(/^@biomejs\/cli-.*/, '@biomejs/biome')
    .replace(/^@typescript\/.*/, 'typescript')
    .replace(/^@rolldown\/binding-.*/, 'rolldown')
    .replace(/^lightningcss-.*/, 'lightningcss');

/** True if the text contains the name as a word of its own. */
function mentions(text: string, name: string): boolean {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(^|[\\s,.])${escaped}($|[\\s,(])`, 'm').test(text);
}

/** Packages of the lockfile that are not listed, or not in the row of their license. */
export function missing(notices = read(NOTICES), lockfile: Lockfile = JSON.parse(read('package-lock.json'))): string[] {
  const toolsByLicense = new Map([...notices.matchAll(LICENSE_ROW)].map((row) => [row[1]!, row[2]!]));
  const shippedPart = notices.slice(0, notices.indexOf(SHIPPED_END));
  const unlisted: string[] = [];
  for (const [path, { license, dev, devOptional }] of Object.entries(lockfile.packages)) {
    // The project itself has an empty path.
    if (!path) continue;
    const name = path.split('node_modules/').pop()!;
    const place = dev || devOptional ? toolsByLicense.get(license ?? '') : shippedPart;
    if (!place || !mentions(place, listedName(name))) unlisted.push(`${name} (${license})`);
  }
  return unlisted;
}

/** Vite plugin: writes licenses.txt, in builds only. */
export const licenses = () => ({
  name: 'colonyte-licenses',
  apply: 'build' as const,
  generateBundle(this: { emitFile(file: { type: 'asset'; fileName: string; source: string }): unknown }) {
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: shipped() });
  },
});

const isMain = process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const unlisted = missing();
  if (unlisted.length) {
    console.error(`Not listed in ${NOTICES}:\n${unlisted.join('\n')}`);
    process.exit(1);
  }
  console.log('The notices match the list of packages.');
}

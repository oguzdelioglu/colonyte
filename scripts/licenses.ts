// Üçüncü taraf bildirimleri: derlemeye licenses.txt ekler; tek başına çalışınca listenin eksiksizliğini denetler.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = resolve(import.meta.dirname, '..');
const read = (f: string) => readFileSync(resolve(root, f), 'utf8');

/** THIRD_PARTY_NOTICES.md içindeki "oyunla giden" bölümün düz metni. */
export function shipped(md = read('THIRD_PARTY_NOTICES.md')): string {
  const m = /<!-- shipped:start -->\n([\s\S]*?)<!-- shipped:end -->/.exec(md);
  if (!m) throw new Error('THIRD_PARTY_NOTICES.md: shipped section not found');
  return (
    'COLONYTE - third-party notices\n\n' +
    m[1]!
      .replace(/^```.*\n/gm, '')
      .replace(/^## /gm, '=== ')
      .replaceAll('`', '')
      .trim() +
    '\n'
  );
}
/** Kilit dosyasında olup listede adı ya da lisansı doğru satırda geçmeyen paketler. */
export function missing(md = read('THIRD_PARTY_NOTICES.md'), lock = JSON.parse(read('package-lock.json'))): string[] {
  const rows = new Map(
    [...md.matchAll(/^\| (MIT|MIT OR Apache-2\.0|Apache-2\.0|MPL-2\.0|ISC|BSD-3-Clause) \| (.+) \|$/gm)].map((m) => [
      m[1]!,
      m[2]!,
    ]),
  );
  const out: string[] = [];
  for (const [path, p] of Object.entries<any>(lock.packages)) {
    const name = path.split('node_modules/').pop()!;
    if (!path) continue;
    const base = name
      .replace(/^@biomejs\/cli-.*/, '@biomejs/biome')
      .replace(/^@typescript\/.*/, 'typescript')
      .replace(/^@rolldown\/binding-.*/, 'rolldown')
      .replace(/^lightningcss-.*/, 'lightningcss');
    const row = p.dev || p.devOptional ? rows.get(p.license) : md.slice(0, md.indexOf('shipped:end'));
    if (!row || !new RegExp(`(^|[\\s,.])${base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[\\s,(])`, 'm').test(row))
      out.push(`${name} (${p.license})`);
  }
  return out;
}
/** Vite eklentisi: yalnız derlemede, sabit adla licenses.txt. */
export const licenses = () => ({
  name: 'colonyte-licenses',
  apply: 'build' as const,
  generateBundle(this: { emitFile(f: { type: 'asset'; fileName: string; source: string }): unknown }) {
    this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: shipped() });
  },
});

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const l = missing();
  if (l.length) {
    console.error(`THIRD_PARTY_NOTICES.md içinde yok:\n${l.join('\n')}`);
    process.exit(1);
  }
  console.log('Bildirimler paket listesiyle uyumlu.');
}

// Katkı sözleşmesi denetimi: imzasız, eksik ya da başka commit'e ait kayıtla onay çıkmamalı.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { missing, shipped } from '../../scripts/licenses.ts';

const cla = await import(new URL('../../.github/scripts/cla.mjs', import.meta.url).href),
  text = (f: string) => readFileSync(new URL(`../../${f}`, import.meta.url), 'utf8');
const real = JSON.parse(text('legal/config.json')),
  config = { ...real, allow: [{ login: 'owner', id: 1 }] },
  claText = text('CLA.md');
const SHA = 'a'.repeat(40),
  OLD = 'b'.repeat(40),
  blob = (c: string) => c.repeat(40),
  ann = { login: 'Ann', id: 7 },
  owner = { login: 'owner', id: 1 };
const files = [
    { status: 'modified', filename: 'server/sim.ts', sha: blob('1') },
    { status: 'added', filename: 'shared/new.ts', sha: blob('2') },
  ],
  changes = cla.fromApi(files),
  hash = cla.patchHash(changes);
const pull = (user: any, over = {}) => ({
  number: 12,
  state: 'open',
  title: 'Fix',
  user,
  head: { sha: SHA },
  base: { ref: 'main' },
  commits: 1,
  changed_files: files.length,
  ...over,
});
const commit = (author: any, message = 'x') => ({ sha: blob('c'), author, commit: { message } });
const agreement = { login: 'ann', githubId: 7, claVersion: real.claVersion, method: 'wet-ink' },
  signed = {
    schedule: 'PR12-7-aaaaaaaa',
    pr: 12,
    login: 'ann',
    githubId: 7,
    headSha: SHA,
    patchHash: hash,
    rights: cla.RIGHTS,
    method: 'wet-ink',
  };
const run = (o: any = {}) =>
  cla.evaluate({
    pr: pull(ann),
    commits: [commit(ann)],
    changes,
    config,
    registry: { agreements: [agreement], assignments: [signed] },
    ...o,
  });

test('kayıt yoksa bekler, tam kayıt varsa geçer', () => {
  assert.equal(run({ registry: { agreements: [], assignments: [] } }).state, 'pending');
  assert.equal(run({ registry: { agreements: [agreement], assignments: [] } }).state, 'pending');
  assert.equal(run({ registry: { agreements: [], assignments: [signed] } }).state, 'pending');
  assert.equal(run().state, 'success');
});
test('başka commit, başka içerik, başka PR, başka kişi ya da eksik hak geçmez', () => {
  const w = (o: any) => run({ registry: { agreements: [agreement], assignments: [{ ...signed, ...o }] } }).state;
  assert.equal(w({ headSha: OLD }), 'failure');
  assert.equal(w({ patchHash: 'sha256:0' }), 'failure');
  assert.equal(w({ pr: 13 }), 'pending');
  assert.equal(w({ githubId: 8 }), 'pending');
  assert.equal(w({ method: 'checkbox' }), 'failure');
  for (const r of cla.RIGHTS) assert.equal(w({ rights: cla.RIGHTS.filter((x: string) => x !== r) }), 'failure');
  assert.equal(
    run({ registry: { agreements: [{ ...agreement, claVersion: '0.9' }], assignments: [signed] } }).state,
    'pending',
  );
});
test('korunan dosyaya dışarıdan dokunulmaz; bakımcı dokunabilir', () => {
  for (const f of [
    'LICENSE',
    'license',
    'legal/registry.json',
    '.github/workflows/x.yml',
    'scripts/cla-record.ts',
    'CLA.md',
  ]) {
    const r = run({ changes: cla.fromApi([{ status: 'modified', filename: f, sha: blob('1') }]) });
    assert.equal(r.state, 'failure', f);
    assert.equal(r.protectedFiles.length, 1);
  }
  assert.equal(
    run({ changes: cla.fromApi([{ status: 'renamed', previous_filename: 'LICENSE', filename: 'x', sha: blob('1') }]) })
      .protectedFiles[0],
    'LICENSE',
  );
  assert.deepEqual(cla.protectedHits([{ path: 'legalx/a' }, { path: 'docs/LICENSE' }], real.protected), []);
  assert.equal(
    run({
      pr: pull(owner),
      commits: [commit(owner)],
      changes: cla.fromApi([{ status: 'modified', filename: 'LICENSE', sha: blob('1') }]),
    }).state,
    'success',
  );
});
test('bakımcının PR’ındaki yabancı commit ve kimliği belirsiz yazar gözden kaçmaz', () => {
  const none = { agreements: [], assignments: [] };
  assert.equal(run({ pr: pull(owner), commits: [commit(owner), commit(ann)], registry: none }).state, 'pending');
  assert.equal(run({ pr: pull(owner), commits: [commit(null)] }).state, 'failure');
  assert.equal(run({ pr: pull(ann), commits: [commit(owner)], registry: none }).state, 'pending');
  assert.equal(run({ pr: pull({ login: 'owner', id: 99 }), commits: [], registry: none }).state, 'failure');
  assert.equal(cla.allowed({ login: 'owner', id: 99 }, config), false);
  assert.equal(run({ pr: pull(ann, { commits: 251 }) }).state, 'failure');
  assert.deepEqual(run({ commits: [commit(ann, 'x\n\nCo-authored-by: Bob <b@x.example>')] }).coauthors, ['Bob']);
});
test('özet: GitHub listesi ile yerel git aynı sonucu verir', () => {
  const d = mkdtempSync(join(tmpdir(), 'colonyte-cla-')),
    git = (...a: string[]) =>
      execFileSync(
        'git',
        [
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@t.example',
          '-c',
          'commit.gpgsign=false',
          '-c',
          'core.hooksPath=/dev/null',
          ...a,
        ],
        { cwd: d, encoding: 'utf8' },
      );
  try {
    git('init', '-q');
    for (const f of ['a.txt', 'eski ad.txt', 'sil.txt']) writeFileSync(join(d, f), f);
    git('add', '.');
    git('commit', '-qm', '1');
    writeFileSync(join(d, 'a.txt'), 'yeni');
    renameSync(join(d, 'eski ad.txt'), join(d, 'çiçek.txt'));
    rmSync(join(d, 'sil.txt'));
    git('add', '-A');
    git('commit', '-qm', '2');
    const id = (f: string) => git('rev-parse', `HEAD:${f}`).trim(),
      local = cla.fromGit(git('diff', '--raw', '-z', '--no-renames', '--no-abbrev', 'HEAD~1', 'HEAD'));
    const api = cla.fromApi([
      { status: 'renamed', previous_filename: 'eski ad.txt', filename: 'çiçek.txt', sha: id('çiçek.txt') },
      { status: 'removed', filename: 'sil.txt', sha: blob('9') },
      { status: 'modified', filename: 'a.txt', sha: id('a.txt') },
    ]);
    assert.equal(local.length, 4);
    assert.equal(cla.patchHash(local), cla.patchHash(api));
    assert.match(cla.patchHash(api), /^sha256:[0-9a-f]{64}$/);
    assert.notEqual(cla.patchHash(api), cla.patchHash(api.slice(1)));
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
test('taslak belge: beş hak ayrı satırda, alanlar dolu, PR metni zararsız', () => {
  const pr = pull(ann, { title: '{{LOGIN}} `@everyone` <img src=x> | a\n# b' }),
    s = cla.renderSchedule(claText, {
      repo: 'o/r',
      pr,
      user: ann,
      hash,
      changes: [...changes, { op: 'A', path: 'a```\n@x\u202e', sha: SHA }],
      claVersion: '1.0',
    });
  for (const [i, art] of [21, 22, 23, 24, 25].entries())
    assert.match(s, new RegExp(`\\| ${i + 1} \\| .*\\| Art\\. ${art} \\| _+ \\|`));
  assert.ok(s.includes(SHA) && s.includes(hash) && s.includes('PR12-7-aaaaaaaa'));
  assert.ok(s.includes("`{{LOGIN}} '@everyone' <img src=x> \u2758 a # b`"));
  assert.ok(s.includes('A a```\\n@x\\u202e') && s.includes('````text'));
  assert.equal(s.match(/\{\{/g)?.length, 1);
});
test('yorum: imza olmadığını söyler, uzun listede sınırı aşmaz', () => {
  const body = (r: any, c = changes) =>
      cla.renderComment(r, { repo: 'o/r', branch: 'main', pr: pull(ann), changes: c, config, claText }),
    none = { agreements: [], assignments: [] };
  const b = body(run({ registry: none }));
  assert.ok(b.startsWith(cla.MARKER) && b.includes('It is not a signature') && b.includes('Draft Schedule for Ann'));
  assert.ok(!body(run()).includes('Draft Schedule'));
  const many = Array.from({ length: 2900 }, (_, i) => ({ op: 'A', path: `${'x'.repeat(2000)}${i}`, sha: SHA })),
    long = body(run({ registry: none, changes: many }), many);
  assert.ok(long.length < 65000 && long.includes('job summary'));
});
test('denetim: durumu tam commit’e yazar, tek yorumu günceller, okurken değişen PR’ı yeniden okur', async () => {
  const log: any[] = [],
    comments: any[] = [{ id: 3, user: { login: 'ann' }, body: cla.MARKER }];
  let reads = 0;
  const heads = [OLD, SHA, SHA, SHA];
  const api = {
    call: async (m: string, p: string, body: any) => {
      if (m === 'GET') return pull(ann, { head: { sha: heads[reads++] ?? SHA } });
      log.push([m, p, body]);
      if (p.endsWith('/comments')) comments.push({ id: 4, user: { login: 'github-actions[bot]' }, body: body.body });
      return {};
    },
    all: async (p: string) => (p.endsWith('/files') ? files : p.endsWith('/commits') ? [commit(ann)] : comments),
  };
  const opt = { repo: 'o/r', branch: 'main', config, claText, registry: { agreements: [], assignments: [] } };
  assert.equal((await cla.check(api, 12, opt)).state, 'pending');
  assert.deepEqual(
    log.map((l) => `${l[0]} ${l[1]}`),
    [`POST /statuses/${SHA}`, 'POST /issues/12/comments'],
  );
  assert.equal(log[0][2].context, 'cla/assignment');
  log.length = 0;
  assert.equal(
    (await cla.check(api, 12, { ...opt, registry: { agreements: [agreement], assignments: [signed] } })).state,
    'success',
  );
  assert.deepEqual(
    log.map((l) => `${l[0]} ${l[1]}`),
    [`POST /statuses/${SHA}`, 'PATCH /issues/comments/4'],
  );
  log.length = 0;
  assert.equal(await cla.check({ ...api, call: async () => pull(ann, { base: { ref: 'other' } }) }, 12, opt), null);
});
test('hangi olay neyi denetler', () => {
  assert.deepEqual(cla.targets('pull_request_target', { pull_request: { number: 5 } }), [5]);
  const c = (body: string, pr: any = {}) =>
    cla.targets('issue_comment', { issue: { number: 6, pull_request: pr }, comment: { body } });
  assert.deepEqual(c('/cla recheck'), [6]);
  assert.deepEqual(c('/cla recheck; rm'), []);
  assert.deepEqual(c('/cla recheck', null), []);
  assert.equal(cla.targets('push', {}), 'all');
});
test('belgeler ve ayarlar birbirini tutar', () => {
  const reg = JSON.parse(text('legal/registry.json'));
  assert.ok(Array.isArray(reg.agreements) && Array.isArray(reg.assignments));
  assert.ok(claText.includes(`**Version ${real.claVersion}**`));
  assert.ok(claText.includes(real.statusContext));
  for (const f of real.protected.filter((p: string) => !p.includes('*'))) assert.ok(text(f).length > 0, f);
  for (const f of ['cla.yml', 'ci.yml'])
    for (const m of text(`.github/workflows/${f}`).matchAll(/^\s*(?:- )?uses: (\S+)/gm))
      assert.match(m[1]!, /@[0-9a-f]{40}$/);
  const y = text('.github/workflows/cla.yml');
  assert.ok(!/head\.(sha|ref)/.test(y));
  assert.ok(!/run:.*\$\{\{/.test(y));
});
test('üçüncü taraf bildirimleri paket listesini karşılar', () => {
  assert.deepEqual(missing(), []);
  const p = (license: string, dev = true) => ({ packages: { '': {}, 'node_modules/yeni-paket': { license, dev } } });
  assert.deepEqual(missing(undefined, p('MIT')), ['yeni-paket (MIT)']);
  assert.deepEqual(missing(undefined, p('MIT', false)), ['yeni-paket (MIT)']);
  const s = shipped();
  for (const w of ['SIL OPEN FONT LICENSE', 'three.js authors', 'VoidZero', 'Luigi Pinca']) assert.ok(s.includes(w), w);
  assert.ok(!s.includes('```'));
});

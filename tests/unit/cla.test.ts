// The check of the contributor agreement: no approval with a missing or incomplete signature, or one for another commit.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { missing, shipped } from '../../scripts/licenses.ts';

const cla = await import(new URL('../../.github/scripts/cla.mjs', import.meta.url).href);
const readProjectFile = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

const projectConfig = JSON.parse(readProjectFile('legal/config.json'));
const claText = readProjectFile('CLA.md');
const config = { ...projectConfig, allow: [{ login: 'owner', id: 1 }] };

const HEAD_SHA = 'a'.repeat(40);
const OLD_SHA = 'b'.repeat(40);
const blobSha = (digit: string) => digit.repeat(40);

interface User {
  login: string;
  id: number;
}
const contributor: User = { login: 'Ann', id: 7 };
const owner: User = { login: 'owner', id: 1 };

const files = [
  { status: 'modified', filename: 'server/sim.ts', sha: blobSha('1') },
  { status: 'added', filename: 'shared/new.ts', sha: blobSha('2') },
];
const changes = cla.fromApi(files);
const patchHash = cla.patchHash(changes);

const pullRequest = (user: User, overrides = {}) => ({
  number: 12,
  state: 'open',
  title: 'Fix',
  user,
  head: { sha: HEAD_SHA },
  base: { ref: 'main' },
  commits: 1,
  changed_files: files.length,
  ...overrides,
});
const commitBy = (author: User | null, message = 'x') => ({ sha: blobSha('c'), author, commit: { message } });

const agreement = { login: 'ann', githubId: 7, claVersion: projectConfig.claVersion, method: 'wet-ink' };
const assignment = {
  schedule: 'PR12-7-aaaaaaaa',
  pr: 12,
  login: 'ann',
  githubId: 7,
  headSha: HEAD_SHA,
  patchHash,
  rights: cla.RIGHTS,
  method: 'wet-ink',
};
const EMPTY_REGISTRY = { agreements: [], assignments: [] };
const SIGNED_REGISTRY = { agreements: [agreement], assignments: [assignment] };

/** Judges a pull request that is signed completely, apart from the given differences. */
const evaluate = (overrides: Record<string, unknown> = {}) =>
  cla.evaluate({
    pr: pullRequest(contributor),
    commits: [commitBy(contributor)],
    changes,
    config,
    registry: SIGNED_REGISTRY,
    ...overrides,
  });

test('waits without a record, passes with a complete one', () => {
  assert.equal(evaluate({ registry: EMPTY_REGISTRY }).state, 'pending');
  assert.equal(evaluate({ registry: { agreements: [agreement], assignments: [] } }).state, 'pending');
  assert.equal(evaluate({ registry: { agreements: [], assignments: [assignment] } }).state, 'pending');
  assert.equal(evaluate().state, 'success');
});

test('another commit, content, pull request or person, or a missing right does not pass', () => {
  const stateWith = (difference: Record<string, unknown>) =>
    evaluate({ registry: { agreements: [agreement], assignments: [{ ...assignment, ...difference }] } }).state;
  assert.equal(stateWith({ headSha: OLD_SHA }), 'failure');
  assert.equal(stateWith({ patchHash: 'sha256:0' }), 'failure');
  assert.equal(stateWith({ pr: 13 }), 'pending');
  assert.equal(stateWith({ githubId: 8 }), 'pending');
  assert.equal(stateWith({ method: 'checkbox' }), 'failure');
  for (const missingRight of cla.RIGHTS)
    assert.equal(stateWith({ rights: cla.RIGHTS.filter((right: string) => right !== missingRight) }), 'failure');
  const oldAgreement = { ...agreement, claVersion: '0.9' };
  assert.equal(evaluate({ registry: { agreements: [oldAgreement], assignments: [assignment] } }).state, 'pending');
});

test('nobody from outside touches a protected file; a maintainer may', () => {
  for (const filename of [
    'LICENSE',
    'license',
    'legal/registry.json',
    '.github/workflows/x.yml',
    'scripts/cla-record.ts',
    'CLA.md',
  ]) {
    const result = evaluate({ changes: cla.fromApi([{ status: 'modified', filename, sha: blobSha('1') }]) });
    assert.equal(result.state, 'failure', filename);
    assert.equal(result.protectedFiles.length, 1);
  }
  const renamed = { status: 'renamed', previous_filename: 'LICENSE', filename: 'x', sha: blobSha('1') };
  assert.equal(evaluate({ changes: cla.fromApi([renamed]) }).protectedFiles[0], 'LICENSE');
  const similarNames = [{ path: 'legalx/a' }, { path: 'docs/LICENSE' }];
  assert.deepEqual(cla.protectedHits(similarNames, projectConfig.protected), []);
  assert.equal(
    evaluate({
      pr: pullRequest(owner),
      commits: [commitBy(owner)],
      changes: cla.fromApi([{ status: 'modified', filename: 'LICENSE', sha: blobSha('1') }]),
    }).state,
    'success',
  );
});

test('a foreign commit in the pull request of a maintainer and an unknown author are noticed', () => {
  const unsigned = { registry: EMPTY_REGISTRY };
  const impostor = { login: 'owner', id: 99 };
  assert.equal(
    evaluate({ pr: pullRequest(owner), commits: [commitBy(owner), commitBy(contributor)], ...unsigned }).state,
    'pending',
  );
  assert.equal(evaluate({ pr: pullRequest(owner), commits: [commitBy(null)] }).state, 'failure');
  assert.equal(evaluate({ pr: pullRequest(contributor), commits: [commitBy(owner)], ...unsigned }).state, 'pending');
  assert.equal(evaluate({ pr: pullRequest(impostor), commits: [], ...unsigned }).state, 'failure');
  assert.equal(cla.allowed(impostor, config), false);
  assert.equal(evaluate({ pr: pullRequest(contributor, { commits: 251 }) }).state, 'failure');
  const withCoauthor = commitBy(contributor, 'x\n\nCo-authored-by: Bob <b@x.example>');
  assert.deepEqual(evaluate({ commits: [withCoauthor] }).coauthors, ['Bob']);
});

test('hash: the file list of GitHub and the local git give the same result', () => {
  const NEUTRAL_SETTINGS = [
    'user.name=t',
    'user.email=t@t.example',
    'commit.gpgsign=false',
    'core.hooksPath=/dev/null',
  ];
  const folder = mkdtempSync(join(tmpdir(), 'colonyte-cla-'));
  const git = (...args: string[]) =>
    execFileSync('git', [...NEUTRAL_SETTINGS.flatMap((setting) => ['-c', setting]), ...args], {
      cwd: folder,
      encoding: 'utf8',
    });
  try {
    git('init', '-q');
    // a name with a space and one with a letter outside ASCII: git may quote them
    for (const file of ['a.txt', 'old name.txt', 'delete.txt']) writeFileSync(join(folder, file), file);
    git('add', '.');
    git('commit', '-qm', '1');
    writeFileSync(join(folder, 'a.txt'), 'new');
    renameSync(join(folder, 'old name.txt'), join(folder, 'façade.txt'));
    rmSync(join(folder, 'delete.txt'));
    git('add', '-A');
    git('commit', '-qm', '2');
    const blobOf = (file: string) => git('rev-parse', `HEAD:${file}`).trim();
    const fromGit = cla.fromGit(git('diff', '--raw', '-z', '--no-renames', '--no-abbrev', 'HEAD~1', 'HEAD'));
    const fromApi = cla.fromApi([
      { status: 'renamed', previous_filename: 'old name.txt', filename: 'façade.txt', sha: blobOf('façade.txt') },
      { status: 'removed', filename: 'delete.txt', sha: blobSha('9') },
      { status: 'modified', filename: 'a.txt', sha: blobOf('a.txt') },
    ]);
    assert.equal(fromGit.length, 4);
    assert.equal(cla.patchHash(fromGit), cla.patchHash(fromApi));
    assert.match(cla.patchHash(fromApi), /^sha256:[0-9a-f]{64}$/);
    assert.notEqual(cla.patchHash(fromApi), cla.patchHash(fromApi.slice(1)));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});

test('draft schedule: five rights in rows of their own, fields filled in, harmless text from the pull request', () => {
  const schedule = cla.renderSchedule(claText, {
    repo: 'o/r',
    pr: pullRequest(contributor, { title: '{{LOGIN}} `@everyone` <img src=x> | a\n# b' }),
    user: contributor,
    hash: patchHash,
    changes: [...changes, { op: 'A', path: 'a```\n@x\u202e', sha: HEAD_SHA }],
    claVersion: '1.0',
  });
  for (const [index, article] of [21, 22, 23, 24, 25].entries())
    assert.match(schedule, new RegExp(`\\| ${index + 1} \\| .*\\| Art\\. ${article} \\| _+ \\|`));
  assert.ok(schedule.includes(HEAD_SHA) && schedule.includes(patchHash) && schedule.includes('PR12-7-aaaaaaaa'));
  assert.ok(schedule.includes("`{{LOGIN}} '@everyone' <img src=x> \u2758 a # b`"));
  assert.ok(schedule.includes('A a```\\n@x\\u202e') && schedule.includes('````text'));
  assert.equal(schedule.match(/\{\{/g)?.length, 1);
});

test('comment: says that it is not a signature, stays below the size limit with a long file list', () => {
  const commentOn = (result: unknown, changedFiles = changes) =>
    cla.renderComment(result, {
      repo: 'o/r',
      branch: 'main',
      pr: pullRequest(contributor),
      changes: changedFiles,
      config,
      claText,
    });
  const unsigned = commentOn(evaluate({ registry: EMPTY_REGISTRY }));
  assert.ok(unsigned.startsWith(cla.MARKER));
  assert.ok(unsigned.includes('It is not a signature') && unsigned.includes('Draft Schedule for Ann'));
  assert.ok(!commentOn(evaluate()).includes('Draft Schedule'));

  const manyChanges = Array.from({ length: 2900 }, (_, index) => ({
    op: 'A',
    path: `${'x'.repeat(2000)}${index}`,
    sha: HEAD_SHA,
  }));
  const long = commentOn(evaluate({ registry: EMPTY_REGISTRY, changes: manyChanges }), manyChanges);
  assert.ok(long.length < 65000 && long.includes('job summary'));
});

test('check: writes the state to the full commit, updates its one comment, reads again when the pull request changes', async () => {
  const requests: { method: string; path: string; body: any }[] = [];
  const comments = [{ id: 3, user: { login: 'ann' }, body: cla.MARKER }];
  /** Head commit at each reading: it changes after the first one. */
  const heads = [OLD_SHA, HEAD_SHA, HEAD_SHA, HEAD_SHA];
  let readings = 0;
  const api = {
    call: async (method: string, path: string, body: any) => {
      if (method === 'GET') return pullRequest(contributor, { head: { sha: heads[readings++] ?? HEAD_SHA } });
      requests.push({ method, path, body });
      if (path.endsWith('/comments')) comments.push({ id: 4, user: { login: 'github-actions[bot]' }, body: body.body });
      return {};
    },
    all: async (path: string) => {
      if (path.endsWith('/files')) return files;
      return path.endsWith('/commits') ? [commitBy(contributor)] : comments;
    },
  };
  const requestLines = () => requests.map(({ method, path }) => `${method} ${path}`);
  const options = { repo: 'o/r', branch: 'main', config, claText, registry: EMPTY_REGISTRY };

  assert.equal((await cla.check(api, 12, options)).state, 'pending');
  assert.deepEqual(requestLines(), [`POST /statuses/${HEAD_SHA}`, 'POST /issues/12/comments']);
  assert.equal(requests[0]!.body.context, 'cla/assignment');

  requests.length = 0;
  assert.equal((await cla.check(api, 12, { ...options, registry: SIGNED_REGISTRY })).state, 'success');
  assert.deepEqual(requestLines(), [`POST /statuses/${HEAD_SHA}`, 'PATCH /issues/comments/4']);

  const otherBranch = { ...api, call: async () => pullRequest(contributor, { base: { ref: 'other' } }) };
  assert.equal(await cla.check(otherBranch, 12, options), null);
});

test('which event checks what', () => {
  assert.deepEqual(cla.targets('pull_request_target', { pull_request: { number: 5 } }), [5]);
  const targetsOfComment = (body: string, pull_request: object | null = {}) =>
    cla.targets('issue_comment', { issue: { number: 6, pull_request }, comment: { body } });
  assert.deepEqual(targetsOfComment('/cla recheck'), [6]);
  assert.deepEqual(targetsOfComment('/cla recheck; rm'), []);
  assert.deepEqual(targetsOfComment('/cla recheck', null), []);
  assert.equal(cla.targets('push', {}), 'all');
});

test('documents, settings and workflows agree', () => {
  const registry = JSON.parse(readProjectFile('legal/registry.json'));
  assert.ok(Array.isArray(registry.agreements) && Array.isArray(registry.assignments));
  assert.ok(claText.includes(`**Version ${projectConfig.claVersion}**`));
  assert.ok(claText.includes(projectConfig.statusContext));
  for (const path of projectConfig.protected.filter((pattern: string) => !pattern.includes('*')))
    assert.ok(readProjectFile(path).length > 0, path);
  // actions are pinned to a full commit
  for (const workflow of ['cla.yml', 'ci.yml'])
    for (const [, action] of readProjectFile(`.github/workflows/${workflow}`).matchAll(/^\s*(?:- )?uses: (\S+)/gm))
      assert.match(action!, /@[0-9a-f]{40}$/);
  // the workflow with write access neither checks out foreign code nor puts foreign text into a script
  const claWorkflow = readProjectFile('.github/workflows/cla.yml');
  assert.ok(!/head\.(sha|ref)/.test(claWorkflow));
  assert.ok(!/run:.*\$\{\{/.test(claWorkflow));
});

test('the third-party notices cover the list of packages', () => {
  assert.deepEqual(missing(), []);
  const lockfileWith = (license: string, dev = true) => ({
    packages: { '': {}, 'node_modules/new-package': { license, dev } },
  });
  assert.deepEqual(missing(undefined, lockfileWith('MIT')), ['new-package (MIT)']);
  assert.deepEqual(missing(undefined, lockfileWith('MIT', false)), ['new-package (MIT)']);
  const notices = shipped();
  for (const text of ['SIL OPEN FONT LICENSE', 'three.js authors', 'VoidZero', 'Luigi Pinca'])
    assert.ok(notices.includes(text), text);
  assert.ok(!notices.includes('```'));
});

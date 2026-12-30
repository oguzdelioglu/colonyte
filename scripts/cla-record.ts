// Katkı sözleşmesi kayıtları: imza için belge üretir, imzalanan belgeyi legal/registry.json'a işler.
// İmzalı belge depoya GİRMEZ; yalnız SHA-256 özeti yazılır. GitHub'dan yalnız okur (gh CLI).
//   npm run cla:record -- schedule   --pr 12 [--login ad]
//   npm run cla:record -- agreement  --login ad --signed-on 2027-01-31 --method wet-ink --document /yol/imzali.pdf
//   npm run cla:record -- assignment --pr 12 --login ad --head <sha> --rights adaptation,reproduction,distribution,performance,communication --signed-on … --method … --document …
//   npm run cla:record -- hash       --base main --head <sha>     (yerel git'ten bağımsız sağlama)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const root = resolve(import.meta.dirname, '..');
const registryPath = resolve(root, 'legal/registry.json');
const cla = await import(new URL('../.github/scripts/cla.mjs', import.meta.url).href);
const { values: o, positionals } = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries(
    ['pr', 'login', 'head', 'base', 'rights', 'signed-on', 'method', 'document', 'repo'].map((k) => [
      k,
      { type: 'string' as const },
    ]),
  ),
}) as { values: Record<string, string | undefined>; positionals: string[] };

const fail = (m: string): never => {
  console.error(`cla-record: ${m}`);
  process.exit(1);
};
const need = (k: string): string => o[k] || fail(`--${k} is required`);
const run = (cmd: string, args: string[]) =>
  execFileSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 });
const text = (f: string) => readFileSync(resolve(root, f), 'utf8');
const config = JSON.parse(text('legal/config.json'));
const registry = JSON.parse(text('legal/registry.json'));

const repoName = () =>
  o.repo ?? run('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();
const list = (path: string): any[] => JSON.parse(run('gh', ['api', '--paginate', '--slurp', path])).flat();
function pull() {
  const n = Number(need('pr'));
  if (!Number.isInteger(n) || n < 1) fail('--pr must be a number');
  const repo = repoName();
  const pr = JSON.parse(run('gh', ['api', `repos/${repo}/pulls/${n}`]));
  const files = list(`repos/${repo}/pulls/${n}/files?per_page=100`);
  const commits = list(`repos/${repo}/pulls/${n}/commits?per_page=100`);
  if (files.length !== pr.changed_files) fail('GitHub returned an incomplete file list; split the pull request');
  const changes = cla.fromApi(files);
  return { repo, pr, commits, changes, hash: cla.patchHash(changes) as string };
}
/** İmzalı belgenin özeti; belge deponun içindeyse durur. */
function documentHash() {
  const f = realpathSync(resolve(need('document')));
  const rel = relative(realpathSync(root), f);
  if (!rel.startsWith('..') && !isAbsolute(rel)) fail('the signed document is inside the repository; keep it outside');
  return `sha256:${createHash('sha256').update(readFileSync(f)).digest('hex')}`;
}
function common() {
  const left = Object.keys(config.placeholders).filter(
    (p) => text('CLA.md').includes(p) || text('LICENSE').includes(p),
  );
  if (left.length) fail(`fill in the placeholders in LICENSE and CLA.md first: ${left.join(', ')}`);
  const signedOn = need('signed-on');
  const method = need('method');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(signedOn) || Number.isNaN(Date.parse(signedOn)))
    fail('--signed-on must be YYYY-MM-DD');
  if (!cla.METHODS.includes(method)) fail(`--method must be one of: ${cla.METHODS.join(', ')}`);
  return {
    signedOn,
    method,
    documentSha256: documentHash(),
    recordedBy: run('gh', ['api', 'user', '--jq', '.login']).trim(),
  };
}
const save = () => writeFileSync(registryPath, `${JSON.stringify(registry, null, 2)}\n`);

switch (positionals[0]) {
  case 'schedule': {
    const { repo, pr, commits, changes, hash } = pull();
    const who = cla.people(pr, commits);
    const users = who.list.filter((u: any) =>
      o.login ? u.login.toLowerCase() === o.login.toLowerCase() : !cla.allowed(u, config),
    );
    if (!users.length) fail('no contributor needs a Schedule in this pull request');
    for (const user of users)
      console.log(cla.renderSchedule(text('CLA.md'), { repo, pr, user, hash, changes, claVersion: config.claVersion }));
    break;
  }
  case 'agreement': {
    const login = need('login');
    const u = JSON.parse(run('gh', ['api', `users/${encodeURIComponent(login)}`]));
    if (registry.agreements.some((a: any) => a.githubId === u.id && a.claVersion === config.claVersion))
      fail(`${u.login} already has a record for CLA ${config.claVersion}`);
    registry.agreements.push({ login: u.login, githubId: u.id, claVersion: config.claVersion, ...common() });
    save();
    console.log(`Recorded: Framework Agreement ${config.claVersion}, ${u.login}`);
    break;
  }
  case 'assignment': {
    const login = need('login');
    const head = need('head');
    const rights = need('rights')
      .split(',')
      .map((r) => r.trim());
    const c = common();
    const { pr, commits, changes, hash } = pull();
    const user =
      cla.people(pr, commits).list.find((u: any) => u.login.toLowerCase() === login.toLowerCase()) ??
      fail(`${login} is not an author in this pull request`);
    // Kâğıttaki commit ile PR'ın son hâli aynı olmalı: imzadan sonra eklenen değişiklik devredilmiş sayılmaz.
    if (head !== pr.head.sha)
      fail(`the signed commit ${head} is not the current head ${pr.head.sha}; a new Schedule is needed`);
    const bad = rights.filter((r) => !cla.RIGHTS.includes(r));
    if (bad.length) fail(`unknown rights: ${bad.join(', ')}`);
    const schedule = cla.scheduleId(pr.number, user, head);
    if (registry.assignments.some((a: any) => a.schedule === schedule)) fail(`${schedule} is already recorded`);
    registry.assignments.push({
      schedule,
      pr: pr.number,
      login: user.login,
      githubId: user.id,
      headSha: head,
      patchHash: hash,
      files: changes.length,
      rights: cla.RIGHTS.filter((r: string) => rights.includes(r)),
      ...c,
    });
    save();
    console.log(`Recorded: ${schedule}`);
    break;
  }
  case 'hash': {
    const head = need('head');
    const base = run('git', ['merge-base', need('base'), head]).trim();
    const changes = cla.fromGit(run('git', ['diff', '--raw', '-z', '--no-renames', '--no-abbrev', base, head]));
    for (const c of changes) console.log(`${c.op} ${cla.plainPath(c.path)}`);
    console.log(cla.patchHash(changes));
    break;
  }
  default:
    fail('use one of: schedule, agreement, assignment, hash');
}

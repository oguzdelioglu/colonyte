// Records of the contribution agreement: prepares the document to sign, and enters the signed one in legal/registry.json.
// The signed document does NOT enter the repository, only its SHA-256 hash. GitHub is only read (gh CLI).
//   npm run cla:record -- schedule   --pr 12 [--login name]
//   npm run cla:record -- agreement  --login name --signed-on 2027-01-31 --method wet-ink --document /path/signed.pdf
//   npm run cla:record -- assignment --pr 12 --login name --head <sha> --rights adaptation,reproduction,distribution,performance,communication --signed-on … --method … --document …
//   npm run cla:record -- hash       --base main --head <sha>     (check from the local git, independent of GitHub)
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { isAbsolute, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';

const OPTIONS = ['pr', 'login', 'head', 'base', 'rights', 'signed-on', 'method', 'document', 'repo'] as const;
type OptionName = (typeof OPTIONS)[number];

const MAX_OUTPUT_BYTES = 1 << 28;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const root = resolve(import.meta.dirname, '..');
const registryPath = resolve(root, 'legal/registry.json');
const cla = await import(new URL('../.github/scripts/cla.mjs', import.meta.url).href);

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: Object.fromEntries(OPTIONS.map((name) => [name, { type: 'string' as const }])),
}) as { values: Partial<Record<OptionName, string>>; positionals: string[] };

const readText = (path: string) => readFileSync(resolve(root, path), 'utf8');
const config = JSON.parse(readText('legal/config.json'));
const registry = JSON.parse(readText('legal/registry.json'));

function fail(message: string): never {
  console.error(`cla-record: ${message}`);
  process.exit(1);
}

const required = (name: OptionName): string => values[name] || fail(`--${name} is required`);
const isSameLogin = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const runTool = (command: string, args: string[]) =>
  execFileSync(command, args, { cwd: root, encoding: 'utf8', maxBuffer: MAX_OUTPUT_BYTES });
const readGitHub = (path: string) => JSON.parse(runTool('gh', ['api', path]));
const listGitHub = (path: string): any[] => JSON.parse(runTool('gh', ['api', '--paginate', '--slurp', path])).flat();

const saveRegistry = () => writeFileSync(registryPath, `${JSON.stringify(registry, null, 2)}\n`);

const repositoryName = () =>
  values.repo ?? runTool('gh', ['repo', 'view', '--json', 'nameWithOwner', '--jq', '.nameWithOwner']).trim();

/** The pull request named by --pr, with its commits, its changes and their hash. */
function readPullRequest() {
  const number = Number(required('pr'));
  if (!Number.isInteger(number) || number < 1) fail('--pr must be a number');
  const repo = repositoryName();
  const pr = readGitHub(`repos/${repo}/pulls/${number}`);
  const files = listGitHub(`repos/${repo}/pulls/${number}/files?per_page=100`);
  const commits = listGitHub(`repos/${repo}/pulls/${number}/commits?per_page=100`);
  if (files.length !== pr.changed_files) fail('GitHub returned an incomplete file list; split the pull request');
  const changes = cla.fromApi(files);
  return { repo, pr, commits, changes, hash: cla.patchHash(changes) as string };
}

/** Hash of the signed document. Stops when the document lies inside the repository. */
function hashDocument() {
  const path = realpathSync(resolve(required('document')));
  const fromRoot = relative(realpathSync(root), path);
  if (!fromRoot.startsWith('..') && !isAbsolute(fromRoot))
    fail('the signed document is inside the repository; keep it outside');
  return `sha256:${createHash('sha256').update(readFileSync(path)).digest('hex')}`;
}

/** What every record says about its signature. Nothing is recorded while the documents have open placeholders. */
function readSignature() {
  const openPlaceholders = Object.keys(config.placeholders).filter(
    (placeholder) => readText('CLA.md').includes(placeholder) || readText('LICENSE').includes(placeholder),
  );
  if (openPlaceholders.length)
    fail(`fill in the placeholders in LICENSE and CLA.md first: ${openPlaceholders.join(', ')}`);
  const signedOn = required('signed-on');
  const method = required('method');
  if (!DATE.test(signedOn) || Number.isNaN(Date.parse(signedOn))) fail('--signed-on must be YYYY-MM-DD');
  if (!cla.METHODS.includes(method)) fail(`--method must be one of: ${cla.METHODS.join(', ')}`);
  return {
    signedOn,
    method,
    documentSha256: hashDocument(),
    recordedBy: runTool('gh', ['api', 'user', '--jq', '.login']).trim(),
  };
}

// ---- commands ----

/** Prints the document that each contributor of a pull request has to sign. */
function printSchedules() {
  const { repo, pr, commits, changes, hash } = readPullRequest();
  const { login } = values;
  const contributors = cla
    .people(pr, commits)
    .list.filter((user: any) => (login ? isSameLogin(user.login, login) : !cla.allowed(user, config)));
  if (!contributors.length) fail('no contributor needs a Schedule in this pull request');
  const { claVersion } = config;
  for (const user of contributors)
    console.log(cla.renderSchedule(readText('CLA.md'), { repo, pr, user, hash, changes, claVersion }));
}

function recordAgreement() {
  const { claVersion } = config;
  const user = readGitHub(`users/${encodeURIComponent(required('login'))}`);
  if (registry.agreements.some((record: any) => record.githubId === user.id && record.claVersion === claVersion))
    fail(`${user.login} already has a record for CLA ${claVersion}`);
  registry.agreements.push({ login: user.login, githubId: user.id, claVersion, ...readSignature() });
  saveRegistry();
  console.log(`Recorded: Framework Agreement ${claVersion}, ${user.login}`);
}

function recordAssignment() {
  const login = required('login');
  const head = required('head');
  const rights = required('rights')
    .split(',')
    .map((right) => right.trim());
  const signature = readSignature();
  const { pr, commits, changes, hash } = readPullRequest();
  const user =
    cla.people(pr, commits).list.find((candidate: any) => isSameLogin(candidate.login, login)) ??
    fail(`${login} is not an author in this pull request`);
  // The commit on paper has to be the final one: a change added after the signature is not assigned.
  if (head !== pr.head.sha)
    fail(`the signed commit ${head} is not the current head ${pr.head.sha}; a new Schedule is needed`);
  const unknownRights = rights.filter((right) => !cla.RIGHTS.includes(right));
  if (unknownRights.length) fail(`unknown rights: ${unknownRights.join(', ')}`);
  const schedule = cla.scheduleId(pr.number, user, head);
  if (registry.assignments.some((record: any) => record.schedule === schedule)) fail(`${schedule} is already recorded`);
  registry.assignments.push({
    schedule,
    pr: pr.number,
    login: user.login,
    githubId: user.id,
    headSha: head,
    patchHash: hash,
    files: changes.length,
    rights: cla.RIGHTS.filter((right: string) => rights.includes(right)),
    ...signature,
  });
  saveRegistry();
  console.log(`Recorded: ${schedule}`);
}

/** Calculates the hash of the changes from the local git, to compare it with the one on the document. */
function printLocalHash() {
  const head = required('head');
  const base = runTool('git', ['merge-base', required('base'), head]).trim();
  const diff = runTool('git', ['diff', '--raw', '-z', '--no-renames', '--no-abbrev', base, head]);
  const changes = cla.fromGit(diff);
  for (const { op, path } of changes) console.log(`${op} ${cla.plainPath(path)}`);
  console.log(cla.patchHash(changes));
}

const COMMANDS: Record<string, () => void> = {
  schedule: printSchedules,
  agreement: recordAgreement,
  assignment: recordAssignment,
  hash: printLocalHash,
};

const command = COMMANDS[positionals[0] ?? ''];
if (!command) fail(`use one of: ${Object.keys(COMMANDS).join(', ')}`);
command();

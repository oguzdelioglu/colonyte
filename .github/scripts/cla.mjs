// Check of the contribution agreement. No dependencies, only Node.
// This check is NOT A SIGNATURE: it verifies that the owner has recorded a signed document for exactly this change.
// Security: the code of the pull request is never downloaded and never run. The rules and the records are read
// from the default branch; every text from the pull request (title, file name, user name) is untrusted data.
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const RIGHTS = ['adaptation', 'reproduction', 'distribution', 'performance', 'communication'];
export const METHODS = ['wet-ink', 'qualified-esignature'];
export const MARKER = '<!-- colonyte-cla -->';

/** GitHub does not list more than these numbers; an incomplete list never leads to an approval. */
export const MAX_FILES = 3000;
export const MAX_COMMITS = 250;

/** How often a pull request is read again when it changes during the reading. */
const READ_ATTEMPTS = 3;

const API_TIMEOUT_MS = 20_000;
const API_PAGE_SIZE = 100;
const API_MAX_PAGES = 30;

// Limits of the texts that are written to GitHub, in characters.
const MAX_STATUS_LENGTH = 140;
const MAX_COMMENT_LENGTH = 60_000;
const MAX_SUMMARY_LENGTH = 200_000;

// Limits of the lists in the comment.
const MAX_LISTED_FILES = 20;
const MAX_LISTED_COMMITS = 20;
const MAX_LISTED_COAUTHORS = 10;
const MAX_DRAFT_SCHEDULES = 5;
const MAX_FILES_IN_DRAFT = 60;

// ---- untrusted text

/** Control characters, line separators, zero-width characters and marks that change the writing direction. */
const INVISIBLE_CHARACTERS = /[\p{Cc}\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/gu;

const oneLine = (value) =>
  String(value ?? '')
    .replace(INVISIBLE_CHARACTERS, ' ')
    .trim();

/** Puts untrusted text into inline code: formatting, links, HTML and `@mentions` have no effect there. */
export const code = (value, maxLength = 200) => {
  const text = oneLine(value).replaceAll('`', "'").replaceAll('|', '\u2758');
  const shown = text.length > maxLength ? `${text.slice(0, maxLength)}…` : text;
  return `\`${shown || ' '}\``;
};

/** A file name must not mislead in the document: non-ASCII and invisible characters are written as \u escapes. */
export const plainPath = (path) =>
  JSON.stringify(path)
    .slice(1, -1)
    .replace(/[^\x20-\x7e]/g, (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, '0')}`);

// ---- changed files

/** Path pattern: "name" matches exactly, "folder/**" matches everything below the folder. Case is ignored. */
export function matches(pattern, path) {
  const wanted = pattern.toLowerCase();
  const actual = path.toLowerCase();
  if (!wanted.endsWith('/**')) return actual === wanted;
  const folder = wanted.slice(0, -'/**'.length);
  return actual === folder || actual.startsWith(`${folder}/`);
}

export const protectedHits = (changes, patterns) => {
  const paths = [...new Set(changes.map((change) => change.path))];
  return paths.filter((path) => patterns.some((pattern) => matches(pattern, path))).sort();
};

function changesOfApiFile(file) {
  switch (file.status) {
    case 'unchanged':
      return [];
    case 'removed':
      return [{ op: 'D', path: file.filename }];
    case 'renamed':
      return [
        { op: 'D', path: file.previous_filename },
        { op: 'A', path: file.filename, sha: file.sha },
      ];
    case 'added':
    case 'copied':
      return [{ op: 'A', path: file.filename, sha: file.sha }];
    default:
      return [{ op: 'M', path: file.filename, sha: file.sha }];
  }
}

/** The "files" answer of GitHub as a plain list of changes. A rename is a deletion and an addition, a copy an addition. */
export function fromApi(files) {
  return files.flatMap(changesOfApiFile);
}

/** The output of `git diff --raw -z --no-renames --no-abbrev` as the same list. */
export function fromGit(raw) {
  // The fields alternate: description, path, description, path …
  const fields = raw.split('\0');
  const changes = [];
  for (let i = 0; i + 1 < fields.length; i += 2) {
    const description = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) ([AMDT])/.exec(fields[i]);
    if (!description) throw new Error('unexpected git output');
    const [, sha, status] = description;
    const path = fields[i + 1];
    if (status === 'D') changes.push({ op: 'D', path });
    else changes.push({ op: status === 'A' ? 'A' : 'M', path, sha });
  }
  return changes;
}

/** Hash of the change: SHA-256 of JSON lines in byte order. The recipe is in legal/README.md. */
export function patchHash(changes) {
  const lines = changes.map((change) => {
    const fields = [change.op, change.path];
    if (change.sha) fields.push(change.sha);
    return Buffer.from(`${JSON.stringify(fields)}\n`);
  });
  lines.sort(Buffer.compare);
  return `sha256:${createHash('sha256').update(Buffer.concat(lines)).digest('hex')}`;
}

// ---- people

/** The numeric ids decide when both are known, otherwise the names. */
function isSameUser(a, b) {
  if (a.id && b.id) return a.id === b.id;
  return !!a.login && !!b.login && a.login.toLowerCase() === b.login.toLowerCase();
}

/** Who may merge an own change without a signature: the name and (if present) the numeric id must both match. */
export const allowed = (user, config) =>
  config.allow.some(
    (entry) => entry.login.toLowerCase() === user.login?.toLowerCase() && (!entry.id || entry.id === user.id),
  );

/** The author of the pull request and of every commit in it. Authors without an account are listed separately. */
export function people(pr, commits) {
  const list = [{ login: pr.user.login, id: pr.user.id }];
  const unknown = [];
  const coauthors = new Set();
  for (const { sha, author, commit } of commits) {
    if (!author?.login) unknown.push(sha);
    else if (!list.some((user) => isSameUser(user, author))) list.push({ login: author.login, id: author.id });
    for (const [, name] of (commit?.message ?? '').matchAll(/^co-authored-by:\s*([^<\n]+)/gim))
      coauthors.add(oneLine(name));
  }
  return { list, unknown, coauthors: [...coauthors] };
}

// ---- records and decision

const belongsTo = (record, user) => isSameUser({ login: record.login, id: record.githubId }, user);

/** State of the records for one contributor: { ok, state, why } */
export function recordFor(user, { number, headSha, hash, config, registry }) {
  const pending = (why) => ({ ok: false, state: 'pending', why });
  const failure = (why) => ({ ok: false, state: 'failure', why });

  const agreement = registry.agreements.find(
    (record) => belongsTo(record, user) && record.claVersion === config.claVersion && METHODS.includes(record.method),
  );
  const assignments = registry.assignments.filter((record) => record.pr === number && belongsTo(record, user));
  if (!assignments.length)
    return pending(
      agreement
        ? 'no signed Contribution Assignment Schedule is recorded for this pull request'
        : 'no signed Framework Agreement and no signed Contribution Assignment Schedule are recorded',
    );

  const assignment = assignments.find((record) => record.headSha === headSha && record.patchHash === hash);
  if (!assignment)
    return failure(
      'the recorded Schedule belongs to a different state of this pull request (commit or files changed after signing)',
    );

  const missingRights = RIGHTS.filter((right) => !assignment.rights?.includes(right));
  if (missingRights.length) return failure(`the recorded Schedule does not assign: ${missingRights.join(', ')}`);
  if (!METHODS.includes(assignment.method)) return failure('the recorded form of signature is not accepted by CLA.md');
  if (!agreement) return pending(`no signed Framework Agreement (version ${config.claVersion}) is recorded`);
  return { ok: true, state: 'success', why: `Schedule ${assignment.schedule}` };
}

const isTooLarge = (pr, commits) =>
  pr.changed_files > MAX_FILES || pr.commits > MAX_COMMITS || commits.length < Math.min(pr.commits ?? 0, MAX_COMMITS);

function decide(protectedFiles, records) {
  if (protectedFiles.length)
    return { state: 'failure', summary: 'Changes protected files that only maintainers may edit' };
  if (records.some((record) => record.state === 'failure'))
    return { state: 'failure', summary: 'Recorded assignment does not match this commit' };
  if (records.every((record) => record.ok))
    return { state: 'success', summary: 'Signed assignment is on record for this exact commit' };
  return { state: 'pending', summary: 'Waiting for a recorded, signed assignment (see CLA.md)' };
}

/** The decision. state: success | pending | failure */
export function evaluate({ pr, commits, changes, config, registry }) {
  const hash = patchHash(changes);
  const { list, unknown, coauthors } = people(pr, commits);
  const outsiders = list.filter((user) => !allowed(user, config));
  const base = { hash, outsiders, coauthors, unknown, protectedFiles: [], records: [] };
  if (isTooLarge(pr, commits))
    return { ...base, state: 'failure', summary: 'Pull request is too large to check; please split it' };
  if (unknown.length)
    return { ...base, state: 'failure', summary: 'A commit author is not linked to a GitHub account' };
  if (!outsiders.length) return { ...base, state: 'success', summary: 'Maintainer change, no assignment needed' };

  const protectedFiles = protectedHits(changes, config.protected);
  const change = { number: pr.number, headSha: pr.head.sha, hash, config, registry };
  const records = outsiders.map((user) => ({ user, ...recordFor(user, change) }));
  return { ...base, protectedFiles, records, ...decide(protectedFiles, records) };
}

/** A draft Schedule is only offered when nothing else stops the pull request. */
const canDraftSchedules = (result) => !result.protectedFiles.length && !result.unknown.length;

const missingRecords = (result) => result.records.filter((record) => !record.ok);

// ---- Schedule

export const scheduleId = (number, user, sha) => `PR${number}-${user.id ?? user.login}-${sha.slice(0, 8)}`;

/** A code block whose fence is longer than every row of backticks in the text, so the text cannot close it. */
function codeBlock(text) {
  const backtickRuns = [...text.matchAll(/`+/g)].map(([run]) => run.length + 1);
  const fence = '`'.repeat(Math.max(3, ...backtickRuns));
  return `${fence}text\n${text}\n${fence}`;
}

/** Fills in the template of Annex A in CLA.md; CLA.md is the only source of the text. */
export function renderSchedule(claText, { repo, pr, user, hash, changes, claVersion, maxFiles = Infinity }) {
  const template = /<!-- schedule:start -->\n([\s\S]*?)<!-- schedule:end -->/.exec(claText);
  if (!template) throw new Error('CLA.md: schedule template not found');
  const rows = changes.map((change) => `${change.op} ${plainPath(change.path)}`).sort();
  const shown = rows.slice(0, maxFiles);
  if (rows.length > shown.length)
    shown.push(`… and ${rows.length - shown.length} more; the patch hash covers all of them`);
  const values = {
    SCHEDULE_ID: scheduleId(pr.number, user, pr.head.sha),
    CLA_VERSION: claVersion,
    LOGIN: code(user.login),
    GITHUB_ID: String(user.id ?? ''),
    REPOSITORY: code(repo),
    PR_NUMBER: String(pr.number),
    PR_TITLE: code(pr.title),
    HEAD_SHA: pr.head.sha,
    PATCH_HASH: hash,
    FILE_COUNT: String(rows.length),
    FILE_LIST: codeBlock(shown.join('\n')),
  };
  // One single pass: a {{...}} inside the title is not interpreted a second time.
  const filled = template[1].replace(/\{\{([A-Z_]+)\}\}/g, (_, field) => {
    if (!(field in values)) throw new Error(`CLA.md: unknown field ${field}`);
    return values[field];
  });
  return `${filled.trim()}\n`;
}

// ---- comment

const STATE_ICONS = { success: '✅', pending: '⏳', failure: '❌' };

function protectedFilesSection({ protectedFiles }) {
  if (!protectedFiles.length) return [];
  return [
    'These files define the license, the contribution rules or the checks. Please remove them from this pull request and open an issue instead:',
    '',
    ...protectedFiles.slice(0, MAX_LISTED_FILES).map((path) => `- ${code(path)}`),
    '',
  ];
}

function unknownAuthorsSection({ unknown }) {
  if (!unknown.length) return [];
  return [
    'These commits have an author e-mail that is not linked to a GitHub account, so the author cannot be identified. Add the address to your account or rewrite the commits:',
    '',
    ...unknown.slice(0, MAX_LISTED_COMMITS).map((sha) => `- ${code(sha)}`),
    '',
  ];
}

function recordsSection({ records }) {
  if (!records.length) return [];
  return [
    '| Contributor | Record |',
    '|---|---|',
    ...records.map(({ user, ok, why }) => `| ${code(user.login)} | ${ok ? '✅' : '⏳'} ${why} |`),
    '',
  ];
}

function coauthorsSection({ coauthors }) {
  if (!coauthors.length) return [];
  const names = coauthors.slice(0, MAX_LISTED_COAUTHORS).map((name) => code(name, 60));
  return [
    `Named as co-author in commit messages: ${names.join(', ')}. This check cannot verify them. A maintainer must confirm that each person has signed as well, or that the entry is a disclosed AI tool.`,
    '',
  ];
}

function nextStepsSection({ repo, branch }) {
  const link = (file) => `[${file}](https://github.com/${repo}/blob/${branch}/${file})`;
  return [
    `**What happens next.** There is nothing to sign during review. When a maintainer accepts this pull request and confirms the final commit, you sign the Framework Agreement (once) and a Contribution Assignment Schedule (for this pull request) as ${link('CLA.md')} describes: by hand or with a qualified electronic signature. The steps are in ${link('CONTRIBUTING.md')}. Any new commit changes the data below.`,
    '',
    '**Do not post signed documents or personal data here.**',
    '',
  ];
}

function draftSchedulesSection(result, { repo, pr, changes, config, claText }) {
  if (!canDraftSchedules(result)) return [];
  const { claVersion } = config;
  return missingRecords(result)
    .slice(0, MAX_DRAFT_SCHEDULES)
    .flatMap(({ user }) => [
      `<details><summary>Draft Schedule for ${user.login.replace(/[^\w[\]-]/g, '')}</summary>`,
      '',
      renderSchedule(claText, {
        repo,
        pr,
        user,
        hash: result.hash,
        changes,
        claVersion,
        maxFiles: MAX_FILES_IN_DRAFT,
      }),
      '</details>',
      '',
    ]);
}

/** Text of the single comment in the pull request. */
export function renderComment(result, context) {
  const lines = [
    MARKER,
    `### ${STATE_ICONS[result.state]} ${result.summary}`,
    '',
    ...protectedFilesSection(result),
    ...unknownAuthorsSection(result),
    ...recordsSection(result),
    ...coauthorsSection(result),
    `Checked commit ${code(context.pr.head.sha)}, patch hash ${code(result.hash)}.`,
    '',
  ];
  if (result.state !== 'success' && result.outsiders.length)
    lines.push(...nextStepsSection(context), ...draftSchedulesSection(result, context));
  lines.push(
    '<sub>This is an automated record check. It is not a signature, it does not transfer any rights, and it does not confirm that a document is legally valid. Comment <code>/cla recheck</code> to run it again.</sub>',
  );
  const text = lines.join('\n');
  if (text.length <= MAX_COMMENT_LENGTH) return text;
  const withoutDrafts = text.slice(0, text.indexOf('<details>'));
  return `${withoutDrafts}The draft Schedule is too long for a comment; see the job summary of this check.\n`;
}

// ---- GitHub

/** The GitHub API: only for this repository, the token travels only in the header. */
export function github(token, repo, base = 'https://api.github.com') {
  const call = async (method, path, body) => {
    const response = await fetch(`${base}/repos/${repo}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'cla-check',
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`GitHub ${method} ${path}: ${response.status}`);
    return response.json();
  };

  /** All pages of a list. */
  const all = async (path) => {
    const separator = path.includes('?') ? '&' : '?';
    const entries = [];
    for (let page = 1; page <= API_MAX_PAGES; page++) {
      const pageEntries = await call('GET', `${path}${separator}per_page=${API_PAGE_SIZE}&page=${page}`);
      entries.push(...pageEntries);
      if (pageEntries.length < API_PAGE_SIZE) break;
    }
    return entries;
  };

  return { call, all };
}

/** Files and commits of a pull request, or null when a new commit arrived during the reading. */
async function readPullRequest(api, number, pr) {
  const [files, commits] = await Promise.all([api.all(`/pulls/${number}/files`), api.all(`/pulls/${number}/commits`)]);
  if (files.length < Math.min(pr.changed_files, MAX_FILES)) throw new Error('GitHub returned an incomplete file list');
  // Never decide with data from two different commits.
  const now = await api.call('GET', `/pulls/${number}`);
  if (now.head.sha !== pr.head.sha) return null;
  return { changes: fromApi(files), commits };
}

/** Writes the state to exactly the commit that was checked. */
async function writeStatus(api, pr, result, { config, runUrl }) {
  await api.call('POST', `/statuses/${pr.head.sha}`, {
    state: result.state,
    context: config.statusContext,
    description: result.summary.slice(0, MAX_STATUS_LENGTH),
    ...(runUrl ? { target_url: runUrl } : {}),
  });
}

/** Updates the comment of this check, or writes it if there is something to say. */
async function writeComment(api, number, result, body) {
  const comments = await api.all(`/issues/${number}/comments`);
  const existing = comments.find(
    (comment) => comment.user?.login === 'github-actions[bot]' && comment.body?.startsWith(MARKER),
  );
  if (existing) {
    if (existing.body !== body) await api.call('PATCH', `/issues/comments/${existing.id}`, { body });
    return;
  }
  if (result.outsiders.length || result.state !== 'success' || result.coauthors.length)
    await api.call('POST', `/issues/${number}/comments`, { body });
}

/** Writes the result and the full draft Schedules to the job summary. */
function writeSummary(summary, result, { repo, pr, changes, config, claText }) {
  summary(`## Pull request #${pr.number}: ${result.state}\n\n${result.summary}\n\n`);
  if (!canDraftSchedules(result)) return;
  const { claVersion } = config;
  for (const { user } of missingRecords(result)) {
    const schedule = renderSchedule(claText, { repo, pr, user, hash: result.hash, changes, claVersion });
    summary(`${schedule}\n---\n\n`);
  }
}

/** Checks one pull request, writes the state to exactly that commit and updates the single comment. */
export async function check(api, number, options) {
  const { repo, branch, config, registry, claText, summary = () => {}, runUrl } = options;
  for (let attempt = 0; attempt < READ_ATTEMPTS; attempt++) {
    const pr = await api.call('GET', `/pulls/${number}`);
    if (pr.state !== 'open') return null;
    if (pr.base.ref !== branch) {
      summary(`Pull request #${number} does not target the default branch; not checked.\n`);
      return null;
    }
    const content = await readPullRequest(api, number, pr);
    if (!content) continue;

    const { changes, commits } = content;
    const context = { repo, branch, pr, changes, config, claText };
    const result = evaluate({ pr, commits, changes, config, registry });
    const body = renderComment(result, context);
    await writeStatus(api, pr, result, { config, runUrl });
    await writeComment(api, number, result, body);
    writeSummary(summary, result, context);
    return result;
  }
  throw new Error(`pull request #${number} keeps changing; run the check again`);
}

// ---- start

/** Pull requests to check after an event: one number, or 'all' open ones (when the records have changed). */
export function targets(name, event) {
  if (name === 'pull_request_target') return [event.pull_request.number];
  if (name === 'issue_comment') {
    const isRecheck = event.issue.pull_request && /^\/cla recheck\s*$/.test(event.comment.body);
    return isRecheck ? [event.issue.number] : [];
  }
  return 'all';
}

async function main() {
  const {
    GITHUB_TOKEN: token,
    GITHUB_REPOSITORY: repo,
    GITHUB_EVENT_NAME: eventName,
    GITHUB_EVENT_PATH: eventPath,
    GITHUB_STEP_SUMMARY: summaryPath,
    GITHUB_RUN_ID: runId,
  } = process.env;
  if (!token || !repo || !eventName || !eventPath) throw new Error('runs only inside GitHub Actions');
  const event = JSON.parse(readFileSync(eventPath, 'utf8'));
  const root = new URL('../../', import.meta.url);
  const read = (file) => readFileSync(new URL(file, root), 'utf8');
  const api = github(token, repo);
  const options = {
    repo,
    branch: event.repository.default_branch,
    config: JSON.parse(read('legal/config.json')),
    registry: JSON.parse(read('legal/registry.json')),
    claText: read('CLA.md'),
    summary: (text) => {
      if (summaryPath) appendFileSync(summaryPath, text.slice(0, MAX_SUMMARY_LENGTH));
    },
    runUrl: `https://github.com/${repo}/actions/runs/${runId}`,
  };

  const wanted = targets(eventName, event);
  const numbers = wanted === 'all' ? (await api.all('/pulls?state=open')).map((pr) => pr.number) : wanted;
  let failed = false;
  for (const number of numbers) {
    try {
      const result = await check(api, number, options);
      console.log(`#${number}: ${result ? result.state : 'skipped'}`);
    } catch (error) {
      failed = true;
      console.error(`#${number}: ${error.message}`);
    }
  }
  if (failed) process.exitCode = 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

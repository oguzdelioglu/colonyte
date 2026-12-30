// Katkı sözleşmesi denetimi. Bağımlılık yok; yalnız Node.
// Bu denetim İMZA DEĞİLDİR: sahibin, tam bu değişiklik için imzalı belge kaydettiğini doğrular.
// Güvenlik: PR'ın kodu hiç indirilmez ve çalıştırılmaz. Kurallar ve kayıtlar varsayılan daldan okunur;
// PR'dan gelen her metin (başlık, dosya adı, kullanıcı adı) güvenilmez veri sayılır.
import { createHash } from 'node:crypto';
import { appendFileSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

export const RIGHTS = ['adaptation', 'reproduction', 'distribution', 'performance', 'communication'];
export const METHODS = ['wet-ink', 'qualified-esignature'];
export const MARKER = '<!-- colonyte-cla -->';
/** GitHub bu sayıların üstünü listelemez; eksik listeye bakıp onay vermeyiz. */
export const MAX_FILES = 3000,
  MAX_COMMITS = 250;

const oneLine = (s) =>
  String(s ?? '')
    .replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, ' ')
    .trim();
/** Güvenilmez metni satır içi koda koyar: biçim, bağlantı, HTML ve @bahsetme çalışmaz. */
export const code = (s, max = 200) => {
  const t = oneLine(s).replaceAll('`', "'").replaceAll('|', '\u2758');
  return `\`${(t.length > max ? `${t.slice(0, max)}…` : t) || ' '}\``;
};

/** Dosya adı, belgede yanıltıcı görünmesin: ASCII dışı ve görünmez karakterler \u ile yazılır. */
export const plainPath = (p) =>
  JSON.stringify(p)
    .slice(1, -1)
    .replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);

/** Yol deseni: "ad" tam eşleşir, "klasör/**" altındaki her şeyle eşleşir. Büyük/küçük harf ayrılmaz. */
export function matches(pattern, path) {
  const p = pattern.toLowerCase();
  const f = path.toLowerCase();
  return p.endsWith('/**') ? f === p.slice(0, -3) || f.startsWith(p.slice(0, -2)) : f === p;
}
export const protectedHits = (changes, patterns) =>
  [...new Set(changes.map((c) => c.path))].filter((f) => patterns.some((p) => matches(p, f))).sort();

/** GitHub "files" yanıtı → sade değişiklik listesi. Yeniden adlandırma = sil + ekle, kopya = ekle. */
export function fromApi(files) {
  const out = [];
  for (const f of files) {
    if (f.status === 'removed') out.push({ op: 'D', path: f.filename });
    else if (f.status === 'renamed')
      out.push({ op: 'D', path: f.previous_filename }, { op: 'A', path: f.filename, sha: f.sha });
    else if (f.status === 'added' || f.status === 'copied') out.push({ op: 'A', path: f.filename, sha: f.sha });
    else if (f.status !== 'unchanged') out.push({ op: 'M', path: f.filename, sha: f.sha });
  }
  return out;
}
/** `git diff --raw -z --no-renames --no-abbrev` çıktısı → aynı liste. */
export function fromGit(raw) {
  const t = raw.split('\0');
  const out = [];
  for (let i = 0; i + 1 < t.length; i += 2) {
    const m = /^:\d+ \d+ [0-9a-f]+ ([0-9a-f]+) ([AMDT])/.exec(t[i]);
    if (!m) throw new Error('unexpected git output');
    out.push(m[2] === 'D' ? { op: 'D', path: t[i + 1] } : { op: m[2] === 'A' ? 'A' : 'M', path: t[i + 1], sha: m[1] });
  }
  return out;
}
/** Değişikliğin özeti: bayt sırasına dizilmiş JSON satırlarının SHA-256'sı. Tarif: legal/README.md */
export function patchHash(changes) {
  const lines = changes
    .map((c) => Buffer.from(`${JSON.stringify([c.op, c.path, ...(c.sha ? [c.sha] : [])])}\n`))
    .sort(Buffer.compare);
  return `sha256:${createHash('sha256').update(Buffer.concat(lines)).digest('hex')}`;
}

const same = (a, b) =>
  a.id && b.id ? a.id === b.id : !!a.login && !!b.login && a.login.toLowerCase() === b.login.toLowerCase();
/** Kendi değişikliğini imzasız birleştirebilenler: hem ad hem (varsa) sayısal kimlik tutmalı. */
export const allowed = (u, config) =>
  config.allow.some((a) => a.login.toLowerCase() === u.login?.toLowerCase() && (!a.id || a.id === u.id));

/** PR'ı açan ve katkıdaki her commit'in yazarı. Hesaba bağlanamayan yazar ayrıca bildirilir. */
export function people(pr, commits) {
  const list = [{ login: pr.user.login, id: pr.user.id }];
  const unknown = [];
  const coauthors = new Set();
  for (const c of commits) {
    if (!c.author?.login) unknown.push(c.sha);
    else if (!list.some((u) => same(u, c.author))) list.push({ login: c.author.login, id: c.author.id });
    for (const m of (c.commit?.message ?? '').matchAll(/^co-authored-by:\s*([^<\n]+)/gim)) coauthors.add(oneLine(m[1]));
  }
  return { list, unknown, coauthors: [...coauthors] };
}

/** Bir katkıcı için kayıt durumu: { ok, why } */
export function recordFor(u, { number, headSha, hash, config, registry }) {
  const agreement = registry.agreements.find(
    (a) =>
      same({ login: a.login, id: a.githubId }, u) && a.claVersion === config.claVersion && METHODS.includes(a.method),
  );
  const mine = registry.assignments.filter((a) => a.pr === number && same({ login: a.login, id: a.githubId }, u));
  if (!mine.length)
    return {
      ok: false,
      state: 'pending',
      why: agreement
        ? 'no signed Contribution Assignment Schedule is recorded for this pull request'
        : 'no signed Framework Agreement and no signed Contribution Assignment Schedule are recorded',
    };
  const hit = mine.find((a) => a.headSha === headSha && a.patchHash === hash);
  if (!hit)
    return {
      ok: false,
      state: 'failure',
      why: 'the recorded Schedule belongs to a different state of this pull request (commit or files changed after signing)',
    };
  const missing = RIGHTS.filter((r) => !hit.rights?.includes(r));
  if (missing.length)
    return { ok: false, state: 'failure', why: `the recorded Schedule does not assign: ${missing.join(', ')}` };
  if (!METHODS.includes(hit.method))
    return { ok: false, state: 'failure', why: 'the recorded form of signature is not accepted by CLA.md' };
  if (!agreement)
    return {
      ok: false,
      state: 'pending',
      why: `no signed Framework Agreement (version ${config.claVersion}) is recorded`,
    };
  return { ok: true, state: 'success', why: `Schedule ${hit.schedule}` };
}

/** Karar. state: success | pending | failure */
export function evaluate({ pr, commits, changes, config, registry }) {
  const hash = patchHash(changes);
  const who = people(pr, commits);
  const outsiders = who.list.filter((u) => !allowed(u, config));
  const base = { hash, outsiders, coauthors: who.coauthors, unknown: who.unknown, protectedFiles: [], records: [] };
  if (
    pr.changed_files > MAX_FILES ||
    pr.commits > MAX_COMMITS ||
    commits.length < Math.min(pr.commits ?? 0, MAX_COMMITS)
  )
    return { ...base, state: 'failure', summary: 'Pull request is too large to check; please split it' };
  if (who.unknown.length)
    return { ...base, state: 'failure', summary: 'A commit author is not linked to a GitHub account' };
  if (!outsiders.length) return { ...base, state: 'success', summary: 'Maintainer change, no assignment needed' };
  const protectedFiles = protectedHits(changes, config.protected);
  const records = outsiders.map((user) => ({
    user,
    ...recordFor(user, { number: pr.number, headSha: pr.head.sha, hash, config, registry }),
  }));
  const state =
    protectedFiles.length || records.some((r) => r.state === 'failure')
      ? 'failure'
      : records.every((r) => r.ok)
        ? 'success'
        : 'pending';
  const summary = protectedFiles.length
    ? 'Changes protected files that only maintainers may edit'
    : state === 'failure'
      ? 'Recorded assignment does not match this commit'
      : state === 'success'
        ? 'Signed assignment is on record for this exact commit'
        : 'Waiting for a recorded, signed assignment (see CLA.md)';
  return { ...base, protectedFiles, records, state, summary };
}

export const scheduleId = (number, user, sha) => `PR${number}-${user.id ?? user.login}-${sha.slice(0, 8)}`;
/** CLA.md içindeki Ek A şablonunu doldurur; metnin tek kaynağı CLA.md'dir. */
export function renderSchedule(claText, { repo, pr, user, hash, changes, claVersion, maxFiles = Infinity }) {
  const m = /<!-- schedule:start -->\n([\s\S]*?)<!-- schedule:end -->/.exec(claText);
  if (!m) throw new Error('CLA.md: schedule template not found');
  const rows = changes.map((c) => `${c.op} ${plainPath(c.path)}`).sort();
  const shown = rows.slice(0, maxFiles);
  if (rows.length > shown.length)
    shown.push(`… and ${rows.length - shown.length} more; the patch hash covers all of them`);
  const fence = '`'.repeat(Math.max(3, ...[...shown.join('\n').matchAll(/`+/g)].map((x) => x[0].length + 1)));
  const v = {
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
    FILE_LIST: `${fence}text\n${shown.join('\n')}\n${fence}`,
  };
  // Tek geçiş: başlıkta geçen {{...}} ikinci kez yorumlanmaz.
  return `${m[1]
    .replace(/\{\{([A-Z_]+)\}\}/g, (_, k) => {
      if (!(k in v)) throw new Error(`CLA.md: unknown field ${k}`);
      return v[k];
    })
    .trim()}\n`;
}

/** PR'daki tek yorumun metni. */
export function renderComment(r, { repo, branch, pr, changes, config, claText }) {
  const link = (f) => `[${f}](https://github.com/${repo}/blob/${branch}/${f})`;
  const icon = { success: '✅', pending: '⏳', failure: '❌' }[r.state];
  const o = [MARKER, `### ${icon} ${r.summary}`, ''];
  if (r.protectedFiles.length)
    o.push(
      'These files define the license, the contribution rules or the checks. Please remove them from this pull request and open an issue instead:',
      '',
      ...r.protectedFiles.slice(0, 20).map((f) => `- ${code(f)}`),
      '',
    );
  if (r.unknown.length)
    o.push(
      'These commits have an author e-mail that is not linked to a GitHub account, so the author cannot be identified. Add the address to your account or rewrite the commits:',
      '',
      ...r.unknown.slice(0, 20).map((s) => `- ${code(s)}`),
      '',
    );
  if (r.records.length)
    o.push(
      '| Contributor | Record |',
      '|---|---|',
      ...r.records.map((x) => `| ${code(x.user.login)} | ${x.ok ? '✅' : '⏳'} ${x.why} |`),
      '',
    );
  if (r.coauthors.length)
    o.push(
      `Named as co-author in commit messages: ${r.coauthors
        .slice(0, 10)
        .map((c) => code(c, 60))
        .join(
          ', ',
        )}. This check cannot verify them. A maintainer must confirm that each person has signed as well, or that the entry is a disclosed AI tool.`,
      '',
    );
  o.push(`Checked commit ${code(pr.head.sha)}, patch hash ${code(r.hash)}.`, '');
  if (r.state !== 'success' && r.outsiders.length) {
    o.push(
      `**What happens next.** There is nothing to sign during review. When a maintainer accepts this pull request and confirms the final commit, you sign the Framework Agreement (once) and a Contribution Assignment Schedule (for this pull request) as ${link('CLA.md')} describes: by hand or with a qualified electronic signature. The steps are in ${link('CONTRIBUTING.md')}. Any new commit changes the data below.`,
      '',
      '**Do not post signed documents or personal data here.**',
      '',
    );
    if (!r.protectedFiles.length && !r.unknown.length)
      for (const x of r.records.filter((x) => !x.ok).slice(0, 5))
        o.push(
          `<details><summary>Draft Schedule for ${x.user.login.replace(/[^\w[\]-]/g, '')}</summary>`,
          '',
          renderSchedule(claText, {
            repo,
            pr,
            user: x.user,
            hash: r.hash,
            changes,
            claVersion: config.claVersion,
            maxFiles: 60,
          }),
          '</details>',
          '',
        );
  }
  o.push(
    '<sub>This is an automated record check. It is not a signature, it does not transfer any rights, and it does not confirm that a document is legally valid. Comment <code>/cla recheck</code> to run it again.</sub>',
  );
  const text = o.join('\n');
  return text.length > 60000
    ? text.slice(0, text.indexOf('<details>')) +
        `The draft Schedule is too long for a comment; see the job summary of this check.\n`
    : text;
}

/** GitHub API: yalnız bu depo, jeton yalnız başlıkta. */
export function github(token, repo, base = 'https://api.github.com') {
  const call = async (method, path, body) => {
    const r = await fetch(`${base}/repos/${repo}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        accept: 'application/vnd.github+json',
        'x-github-api-version': '2022-11-28',
        'user-agent': 'cla-check',
      },
      body: body && JSON.stringify(body),
      signal: AbortSignal.timeout(20000),
    });
    if (!r.ok) throw new Error(`GitHub ${method} ${path}: ${r.status}`);
    return r.json();
  };
  const all = async (path) => {
    const out = [];
    for (let page = 1; page <= 30; page++) {
      const l = await call('GET', `${path}${path.includes('?') ? '&' : '?'}per_page=100&page=${page}`);
      out.push(...l);
      if (l.length < 100) break;
    }
    return out;
  };
  return { call, all };
}

/** Bir PR'ı denetler, tam o commit'e durum yazar, tek yorumu günceller. */
export async function check(api, number, { repo, branch, config, registry, claText, summary = () => {}, runUrl }) {
  for (let i = 0; i < 3; i++) {
    const pr = await api.call('GET', `/pulls/${number}`);
    if (pr.state !== 'open') return null;
    if (pr.base.ref !== branch) {
      summary(`Pull request #${number} does not target the default branch; not checked.\n`);
      return null;
    }
    const [files, commits] = await Promise.all([
      api.all(`/pulls/${number}/files`),
      api.all(`/pulls/${number}/commits`),
    ]);
    if (files.length < Math.min(pr.changed_files, MAX_FILES))
      throw new Error('GitHub returned an incomplete file list');
    // Okurken yeni commit geldiyse karışık veriyle karar verme.
    if ((await api.call('GET', `/pulls/${number}`)).head.sha !== pr.head.sha) continue;
    const changes = fromApi(files);
    const r = evaluate({ pr, commits, changes, config, registry });
    const body = renderComment(r, { repo, branch, pr, changes, config, claText });
    await api.call('POST', `/statuses/${pr.head.sha}`, {
      state: r.state,
      context: config.statusContext,
      description: r.summary.slice(0, 140),
      ...(runUrl ? { target_url: runUrl } : {}),
    });
    const old = (await api.all(`/issues/${number}/comments`)).find(
      (c) => c.user?.login === 'github-actions[bot]' && c.body?.startsWith(MARKER),
    );
    if (old) {
      if (old.body !== body) await api.call('PATCH', `/issues/comments/${old.id}`, { body });
    } else if (r.outsiders.length || r.state !== 'success' || r.coauthors.length)
      await api.call('POST', `/issues/${number}/comments`, { body });
    summary(`## Pull request #${number}: ${r.state}\n\n${r.summary}\n\n`);
    if (!r.protectedFiles.length && !r.unknown.length)
      for (const x of r.records.filter((x) => !x.ok))
        summary(
          renderSchedule(claText, { repo, pr, user: x.user, hash: r.hash, changes, claVersion: config.claVersion }) +
            '\n---\n\n',
        );
    return r;
  }
  throw new Error(`pull request #${number} keeps changing; run the check again`);
}

/** Olaydan denetlenecek PR'lar: tek numara ya da (kayıt değişince) açık olanların tümü. */
export function targets(name, event) {
  if (name === 'pull_request_target') return [event.pull_request.number];
  if (name === 'issue_comment')
    return event.issue.pull_request && /^\/cla recheck\s*$/.test(event.comment.body) ? [event.issue.number] : [];
  return 'all';
}

async function main() {
  const {
    GITHUB_TOKEN: token,
    GITHUB_REPOSITORY: repo,
    GITHUB_EVENT_NAME: name,
    GITHUB_EVENT_PATH: path,
    GITHUB_STEP_SUMMARY: out,
    GITHUB_RUN_ID: run,
  } = process.env;
  if (!token || !repo || !name || !path) throw new Error('runs only inside GitHub Actions');
  const event = JSON.parse(readFileSync(path, 'utf8'));
  const root = new URL('../../', import.meta.url);
  const read = (f) => readFileSync(new URL(f, root), 'utf8');
  const api = github(token, repo);
  const branch = event.repository.default_branch;
  const opt = {
    repo,
    branch,
    config: JSON.parse(read('legal/config.json')),
    registry: JSON.parse(read('legal/registry.json')),
    claText: read('CLA.md'),
    summary: (s) => {
      if (out) appendFileSync(out, s.slice(0, 200000));
    },
    runUrl: `https://github.com/${repo}/actions/runs/${run}`,
  };
  const t = targets(name, event);
  const list = t === 'all' ? (await api.all('/pulls?state=open')).map((p) => p.number) : t;
  let bad = 0;
  for (const n of list)
    try {
      const r = await check(api, n, opt);
      console.log(`#${n}: ${r ? r.state : 'skipped'}`);
    } catch (e) {
      bad++;
      console.error(`#${n}: ${e.message}`);
    }
  if (bad) process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();

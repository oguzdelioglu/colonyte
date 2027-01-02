// Installs the game on the server or updates it. The build happens here; the server only receives finished files.
//   DEPLOY_HOST=<ssh name> DOMAIN=<domain> node deploy/deploy.ts [directory of a packed version]
//   DEPLOY_DIR=<directory>: for the compose file on the server
//   TRAEFIK=false: starts only the container, without the proxy (to try it before the domain is ready)
//   ROLLBACK=<version>: returns to an older image that is still on the server
// Open games change to the new version within a few seconds, and the bees go on where they were.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const HOST = process.env.DEPLOY_HOST ?? '';
const DOMAIN = process.env.DOMAIN ?? '';
const DIRECTORY = process.env.DEPLOY_DIR ?? '/opt/colonyte';
const TRAEFIK = process.env.TRAEFIK ?? 'true';
/** Images that stay on the server, with the new one. */
const IMAGES_KEPT = 3;
const HEALTH_TIMEOUT_S = 40;
const MAX_OUTPUT_BYTES = 1 << 28;
const BYTES_PER_MB = 1048576;

function fail(...message: string[]): never {
  console.log(...message);
  process.exit(1);
}

/** Runs a program in the repository and returns its output. Ends the deployment if it fails. */
function run(command: string, args: string[], input?: Buffer): Buffer {
  const result = spawnSync(command, args, {
    cwd: ROOT,
    input,
    stdio: [input ? 'pipe' : 'ignore', 'pipe', 'inherit'],
    maxBuffer: MAX_OUTPUT_BYTES,
  });
  if (result.status !== 0) fail(`failed: ${command} (${result.status})`);
  return result.stdout;
}

/** Runs a shell script on the server and prints its output. */
function runOnServer(script: string, input?: Buffer) {
  const output = run('ssh', ['-o', 'BatchMode=yes', HOST, script], input).toString().trim();
  if (output) console.log(output);
}

/** Directory of the packed version: from the command line, or a new one. */
function packedVersion(): string {
  const given = process.argv[2];
  if (given) return resolve(given);
  const output = run(process.execPath, ['scripts/play.ts', 'pack']).toString();
  return output.trim().split('\n').at(-1)!;
}

/** Sends a version to the server and builds its image there. Returns the tag of the image. */
function sendImage(): string {
  const version = packedVersion();
  if (!existsSync(join(version, 'dist/index.html'))) fail('the packed version is incomplete:', version);
  const tag = basename(version);
  const temporary = mkdtempSync(join(tmpdir(), 'colonyte-'));
  try {
    cpSync(version, temporary, { recursive: true });
    cpSync(join(ROOT, 'node_modules/ws'), join(temporary, 'node_modules/ws'), { recursive: true });
    cpSync(join(ROOT, 'deploy/Dockerfile'), join(temporary, 'Dockerfile'));
    const archive = run('tar', ['--no-xattrs', '-czf', '-', '-C', temporary, '.']);
    console.log(`${tag}: sending ${(archive.length / BYTES_PER_MB).toFixed(1)} MB`);
    const buildImage = [
      'set -e',
      'd=$(mktemp -d)',
      `trap 'rm -rf "$d"' EXIT`,
      'tar -xzf - -C "$d"',
      `docker build -q -t colonyte:${tag} "$d" >/dev/null`,
      `docker image inspect colonyte:${tag} --format 'image {{.Size}} bytes'`,
    ];
    runOnServer(buildImage.join('; '), archive);
  } finally {
    rmSync(temporary, { recursive: true, force: true });
  }
  return tag;
}

/** The password of the admin page is made on the server and stays there. A new one: delete the file and deploy again. */
const createAdminPassword = [
  `f=${DIRECTORY}/admin.env`,
  `[ -s $f ] || (umask 077; printf 'ADMIN_PASSWORD=%s\\n' "$(head -c 24 /dev/urandom | base64 | tr '+/' '-_')" > $f)`,
].join('; ');

/**
 * The digests of all logins depend on this secret: without it nobody can sign in to the own account any more. That is why
 * it is made only when there is no file, and never replaced. The values for the providers are added by hand.
 */
const createLoginSecret = [
  `l=${DIRECTORY}/login.env`,
  `[ -s $l ] || (umask 077; printf 'LOGIN_SECRET=%s\\n' "$(head -c 48 /dev/urandom | base64 | tr -d '\\n' | tr '+/' '-_')" > $l)`,
].join('; ');

function sendComposeFile() {
  const prepare = `mkdir -p ${DIRECTORY} /data/colonyte; chown 1000:1000 /data/colonyte`;
  runOnServer(
    `set -e; ${prepare}; ${createAdminPassword}; ${createLoginSecret}; cat > ${DIRECTORY}/compose.yml`,
    run('cat', ['deploy/compose.yml']),
  );
}

/** Starts the image, waits until it is healthy, and then deletes the oldest images. */
function startImage(tag: string) {
  const settings = String.raw`printf 'RELEASE=%s\nDOMAIN=%s\nTRAEFIK=%s\n' '${tag}' '${DOMAIN}' '${TRAEFIK}' > .env`;
  const readStatus = `s=$(docker inspect colonyte --format '{{.State.Health.Status}}')`;
  const start = [
    'set -e',
    `cd ${DIRECTORY}`,
    settings,
    'docker compose up -d --remove-orphans 2>&1 | tail -2',
    `for i in $(seq 1 ${HEALTH_TIMEOUT_S}); do ${readStatus}; [ "$s" = healthy ] && break; sleep 1; done`,
    'echo "status: $s"',
    '[ "$s" = healthy ] || { docker logs --tail 30 colonyte; exit 1; }',
  ];
  const oldTags = `docker images colonyte --format '{{.Tag}}' | sort -r | tail -n +${IMAGES_KEPT + 1}`;
  const deleteOldImages = `${oldTags} | while read t; do docker rmi "colonyte:$t" >/dev/null 2>&1 || true; done`;
  runOnServer(`${start.join('; ')}\n${deleteOldImages}`);
}

if (!HOST || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(DOMAIN)) fail('DEPLOY_HOST and DOMAIN are required');
const tag = process.env.ROLLBACK || sendImage();
sendComposeFile();
startImage(tag);
console.log('installed:', tag);

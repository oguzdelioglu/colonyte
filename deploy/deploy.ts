// Oyunu sunucuya kurar ya da günceller. Derleme burada yapılır; sunucuya yalnız hazır dosyalar gider.
//   DEPLOY_HOST=<ssh adı> DOMAIN=<alan adı> node deploy/deploy.ts [paket dizini]
//   TRAEFIK=false: vekile bağlamadan yalnız kapsayıcıyı açar (alan adı hazır değilken deneme)
//   ROLLBACK=<sürüm>: sunucuda duran eski bir imaja döner
// Açık oyunlar birkaç saniye içinde yeni sürüme geçer, arılar kaldığı yerden sürer.
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const HOST = process.env.DEPLOY_HOST ?? '';
const DOMAIN = process.env.DOMAIN ?? '';
const DIR = process.env.DEPLOY_DIR ?? '/opt/colonyte';
const TRAEFIK = process.env.TRAEFIK ?? 'true';
const KEEP = 3;
if (!HOST || !/^[a-z0-9.-]+\.[a-z]{2,}$/.test(DOMAIN)) {
  console.log('DEPLOY_HOST ve DOMAIN gerekli');
  process.exit(1);
}
const run = (cmd: string, args: string[], input?: Buffer) => {
  const r = spawnSync(cmd, args, {
    cwd: ROOT,
    input,
    stdio: [input ? 'pipe' : 'ignore', 'pipe', 'inherit'],
    maxBuffer: 1 << 28,
  });
  if (r.status !== 0) {
    console.log(`başarısız: ${cmd} (${r.status})`);
    process.exit(1);
  }
  return r.stdout;
};
const ssh = (script: string, input?: Buffer) => {
  const o = run('ssh', ['-o', 'BatchMode=yes', HOST, script], input).toString().trim();
  if (o) console.log(o);
  return o;
};

let tag = process.env.ROLLBACK ?? '';
if (!tag) {
  const pack = process.argv[2]
    ? resolve(process.argv[2])
    : run(process.execPath, ['scripts/play.ts', 'pack']).toString().trim().split('\n').at(-1)!;
  if (!existsSync(join(pack, 'dist/index.html'))) {
    console.log('paket eksik:', pack);
    process.exit(1);
  }
  tag = basename(pack);
  const tmp = mkdtempSync(join(tmpdir(), 'colonyte-'));
  try {
    cpSync(pack, tmp, { recursive: true });
    cpSync(join(ROOT, 'node_modules/ws'), join(tmp, 'node_modules/ws'), { recursive: true });
    cpSync(join(ROOT, 'deploy/Dockerfile'), join(tmp, 'Dockerfile'));
    const tar = run('tar', ['--no-xattrs', '-czf', '-', '-C', tmp, '.']);
    console.log(`${tag}: ${(tar.length / 1048576).toFixed(1)} MB gönderiliyor`);
    ssh(
      `set -e; d=$(mktemp -d); trap 'rm -rf "$d"' EXIT; tar -xzf - -C "$d"; docker build -q -t colonyte:${tag} "$d" >/dev/null; docker image inspect colonyte:${tag} --format 'imaj {{.Size}} bayt'`,
      tar,
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}
ssh(
  `set -e; mkdir -p ${DIR} /data/colonyte; chown 1000:1000 /data/colonyte; cat > ${DIR}/compose.yml`,
  run('cat', ['deploy/compose.yml']),
);
ssh(`set -e; cd ${DIR}; printf 'RELEASE=%s\\nDOMAIN=%s\\nTRAEFIK=%s\\n' '${tag}' '${DOMAIN}' '${TRAEFIK}' > .env; docker compose up -d --remove-orphans 2>&1 | tail -2; for i in $(seq 1 40); do s=$(docker inspect colonyte --format '{{.State.Health.Status}}'); [ "$s" = healthy ] && break; sleep 1; done; echo "durum: $s"; [ "$s" = healthy ] || { docker logs --tail 30 colonyte; exit 1; }
docker images colonyte --format '{{.Tag}}' | sort -r | tail -n +${KEEP + 1} | while read t; do docker rmi "colonyte:$t" >/dev/null 2>&1 || true; done`);
console.log('kuruldu:', tag);

// Other versions of the game than the one in the working tree: the page of an older one, and servers of newer ones.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { preview } from 'vite';
import { SERVER_ORIGIN } from '../../../scripts/stage.ts';

/** Goes away with the process, however that ends. */
export function temporaryDirectory(): string {
  const directory = mkdtempSync(join(tmpdir(), 'colonyte-'));
  process.on('exit', () => rmSync(directory, { recursive: true, force: true }));
  return directory;
}

/** An empty directory for another version. It uses the packages of this one. */
function newDirectory(parent: string, name: string): string {
  const directory = join(parent, name);
  mkdirSync(directory);
  symlinkSync(resolve('node_modules'), join(directory, 'node_modules'));
  return directory;
}

/** Builds the pages of an older commit and serves them in front of the game server of the stage. */
export async function serveOldPage(parent: string, commit: string) {
  const directory = newDirectory(parent, commit);
  const files = execFileSync('git', ['archive', commit], { maxBuffer: 2 ** 30 });
  execFileSync('tar', ['-x', '-C', directory], { input: files });
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build'], { cwd: directory, stdio: 'ignore' });
  const proxy = {
    '/ws': { target: SERVER_ORIGIN.replace('http', 'ws'), ws: true },
    '/api': { target: SERVER_ORIGIN },
  };
  // the system chooses a port that is free
  const pages = await preview({
    configFile: false,
    root: directory,
    logLevel: 'silent',
    preview: { host: '127.0.0.1', port: 0, proxy },
  });
  const { port } = pages.httpServer.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => pages.close() };
}

/** A copy of the server that says it is another version. Returns its directory, for RELEASE of the stage. */
export function copyServer(parent: string, name: string, versions: { PROTOCOL: number; MIN_PROTOCOL: number }): string {
  const directory = newDirectory(parent, name);
  for (const part of ['server', 'shared', 'package.json']) cpSync(part, join(directory, part), { recursive: true });
  const file = join(directory, 'shared/protocol/messages.ts');
  let text = readFileSync(file, 'utf8');
  for (const [constant, value] of Object.entries(versions)) {
    const declaration = new RegExp(`(export const ${constant} = )\\d+;`);
    assert.match(text, declaration);
    text = text.replace(declaration, `$1${value};`);
  }
  writeFileSync(file, text);
  return directory;
}

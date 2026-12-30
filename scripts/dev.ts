// Runs the client (Vite) and the game server together. Ctrl+C ends both.
import { spawn } from 'node:child_process';

const runNode = (args: string[]) => spawn(process.execPath, args, { stdio: 'inherit' });
const children = [runNode(['--watch', 'server/main.ts']), runNode(['node_modules/vite/bin/vite.js'])];
const stopAll = () => {
  for (const child of children) child.kill('SIGTERM');
};
process.on('SIGINT', stopAll);
process.on('SIGTERM', stopAll);
for (const child of children) child.on('exit', stopAll);

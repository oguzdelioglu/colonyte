// İstemci (Vite) ve oyun sunucusunu birlikte çalıştırır. Ctrl+C ikisini de kapatır.
import { spawn } from 'node:child_process';

const run = (args: string[]) => spawn(process.execPath, args, { stdio: 'inherit' });
const kids = [run(['--watch', 'server/main.ts']), run(['node_modules/vite/bin/vite.js'])];
const stop = () => {
  for (const k of kids) k.kill('SIGTERM');
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const k of kids) k.on('exit', stop);

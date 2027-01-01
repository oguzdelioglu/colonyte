import { resolve } from 'node:path';
import { defineConfig } from 'vite';
import { guide } from './scripts/guide.ts';
import { licenses } from './scripts/licenses.ts';

const root = resolve(import.meta.dirname, 'client');
const serverPort = Number(process.env.PORT ?? 8787);

export default defineConfig({
  root,
  publicDir: resolve(root, 'public'),
  plugins: [licenses(), guide()],
  server: {
    port: 5173,
    host: true,
    // A changed file must not reload the tab and throw the player out. New code arrives with a manual reload.
    hmr: false,
    fs: { allow: [import.meta.dirname] },
    proxy: {
      '/ws': { target: `ws://127.0.0.1:${serverPort}`, ws: true },
      '/api': { target: `http://127.0.0.1:${serverPort}`, ws: true },
    },
  },
  worker: { format: 'es' },
  build: {
    outDir: resolve(import.meta.dirname, 'dist'),
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: {
        main: resolve(root, 'index.html'),
        couch: resolve(root, 'couch/index.html'),
        studio: resolve(root, 'studio.html'),
        rehber: resolve(root, 'rehber/index.html'),
        guide: resolve(root, 'guide/index.html'),
        admin: resolve(root, 'admin/index.html'),
      },
    },
  },
});

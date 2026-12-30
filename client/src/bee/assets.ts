// Worker havuzu üzerinden arı modellerini ve dokularını üretir.

import type { BuildOpt } from './anatomy.ts';
import type { BeeModel } from './builder.ts';
import type { Job } from './worker.ts';

type Reply = { id: number; data?: unknown; error?: string };
const pool: { w: Worker; busy: number }[] = [];
const waiting = new Map<number, { ok: (v: any) => void; no: (e: Error) => void }>();
let nextId = 1;
type DistributiveOmit<T, K extends keyof any> = T extends unknown ? Omit<T, K> : never;
function run<T>(job: DistributiveOmit<Job, 'id'>): Promise<T> {
  if (!pool.length) {
    const n = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
    for (let i = 0; i < n; i++) {
      const p = { w: new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }), busy: 0 };
      p.w.onmessage = (e: MessageEvent<Reply>) => {
        p.busy--;
        const r = waiting.get(e.data.id)!;
        waiting.delete(e.data.id);
        if (e.data.error) r.no(new Error(e.data.error));
        else r.ok(e.data.data);
      };
      p.w.onerror = (e) => console.error('worker', e.message);
      pool.push(p);
    }
  }
  const id = nextId++;
  const p = pool.reduce((a, b) => (b.busy < a.busy ? b : a));
  p.busy++;
  return new Promise<T>((ok, no) => {
    waiting.set(id, { ok, no });
    p.w.postMessage({ ...job, id });
  });
}
export const buildModel = (kind: 'bee' | 'hornet' | 'queen', opts: BuildOpt) => run<BeeModel>({ kind, opts });
export const buildWing = (hind: boolean, w: number, h: number, exact = false) =>
  run<Uint8Array>({ kind: 'wing', hind, w, h, exact });
export const buildBump = () => run<Uint8Array[]>({ kind: 'bump' });
export function releaseWorkers() {
  for (const p of pool) p.w.terminate();
  pool.length = 0;
}

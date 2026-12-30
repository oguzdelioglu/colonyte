// Generates the models and textures of the bees in a pool of workers.
import type { BuildOpt } from './anatomy.ts';
import type { BeeModel } from './builder.ts';
import type { Job } from './worker.ts';

type Reply = { id: number; data?: unknown; error?: string };
/** A job without its number, which `run` assigns. */
type JobRequest = Job extends infer AnyJob ? (AnyJob extends Job ? Omit<AnyJob, 'id'> : never) : never;

interface PoolWorker {
  worker: Worker;
  /** unfinished jobs */
  busy: number;
}
interface Waiting {
  resolve: (data: unknown) => void;
  reject: (error: Error) => void;
}

const MIN_WORKERS = 2;
const MAX_WORKERS = 4;
const ASSUMED_CORES = 4;

const pool: PoolWorker[] = [];
const waiting = new Map<number, Waiting>();
let nextId = 1;

function createWorker(): PoolWorker {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  const entry: PoolWorker = { worker, busy: 0 };
  worker.onmessage = (event: MessageEvent<Reply>) => {
    const { id, data, error } = event.data;
    entry.busy--;
    const { resolve, reject } = waiting.get(id)!;
    waiting.delete(id);
    if (error) reject(new Error(error));
    else resolve(data);
  };
  worker.onerror = (event) => console.error('worker', event.message);
  return entry;
}

function startPool() {
  // one core stays free for the page
  const cores = navigator.hardwareConcurrency || ASSUMED_CORES;
  const size = Math.max(MIN_WORKERS, Math.min(MAX_WORKERS, cores - 1));
  for (let i = 0; i < size; i++) pool.push(createWorker());
}

/** Gives a job to the worker with the least work. */
function run<T>(job: JobRequest): Promise<T> {
  if (!pool.length) startPool();
  const id = nextId++;
  const leastBusy = pool.reduce((best, entry) => (entry.busy < best.busy ? entry : best));
  leastBusy.busy++;
  return new Promise<T>((resolve, reject) => {
    waiting.set(id, { resolve: (data) => resolve(data as T), reject });
    leastBusy.worker.postMessage({ ...job, id });
  });
}

export const buildModel = (kind: 'bee' | 'hornet' | 'queen', opts: BuildOpt) => run<BeeModel>({ kind, opts });
export const buildWing = (hind: boolean, w: number, h: number, exact = false) =>
  run<Uint8Array>({ kind: 'wing', hind, w, h, exact });
export const buildBump = () => run<Uint8Array[]>({ kind: 'bump' });

/** Ends the workers; the next job starts new ones. */
export function releaseWorkers() {
  for (const { worker } of pool) worker.terminate();
  pool.length = 0;
}

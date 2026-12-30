// Web worker that generates models and textures, so that the heavy work does not block the page.
import { type BuildOpt, buildBee } from './anatomy.ts';
import type { BeeModel } from './builder.ts';
import { buildHornet } from './hornet.ts';
import { bumpLayers, wingTexture } from './wings.ts';

export type Job =
  | { id: number; kind: 'bee' | 'hornet' | 'queen'; opts: BuildOpt }
  | { id: number; kind: 'wing'; hind: boolean; w: number; h: number; exact: boolean }
  | { id: number; kind: 'bump' };

interface Result {
  data: unknown;
  /** memory that is handed over to the page instead of being copied */
  transfer: ArrayBuffer[];
}

const bufferOf = (array: ArrayBufferView) => array.buffer as ArrayBuffer;

const modelBuffers = ({ mesh, hair }: BeeModel): ArrayBuffer[] =>
  [mesh.pos, mesh.nrm, mesh.uv, mesh.col, mesh.skin, mesh.index, ...(hair ? [hair.a, hair.skin] : [])].map(bufferOf);

function run(job: Job): Result {
  if (job.kind === 'wing') {
    const data = wingTexture(job.hind, job.w, job.h, job.exact);
    return { data, transfer: [bufferOf(data)] };
  }
  if (job.kind === 'bump') {
    const data = bumpLayers();
    return { data, transfer: data.map(bufferOf) };
  }
  const data = job.kind === 'hornet' ? buildHornet(job.opts) : buildBee({ ...job.opts, queen: job.kind === 'queen' });
  return { data, transfer: modelBuffers(data) };
}

self.onmessage = (event: MessageEvent<Job>) => {
  const job = event.data;
  const page = self as unknown as Worker;
  try {
    const { data, transfer } = run(job);
    page.postMessage({ id: job.id, data }, transfer);
  } catch (error) {
    page.postMessage({ id: job.id, error: String((error as Error).stack ?? error) }, []);
  }
};

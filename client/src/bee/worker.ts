// Ağır üretim ana iş parçacığını kilitlemesin diye Web Worker'da yapılır.
import { type BuildOpt, buildBee } from './anatomy.ts';
import type { BeeModel } from './builder.ts';
import { buildHornet } from './hornet.ts';
import { bumpLayers, wingTexture } from './wings.ts';

export type Job =
  | { id: number; kind: 'bee' | 'hornet' | 'queen'; opts: BuildOpt }
  | { id: number; kind: 'wing'; hind: boolean; w: number; h: number; exact: boolean }
  | { id: number; kind: 'bump' };
const buffers = (m: BeeModel): ArrayBuffer[] =>
  [
    m.mesh.pos,
    m.mesh.nrm,
    m.mesh.uv,
    m.mesh.col,
    m.mesh.skin,
    m.mesh.index,
    ...(m.hair ? [m.hair.a, m.hair.skin] : []),
  ].map((a) => a.buffer as ArrayBuffer);

self.onmessage = (e: MessageEvent<Job>) => {
  const j = e.data;
  const post = (self as unknown as Worker).postMessage.bind(self) as (m: unknown, t: Transferable[]) => void;
  try {
    if (j.kind === 'wing') {
      const d = wingTexture(j.hind, j.w, j.h, j.exact);
      post({ id: j.id, data: d }, [d.buffer as ArrayBuffer]);
    } else if (j.kind === 'bump') {
      const d = bumpLayers();
      post(
        { id: j.id, data: d },
        d.map((x) => x.buffer as ArrayBuffer),
      );
    } else {
      const m = j.kind === 'hornet' ? buildHornet(j.opts) : buildBee({ ...j.opts, queen: j.kind === 'queen' });
      post({ id: j.id, data: m }, buffers(m));
    }
  } catch (err) {
    post({ id: j.id, error: String((err as Error).stack ?? err) }, []);
  }
};

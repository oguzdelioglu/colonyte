// Bütün arıları tek veri dokusundan çizen çizici. LOD başına gövde tek örneklenmiş çağrıdır.
import {
  drawMesh,
  gl,
  type Mesh,
  mesh,
  Program,
  stats,
  texture,
  textureArray,
  type UniVal,
  updateTexture,
} from '../engine/gl.ts';
import { type BeeModel, HAIR_STRIDE } from './builder.ts';
import { ROW, type Skeleton } from './rig.ts';
import { BODY_F, BODY_V, DEPTH_F, DEPTH_V, HAIR_F, HAIR_V, WING_F, WING_V } from './shaders.ts';

interface BodyLod {
  m: Mesh;
  solid: number;
  rows: WebGLBuffer;
}
interface HairSet {
  m5: Mesh;
  m2: Mesh;
  count: number;
}
export interface Species {
  sk: Skeleton;
  lods: BodyLod[];
  hair: HairSet | null;
  mat: Float32Array;
  bump: Float32Array;
  wing: WebGLTexture;
  wingPos: Float32Array;
  pollenMat: number;
  wingTint: [number, number, number];
  wingK: [number, number, number];
  fur: [number, number, number];
}
export interface Draw {
  row: number;
  sp: number;
  lod: number;
  hairs: number;
  hairW: number;
  wings: number;
  side: number;
  dist: number;
  shadow: boolean /** kamera göreli konum */;
  x?: number;
  y?: number;
  z?: number /** 1'den küçükse saydam çizilir */;
  alpha?: number;
}

const dynBuf = (bytes: number) => {
  const b = gl.createBuffer()!;
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, b);
  gl.bufferData(gl.ARRAY_BUFFER, bytes, gl.DYNAMIC_DRAW);
  return b;
};
function strip(seg: number) {
  const a: number[] = [];
  const ix: number[] = [];
  for (let i = 0; i <= seg; i++) a.push(i / seg, -1, 0, i / seg, 1, 0);
  for (let i = 0; i < seg; i++) {
    const k = i * 2;
    ix.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  return { a: new Float32Array(a), ix };
}

export class BeeRenderer {
  max: number;
  data: Float32Array;
  tex: WebGLTexture;
  species: Species[] = [];
  draws: Draw[] = [];
  private body: Program;
  private hair: Program;
  private wing: Program;
  private depth: Program;
  private bump: WebGLTexture;
  private wingMesh: Mesh;
  private wingLow: Mesh;
  private wingRows: WebGLBuffer;
  private wingMax = 4096;
  private rowArr = new Int32Array(1024);
  private wingArr: Int32Array;
  private hi = 0;
  constructor(max: number, bump: Uint8Array[], golden = false, lowq = false) {
    this.max = max;
    const D = (golden ? '#define GOLDEN\n' : '') + (lowq ? '#define NOBUMP\n' : '');
    this.body = new Program('bee-body', BODY_V, BODY_F, D);
    this.hair = new Program('bee-hair', HAIR_V, HAIR_F, D);
    this.wing = new Program('bee-wing', WING_V, WING_F, D);
    this.depth = new Program('bee-depth', DEPTH_V, DEPTH_F);
    this.data = new Float32Array(ROW.width * 4 * max);
    this.tex = texture(ROW.width, max, null, { fmt: gl.RGBA32F, filter: 'nearest' });
    this.bump = textureArray(256, 256, bump, { filter: 'mip', wrap: 'repeat' });
    this.wingRows = dynBuf(this.wingMax * 16);
    this.wingArr = new Int32Array(this.wingMax * 4);
    const grid = (X: number, Y: number) => {
      const uv: number[] = [];
      const ix: number[] = [];
      for (let j = 0; j <= Y; j++) for (let i = 0; i <= X; i++) uv.push(i / X, 1 - j / Y);
      for (let j = 0; j < Y; j++)
        for (let i = 0; i < X; i++) {
          const a = i + (X + 1) * j;
          const b = a + X + 1;
          ix.push(a, b, a + 1, b, b + 1, a + 1);
        }
      return mesh(
        {
          2: { data: new Float32Array(uv), size: 2 },
          7: { data: this.wingRows, size: 4, type: gl.INT, int: true, div: 1 },
        },
        ix,
      );
    };
    this.wingMesh = grid(64, 28);
    this.wingLow = grid(14, 7);
  }
  addSpecies(
    models: BeeModel[],
    wings: Uint8Array[],
    wingSize: [number, number],
    pollenMat: number,
    wingTint: [number, number, number],
    wingK: [number, number, number] = [1, 1, 1],
    fur: [number, number, number] = [0.2, 0.115, 0.04],
  ) {
    const top = models[0]!;
    const lods = models.map((b): BodyLod => {
      const rows = dynBuf(this.max * 4);
      const m = b.mesh;
      return {
        rows,
        solid: m.solid,
        m: mesh(
          {
            0: { data: m.pos, size: 3 },
            1: { data: m.nrm, size: 3, norm: true, stride: 8 },
            2: { data: m.uv, size: 2 },
            3: { data: m.col, size: 3, norm: true, stride: 8 },
            4: { data: m.skin, size: 4, int: true },
            7: { data: rows, size: 1, type: gl.INT, int: true, div: 1 },
          },
          m.index,
        ),
      };
    });
    let hair: HairSet | null = null;
    const h = models.find((m) => m.hair)?.hair;
    if (h) {
      const st = HAIR_STRIDE * 4;
      const src = mesh({ 1: { data: h.a, size: 3, stride: st, div: 1 } }).bufs[1]!;
      const sk = mesh({ 1: { data: h.skin, size: 4, int: true, div: 1 } }).bufs[1]!;
      const mk = (seg: number) => {
        const s = strip(seg);
        return mesh(
          {
            0: { data: s.a, size: 3 },
            ...Object.fromEntries(
              [
                [1, 3, 0],
                [2, 3, 12],
                [3, 3, 24],
                [4, 3, 36],
                [5, 3, 48],
                [6, 4, 60],
              ].map(([l, n, o]) => [l, { data: src, size: n!, stride: st, offset: o!, div: 1, type: gl.FLOAT }]),
            ),
            8: { data: sk, size: 4, int: true, div: 1, type: gl.UNSIGNED_BYTE },
          },
          s.ix,
        );
      };
      hair = { m5: mk(5), m2: mk(2), count: h.count };
    }
    const mat = new Float32Array(48);
    const bump = new Float32Array(24);
    top.materials.forEach((m, i) => {
      mat.set(m.slice(0, 4), i * 4);
      bump.set(m.slice(4, 6), i * 2);
    });
    this.species.push({
      sk: top.sk,
      lods,
      hair,
      mat,
      bump,
      wing: textureArray(wingSize[0], wingSize[1], wings, { filter: 'mip' }),
      wingPos: new Float32Array(top.sk.wings.flatMap((w) => w.pos)),
      pollenMat,
      wingTint,
      wingK,
      fur,
    });
    return this.species.length - 1;
  }
  begin() {
    this.draws.length = 0;
    this.hi = 0;
  }
  submit(d: Draw) {
    this.draws.push(d);
    if (d.row >= this.hi) this.hi = d.row + 1;
  }
  upload() {
    if (this.hi)
      updateTexture(this.tex, 0, 0, ROW.width, this.hi, this.data.subarray(0, this.hi * ROW.width * 4), gl.RGBA32F);
  }
  /** Verilen tür ve LOD'daki satırları tampona yazar, sayıyı döndürür. */
  private group(sp: number, lod: number, cull?: { x: number; y: number; z: number; r: number; min: number }) {
    let n = 0;
    for (const d of this.draws) {
      if (d.sp !== sp) continue;
      if (cull) {
        if (
          !d.shadow ||
          Math.max(d.lod, Math.min(cull.min, this.species[sp]!.lods.length - 1)) !== lod ||
          Math.hypot((d.x ?? 0) - cull.x, (d.y ?? 0) - cull.y, (d.z ?? 0) - cull.z) > cull.r
        )
          continue;
      } else if (d.lod !== lod || (d.alpha ?? 1) < 1) continue;
      this.rowArr[n++] = d.row;
    }
    if (n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, this.species[sp]!.lods[lod]!.rows);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rowArr, 0, n);
    }
    return n;
  }
  /** cull: gölge kademesinin kamera göreli merkezi ve yarıçapı; min: gölgede kullanılacak en ayrıntılı LOD. */
  drawDepth(light: ArrayLike<number>, cull = { x: 0, y: 0, z: 0, r: 1e9, min: 0 }) {
    this.depth.set({ uBees: this.tex, uLight: light });
    this.species.forEach((s, sp) =>
      s.lods.forEach((l, i) => {
        const n = this.group(sp, i, cull);
        if (!n) return;
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.FRONT);
        drawMesh(l.m, n, 0, l.solid);
        gl.disable(gl.CULL_FACE);
        drawMesh(l.m, n, l.solid, l.m.n - l.solid);
      }),
    );
  }
  drawBodies(u: Record<string, UniVal>) {
    this.body.set({ ...u, uBees: this.tex, uBumpTex: this.bump });
    this.species.forEach((s, sp) =>
      s.lods.forEach((l, i) => {
        const n = this.group(sp, i);
        if (!n) return;
        this.body.set({
          uMat: s.mat,
          uBump: s.bump,
          uDouble: 0,
          uPollenMat: s.pollenMat,
          uFur: [...s.fur, [0, 0, 0.35, 0.8][i] ?? 0],
        });
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        drawMesh(l.m, n, 0, l.solid);
        this.body.set({ uDouble: 1 });
        gl.disable(gl.CULL_FACE);
        drawMesh(l.m, n, l.solid, l.m.n - l.solid);
      }),
    );
  }
  drawHairs(u: Record<string, UniVal>) {
    gl.disable(gl.CULL_FACE);
    this.hair.set({ ...u, uBees: this.tex });
    for (const d of this.draws) {
      const h = this.species[d.sp]!.hair;
      if (!h || d.hairs < 8 || (d.alpha ?? 1) < 1) continue;
      this.hair.set({ uRow: d.row, uHairW: d.hairW });
      const n = Math.min(h.count, d.hairs);
      drawMesh(n > 14000 ? h.m5 : h.m2, n);
    }
  }
  /** Görüş hattına giren arılar bütün cisimlerden sonra sabit saydamlıkla çizilir. Önce yalnız derinlik: iç yüzeyler görünmez. */
  drawFaded(u: Record<string, UniVal>) {
    const ds = this.draws.filter((d) => (d.alpha ?? 1) < 1).sort((a, b) => b.dist - a.dist);
    if (!ds.length) return;
    gl.blendFunc(gl.CONSTANT_ALPHA, gl.ONE_MINUS_CONSTANT_ALPHA);
    gl.depthMask(true);
    for (const d of ds) {
      const s = this.species[d.sp]!;
      const l = s.lods[d.lod]!;
      this.rowArr[0] = d.row;
      gl.bindBuffer(gl.ARRAY_BUFFER, l.rows);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.rowArr, 0, 1);
      this.body.set({
        ...u,
        uBees: this.tex,
        uBumpTex: this.bump,
        uMat: s.mat,
        uBump: s.bump,
        uPollenMat: s.pollenMat,
        uFur: [...s.fur, [0, 0, 0.35, 0.8][d.lod] ?? 0],
      });
      const skin = () => {
        this.body.set({ uDouble: 0 });
        gl.enable(gl.CULL_FACE);
        gl.cullFace(gl.BACK);
        drawMesh(l.m, 1, 0, l.solid);
        this.body.set({ uDouble: 1 });
        gl.disable(gl.CULL_FACE);
        drawMesh(l.m, 1, l.solid, l.m.n - l.solid);
      };
      gl.disable(gl.BLEND);
      gl.colorMask(false, false, false, false);
      skin();
      gl.colorMask(true, true, true, true);
      gl.enable(gl.BLEND);
      gl.blendColor(0, 0, 0, d.alpha!);
      skin();
      if (s.hair && d.hairs >= 8) {
        this.hair.set({ ...u, uBees: this.tex, uRow: d.row, uHairW: d.hairW });
        const n = Math.min(s.hair.count, d.hairs);
        drawMesh(n > 14000 ? s.hair.m5 : s.hair.m2, n);
      }
    }
    gl.disable(gl.BLEND);
  }
  /** Saydam kanatlar uzaktan yakına; karşılıklı kanatlar kameranın tarafına göre sıralanır. */
  drawWings(u: Record<string, UniVal>, jitter = 0) {
    const ds = this.draws.filter((d) => d.wings > 0).sort((a, b) => b.dist - a.dist);
    if (!ds.length) return;
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.depthMask(false);
    gl.disable(gl.CULL_FACE);
    this.wing.set({ ...u, uBees: this.tex, uJit: jitter });
    let i = 0;
    let big = true;
    const flush = (sp: number, n: number) => {
      const s = this.species[sp]!;
      this.wing.set({ uWing: s.wing, uWingPos: s.wingPos, uWingTint: s.wingTint, uWingK: s.wingK });
      gl.bindBuffer(gl.ARRAY_BUFFER, this.wingRows);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.wingArr, 0, n * 4);
      drawMesh(big ? this.wingMesh : this.wingLow, n);
    };
    while (i < ds.length) {
      const sp = ds[i]!.sp;
      big = ds[i]!.lod < 2;
      let n = 0;
      for (; i < ds.length && ds[i]!.sp === sp && ds[i]!.lod < 2 === big && n + ds[i]!.wings * 4 <= this.wingMax; i++) {
        const d = ds[i]!;
        const order = d.side < 0 ? [2, 3, 0, 1] : [0, 1, 2, 3];
        for (const w of order)
          for (let k = 0; k < d.wings; k++) {
            this.wingArr.set([d.row, w, k, d.wings], n * 4);
            n++;
          }
      }
      flush(sp, n);
    }
    gl.depthMask(true);
    gl.disable(gl.BLEND);
  }
  /** Programları önceden derler, ilk karede takılmayı önler. */
  warm() {
    for (const p of [this.body, this.hair, this.wing, this.depth]) p.use();
    void stats;
  }
}

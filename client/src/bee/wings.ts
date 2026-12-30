// Kanat ve kabartı dokuları. Damar çizimleri orijinaldeki wingTex ile aynıdır; sol ve sağ kanat aynı dokuyu paylaşır.

import { fbm, h3 } from '../engine/geo.ts';
import { clamp, smooth as sst } from '../engine/math.ts';

type Pt = readonly [number, number];
type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
const canvas2d = (w: number, h: number): Ctx => {
  if (typeof OffscreenCanvas !== 'undefined')
    return new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c.getContext('2d', { willReadFrequently: true })!;
};

export function wingTexture(hind: boolean, w = 2048, h = 1024, exact = false): Uint8Array {
  const x = canvas2d(w, h);
  const k = w / 2048;
  x.fillStyle = '#000';
  x.fillRect(0, 0, w, h);
  const S = (p: Pt) => [p[0] * w, p[1] * h] as const;
  const curve = (ps: readonly Pt[]) => {
    const q = ps.map(S);
    x.moveTo(q[0]![0], q[0]![1]);
    for (let i = 0; i < q.length - 1; i++) {
      const p0 = q[Math.max(0, i - 1)]!;
      const p1 = q[i]!;
      const p2 = q[i + 1]!;
      const p3 = q[Math.min(q.length - 1, i + 2)]!;
      x.bezierCurveTo(
        p1[0] + (p2[0] - p0[0]) / 6,
        p1[1] + (p2[1] - p0[1]) / 6,
        p2[0] - (p3[0] - p1[0]) / 6,
        p2[1] - (p3[1] - p1[1]) / 6,
        p2[0],
        p2[1],
      );
    }
  };
  const out: Pt[] = hind
    ? [
        [0.01, 0.3],
        [0.15, 0.17],
        [0.4, 0.1],
        [0.7, 0.13],
        [0.92, 0.27],
        [0.985, 0.45],
        [0.93, 0.66],
        [0.76, 0.84],
        [0.52, 0.9],
        [0.36, 0.8],
        [0.22, 0.72],
        [0.08, 0.55],
        [0.01, 0.36],
        [0.01, 0.3],
      ]
    : [
        [0.005, 0.33],
        [0.12, 0.24],
        [0.35, 0.15],
        [0.6, 0.085],
        [0.8, 0.09],
        [0.93, 0.17],
        [0.988, 0.32],
        [0.985, 0.5],
        [0.93, 0.68],
        [0.82, 0.83],
        [0.68, 0.905],
        [0.55, 0.86],
        [0.4, 0.72],
        [0.22, 0.56],
        [0.08, 0.45],
        [0.005, 0.38],
        [0.005, 0.33],
      ];
  x.fillStyle = '#00f';
  x.beginPath();
  curve(out);
  x.fill();
  x.globalCompositeOperation = 'lighter';
  x.strokeStyle = '#f00';
  x.lineCap = 'round';
  x.lineJoin = 'round';
  const V = (lw: number, ...ls: Pt[][]) => {
    x.lineWidth = lw * k;
    ls.forEach((l) => {
      x.beginPath();
      curve(l);
      x.stroke();
    });
  };
  if (!hind) {
    V(17, [
      [0.005, 0.345],
      [0.12, 0.255],
      [0.35, 0.165],
      [0.6, 0.1],
      [0.7, 0.092],
    ]);
    V(10, [
      [0.7, 0.092],
      [0.8, 0.098],
      [0.88, 0.135],
    ]);
    V(12, [
      [0.02, 0.37],
      [0.15, 0.3],
      [0.36, 0.205],
      [0.56, 0.135],
      [0.64, 0.105],
    ]);
    V(26, [
      [0.6, 0.112],
      [0.665, 0.105],
    ]);
    V(
      8,
      [
        [0.6, 0.13],
        [0.64, 0.2],
        [0.74, 0.225],
        [0.86, 0.19],
        [0.9, 0.15],
      ],
      [
        [0.3, 0.235],
        [0.345, 0.34],
        [0.44, 0.375],
      ],
      [
        [0.44, 0.375],
        [0.47, 0.27],
        [0.5, 0.165],
      ],
      [
        [0.46, 0.3],
        [0.55, 0.285],
        [0.635, 0.205],
      ],
      [
        [0.55, 0.285],
        [0.565, 0.4],
      ],
      [
        [0.44, 0.375],
        [0.565, 0.4],
        [0.66, 0.415],
        [0.755, 0.4],
      ],
      [
        [0.66, 0.415],
        [0.675, 0.31],
        [0.7, 0.222],
      ],
      [
        [0.755, 0.4],
        [0.8, 0.32],
        [0.825, 0.21],
      ],
      [
        [0.03, 0.375],
        [0.17, 0.385],
        [0.32, 0.44],
        [0.42, 0.5],
      ],
      [
        [0.345, 0.34],
        [0.335, 0.45],
      ],
      [
        [0.42, 0.5],
        [0.44, 0.375],
      ],
      [
        [0.42, 0.5],
        [0.5, 0.6],
        [0.585, 0.615],
      ],
      [
        [0.585, 0.615],
        [0.6, 0.5],
        [0.61, 0.41],
      ],
      [
        [0.03, 0.385],
        [0.16, 0.45],
        [0.3, 0.57],
        [0.42, 0.68],
      ],
      [
        [0.42, 0.5],
        [0.4, 0.6],
        [0.375, 0.635],
      ],
    );
    V(
      5,
      [
        [0.755, 0.4],
        [0.85, 0.45],
        [0.93, 0.52],
      ],
      [
        [0.585, 0.615],
        [0.68, 0.7],
        [0.75, 0.8],
      ],
      [
        [0.5, 0.6],
        [0.52, 0.72],
        [0.55, 0.83],
      ],
      [
        [0.7, 0.41],
        [0.72, 0.55],
        [0.8, 0.66],
      ],
    );
  } else {
    V(13, [
      [0.01, 0.32],
      [0.15, 0.185],
      [0.4, 0.118],
      [0.55, 0.115],
    ]);
    V(
      8,
      [
        [0.02, 0.34],
        [0.2, 0.26],
        [0.42, 0.22],
        [0.62, 0.27],
        [0.8, 0.36],
      ],
      [
        [0.02, 0.36],
        [0.18, 0.42],
        [0.36, 0.47],
        [0.55, 0.55],
        [0.7, 0.68],
      ],
      [
        [0.42, 0.22],
        [0.4, 0.34],
        [0.36, 0.47],
      ],
      [
        [0.03, 0.38],
        [0.16, 0.55],
        [0.3, 0.7],
      ],
    );
    V(
      5,
      [
        [0.62, 0.27],
        [0.76, 0.27],
        [0.9, 0.33],
      ],
      [
        [0.36, 0.47],
        [0.42, 0.64],
        [0.48, 0.8],
      ],
    );
  }
  V(4, out);
  const id = x.getImageData(0, 0, w, h);
  const d = id.data;
  if (exact) {
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const o = (j * w + i) * 4;
        if (d[o + 2]! > 0) d[o + 1] = clamp(fbm(i / 170, j / 120, hind ? 3 : 1) * 1.05) * 255;
      }
  } else {
    // Zar gürültüsü alçak frekanslıdır: 1/8 çözünürlükte hesaplanıp ara değerlenir (64 kat az iş).
    const s = 8;
    const W = Math.ceil(w / s) + 2;
    const H = Math.ceil(h / s) + 2;
    const g = new Float32Array(W * H);
    for (let j = 0; j < H; j++)
      for (let i = 0; i < W; i++) g[j * W + i] = fbm((i * s) / k / 170, (j * s) / k / 120, hind ? 3 : 1);
    for (let j = 0; j < h; j++) {
      const J = Math.floor(j / s);
      const fj = j / s - J;
      for (let i = 0; i < w; i++) {
        const o = (j * w + i) * 4;
        if (d[o + 2]! > 0) {
          const I = Math.floor(i / s);
          const fi = i / s - I;
          const q = J * W + I;
          d[o + 1] =
            clamp(
              ((g[q]! * (1 - fi) + g[q + 1]! * fi) * (1 - fj) + (g[q + W]! * (1 - fi) + g[q + W + 1]! * fi) * fj) *
                1.05,
            ) * 255;
        }
      }
    }
  }
  return new Uint8Array(d.buffer.slice(0));
}

/** İki katman: 0 çukurlu kitin, 1 petek göz. Satırlar orijinaldeki Y çevirmesine uyar. */
export function bumpLayers(n = 256): Uint8Array[] {
  const make = (fn: (u: number, v: number) => number) => {
    const d = new Uint8Array(n * n * 4);
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const v = Math.round(clamp(fn(i / n, j / n)) * 255);
        const o = ((n - 1 - j) * n + i) * 4;
        d[o] = d[o + 1] = d[o + 2] = v;
        d[o + 3] = 255;
      }
    return d;
  };
  const pit = make((u, v) => {
    let m = 1;
    const s = 22;
    const i = Math.floor(u * s);
    const j = Math.floor(v * s);
    for (let a = -1; a < 2; a++)
      for (let b = -1; b < 2; b++) {
        const I = (i + a + s) % s;
        const J = (j + b + s) % s;
        const px = i + a + h3(I, J, 1);
        const py = j + b + h3(I, J, 2);
        m = Math.min(m, Math.hypot(u * s - px, v * s - py));
      }
    return sst(0.05, 0.5, m);
  });
  const hex = make((u, v) => {
    const s = 8;
    const r = Math.sqrt(3);
    let best = 9;
    for (let k = 0; k < 2; k++) {
      const X = u * s + (k ? 0.5 : 0);
      const Y = v * s + (k ? 0.5 : 0);
      const a = X - Math.round(X);
      const b = (Y - Math.round(Y)) * r * 0.58;
      best = Math.min(best, Math.hypot(a, b));
    }
    return 1 - sst(0.1, 0.52, best);
  });
  return [pit, hex];
}

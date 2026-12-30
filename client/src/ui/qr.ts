// Karekod üreticisi: bayt kipi, M düzeyi hata düzeltme, 1-10. sürümler (213 bayta kadar). Davet bağlantısı için yeterlidir.
const ECC = [10, 16, 26, 18, 24, 16, 18, 22, 22, 26];
const BLOCKS = [1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const raw = (v: number) => {
  let n = (16 * v + 128) * v + 64;
  if (v >= 2) {
    const a = Math.floor(v / 7) + 2;
    n -= (25 * a - 10) * a - 55;
    if (v >= 7) n -= 36;
  }
  return n >> 3;
};
const mul = (x: number, y: number) => {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
};
const divisor = (n: number) => {
  const r = new Array<number>(n).fill(0);
  r[n - 1] = 1;
  let root = 1;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      r[j] = mul(r[j]!, root);
      if (j + 1 < n) r[j]! ^= r[j + 1]!;
    }
    root = mul(root, 2);
  }
  return r;
};
const remainder = (d: number[], div: number[]) => {
  const r = div.map(() => 0);
  for (const b of d) {
    const f = b ^ r.shift()!;
    r.push(0);
    div.forEach((c, i) => {
      r[i]! ^= mul(c, f);
    });
  }
  return r;
};

/** Koyu modüller true. Sığmazsa null. */
export function qr(text: string): boolean[][] | null {
  const bytes = [...new TextEncoder().encode(text)];
  let v = 1;
  for (; v <= 10; v++) if (bytes.length + (v > 9 ? 3 : 2) <= raw(v) - ECC[v - 1]! * BLOCKS[v - 1]!) break;
  if (v > 10) return null;
  const cap = raw(v) - ECC[v - 1]! * BLOCKS[v - 1]!;
  const bits: number[] = [];
  const put = (x: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) bits.push((x >>> i) & 1);
  };
  put(4, 4);
  put(bytes.length, v > 9 ? 16 : 8);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, cap * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data: number[] = [];
  for (let i = 0; i < bits.length; i += 8) data.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let p = 0xec; data.length < cap; p ^= 0xfd) data.push(p);
  // bloklara böl, hata düzeltme ekle, harmanla
  const nb = BLOCKS[v - 1]!;
  const ne = ECC[v - 1]!;
  const total = raw(v);
  const short = nb - (total % nb);
  const len = Math.floor(total / nb);
  const div = divisor(ne);
  const blocks: number[][] = [];
  for (let i = 0, k = 0; i < nb; i++) {
    const d = data.slice(k, k + len - ne + (i < short ? 0 : 1));
    k += d.length;
    const e = remainder(d, div);
    if (i < short) d.push(-1);
    blocks.push([...d, ...e]);
  }
  const code: number[] = [];
  for (let i = 0; i < blocks[0]!.length; i++) for (const b of blocks) if (b[i]! >= 0) code.push(b[i]!);
  // değişmez desenler
  const N = v * 4 + 17;
  const m = Array.from({ length: N }, () => new Array<boolean>(N).fill(false));
  const fix = Array.from({ length: N }, () => new Array<boolean>(N).fill(false));
  const set = (x: number, y: number, on: boolean) => {
    if (x >= 0 && y >= 0 && x < N && y < N) {
      m[y]![x] = on;
      fix[y]![x] = true;
    }
  };
  for (let i = 0; i < N; i++) {
    set(6, i, i % 2 === 0);
    set(i, 6, i % 2 === 0);
  }
  for (const [cx, cy] of [
    [3, 3],
    [N - 4, 3],
    [3, N - 4],
  ] as const)
    for (let y = -4; y <= 4; y++)
      for (let x = -4; x <= 4; x++) {
        const d = Math.max(Math.abs(x), Math.abs(y));
        set(cx + x, cy + y, d !== 2 && d !== 4);
      }
  if (v > 1) {
    const n = Math.floor(v / 7) + 2;
    const step = Math.ceil((v * 4 + 4) / (n * 2 - 2)) * 2;
    const P = [6];
    for (let p = N - 7; P.length < n; p -= step) P.splice(1, 0, p);
    P.forEach((x, i) =>
      P.forEach((y, j) => {
        if ((i === 0 && j === 0) || (i === 0 && j === n - 1) || (i === n - 1 && j === 0)) return;
        for (let b = -2; b <= 2; b++)
          for (let a = -2; a <= 2; a++) set(x + a, y + b, Math.max(Math.abs(a), Math.abs(b)) !== 1);
      }),
    );
  }
  if (v >= 7) {
    let r = v;
    for (let i = 0; i < 12; i++) r = (r << 1) ^ ((r >>> 11) * 0x1f25);
    const b = (v << 12) | r;
    for (let i = 0; i < 18; i++) {
      const on = ((b >>> i) & 1) === 1;
      const a = N - 11 + (i % 3);
      const c = Math.floor(i / 3);
      set(a, c, on);
      set(c, a, on);
    }
  }
  const format = (mask: number) => {
    let r = mask;
    for (let i = 0; i < 10; i++) r = (r << 1) ^ ((r >>> 9) * 0x537);
    const b = ((mask << 10) | r) ^ 0x5412;
    const on = (i: number) => ((b >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, on(i));
    set(8, 7, on(6));
    set(8, 8, on(7));
    set(7, 8, on(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, on(i));
    for (let i = 0; i < 8; i++) set(N - 1 - i, 8, on(i));
    for (let i = 8; i < 15; i++) set(8, N - 15 + i, on(i));
    set(8, N - 8, true);
  };
  format(0);
  let k = 0;
  for (let right = N - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let q = 0; q < N; q++)
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? N - 1 - q : q;
        if (!fix[y]![x] && k < code.length * 8) {
          m[y]![x] = ((code[k >>> 3]! >>> (7 - (k & 7))) & 1) === 1;
          k++;
        }
      }
  }
  // en az karışan maske
  const MASK: ((x: number, y: number) => boolean)[] = [
    (x, y) => (x + y) % 2 === 0,
    (_x, y) => y % 2 === 0,
    (x) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
    (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
    (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
  ];
  const flip = (f: (x: number, y: number) => boolean) => {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!fix[y]![x] && f(x, y)) m[y]![x] = !m[y]![x];
  };
  const cost = () => {
    let s = 0;
    let dark = 0;
    for (let a = 0; a < N; a++)
      for (const at of [(i: number) => m[a]![i]!, (i: number) => m[i]![a]!]) {
        let run = 0;
        let last: boolean | null = null;
        let str = '';
        for (let i = 0; i < N; i++) {
          const c = at(i);
          str += c ? '1' : '0';
          if (c === last) {
            run++;
            if (run === 5) s += 3;
            else if (run > 5) s++;
          } else {
            run = 1;
            last = c;
          }
        }
        for (const p of ['10111010000', '00001011101'])
          for (let i = str.indexOf(p); i >= 0; i = str.indexOf(p, i + 1)) s += 40;
      }
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const c = m[y]![x]!;
        if (c) dark++;
        if (x && y && c === m[y]![x - 1] && c === m[y - 1]![x] && c === m[y - 1]![x - 1]) s += 3;
      }
    return s + Math.floor(Math.abs((dark * 20) / (N * N) - 10)) * 10;
  };
  let best = 0;
  let bs = Infinity;
  for (let i = 0; i < 8; i++) {
    flip(MASK[i]!);
    format(i);
    const s = cost();
    if (s < bs) {
      bs = s;
      best = i;
    }
    flip(MASK[i]!);
  }
  flip(MASK[best]!);
  format(best);
  return m;
}
/** Sessiz kenarlıyla birlikte tek yollu SVG. */
export function qrSvg(text: string): string {
  const m = qr(text);
  if (!m) return '';
  const n = m.length + 6;
  let d = '';
  m.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      if (!row[x]) continue;
      let w = 1;
      while (row[x + w]) w++;
      d += `M${x + 3} ${y + 3}h${w}v1h-${w}z`;
      x += w;
    }
  });
  return `<svg viewBox="0 0 ${n} ${n}" shape-rendering="crispEdges" role="img" aria-label="QR"><rect width="${n}" height="${n}" fill="#fff4d9"/><path d="${d}" fill="#171007"/></svg>`;
}

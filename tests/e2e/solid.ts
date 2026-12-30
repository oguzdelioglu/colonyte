// Görünen yüzey = çarpılan yüzey denetimi. Her cismin çevresinden (ve oyukların içinden) bakılır; ekrandaki derinlik,
// ortak çarpışma yüzeyine atılan ışınla karşılaştırılır. Görünmez duvar, içinden geçilen cisim ve kaymış yüzey böyle bulunur.
// node tests/e2e/solid.ts [tür ...]   AYRINTI=1: en kötü noktaları da yazar
import { collectErrors, launch } from '../../scripts/browser.ts';
import { offsetFor, stage } from '../../scripts/stage.ts';

const only = process.argv.slice(2);
const LIMIT = 0.12; // bir türde kaba uyuşmazlık payı bunu aşarsa hata
setTimeout(() => {
  console.log('SÜRE AŞILDI');
  process.exit(2);
}, 100000).unref();
const [S, b] = await Promise.all([stage({ TIME_OFFSET: String(offsetFor(1.3, 0.42)) }), launch()]);
let bad = 0;
try {
  const p = await b.newPage({ viewport: { width: 384, height: 240 } });
  const errs = collectErrors(p);
  await p.goto(`${S.url}/?auto=Deneme&manual&q=${process.env.Q ?? 'high'}`);
  await p.waitForFunction('window.ready===true&&game.joined&&game.net.self', undefined, { timeout: 30000 });
  const rows = await p.evaluate(async (only) => {
    const G = (window as any).game;
    const W = G.world;
    const sc = G.scene;
    const url = (s: string) => /* vite */ import(/* @vite-ignore */ s);
    const { Program, fullscreen, target, gl } = await url('/src/engine/gl.ts');
    for (const k of ['grass', 'foliage', 'motes', 'critters', 'water'])
      for (const m of ['draw', 'opaque', 'transparent', 'shadow']) if (sc[k][m]) sc[k][m] = () => {};
    G.crew.opaque = G.crew.transparent = G.crew.shadow = () => {};
    for (const k of ['draw', 'shadow']) sc.flowers[k] = () => {};
    const dp = new Program(
      'olcum',
      `out vec2 u;void main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);u=p*.5+.5;gl_Position=vec4(p,0.,1.);}`,
      `in vec2 u;out vec4 o;uniform sampler2D uD;uniform vec2 uP;void main(){float z=texture(uD,u).r;float d=2.*uP.x*uP.y/(uP.y+uP.x-(z*2.-1.)*(uP.y-uP.x));d=clamp(d/6000.,0.,.9999999);vec3 e=fract(d*vec3(1.,255.,65025.));e-=e.yzz*vec3(1./255.,1./255.,0.);o=vec4(e,1.);}`,
    );
    const w = 384;
    const h = 240;
    const out = target(w, h, { fmt: gl.RGBA8, filter: 'nearest' });
    const px = new Uint8Array(w * h * 4);
    const cam = G.cam.cam;
    const inside = { v: 0 };
    let P = [0, 0, 0];
    let F = [0, 0, -1];
    G.cam.update = () => {
      cam.pos.set(P[0], P[1], P[2]);
      cam.fwd.set(F[0], F[1], F[2]);
      cam.up.set(0, Math.abs(F[1]!) > 0.98 ? 0 : 1, Math.abs(F[1]!) > 0.98 ? 1 : 0);
      cam.fov = 0.9;
      cam.near = 0.08;
      cam.aperture = 0;
    };
    void inside;
    const hit = () => ({
      d: 1e9,
      nx: 0,
      ny: 1,
      nz: 0,
      prim: -1,
      tag: 0,
      ref: -1,
      copy(o: any) {
        this.d = o.d;
        this.nx = o.nx;
        this.ny = o.ny;
        this.nz = o.nz;
        this.prim = o.prim;
        this.tag = o.tag;
        this.ref = o.ref;
        return this;
      },
    });
    const H = hit();
    const ray = (dx: number, dy: number, dz: number, max: number) => {
      let t = 0;
      for (let i = 0; i < 400 && t < max; i++) {
        W.nearest(P[0]! + dx * t, P[1]! + dy * t, P[2]! + dz * t, H, 1);
        if (H.d < 0.012) return t;
        t += Math.max(0.01, Math.min(H.d * 0.85, 6));
      }
      return 1e9;
    };
    interface Row {
      type: string;
      views: number;
      n: number;
      gross: number;
      err: number[];
      worst: { e: number; at: number[]; to: number[]; vis: number; phy: number; what: string }[];
    }
    const R = new Map<string, Row>();
    const look = (type: string, pos: number[], to: number[], maxD: number) => {
      P = pos;
      W.nearest(P[0], P[1], P[2], H, 1);
      if (H.d < 0.6) return;
      const l = Math.hypot(to[0]! - P[0]!, to[1]! - P[1]!, to[2]! - P[2]!);
      F = [(to[0]! - P[0]!) / l, (to[1]! - P[1]!) / l, (to[2]! - P[2]!) / l];
      const v = G.pred.view;
      const keep = [v.x, v.y, v.z];
      v.x = P[0];
      v.y = P[1];
      v.z = P[2];
      G.pred.ready = false;
      G.frame(0.0001);
      v.x = keep[0];
      v.y = keep[1];
      v.z = keep[2];
      dp.set({ uD: G.pipe.hdr.depth, uP: [cam.near, cam.far] });
      fullscreen(dp, out);
      gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      const r = cam.rays();
      const dirAt = (i: number, j: number) => {
        const x = ((i + 0.5) / w) * 2 - 1;
        const y = ((j + 0.5) / h) * 2 - 1;
        const d = [r[0] * x + r[3] * y + r[6], r[1] * x + r[4] * y + r[7], r[2] * x + r[5] * y + r[8]];
        const q = Math.hypot(d[0]!, d[1]!, d[2]!);
        return [d[0]! / q, d[1]! / q, d[2]! / q, q];
      };
      let row = R.get(type);
      if (!row) R.set(type, (row = { type, views: 0, n: 0, gross: 0, err: [], worst: [] }));
      row.views++;
      for (let gy = 1; gy < 15; gy++)
        for (let gx = 1; gx < 23; gx++) {
          const i = Math.round((gx / 23) * w);
          const j = Math.round((gy / 15) * h);
          const vis = (a: number, c: number) => {
            const k = (c * w + a) * 4;
            const z = (px[k]! / 255 + px[k + 1]! / 255 / 255 + px[k + 2]! / 255 / 65025) * 6000;
            return z * dirAt(a, c)[3]!;
          };
          const d = dirAt(i, j);
          const ph = ray(d[0]!, d[1]!, d[2]!, maxD * 1.6);
          const prim = H.prim;
          const tag = H.tag;
          const vv = vis(i, j);
          if (Math.min(ph, vv) > maxD) continue;
          let edge = false;
          for (const [a, c] of [
            [4, 0],
            [-4, 0],
            [0, 4],
            [0, -4],
          ] as const) {
            const e = dirAt(i + a, j + c);
            if (
              Math.abs(ray(e[0]!, e[1]!, e[2]!, maxD * 1.6) - ph) > 1.2 + ph * 0.05 ||
              Math.abs(vis(i + a, j + c) - vv) > 1.2 + vv * 0.05
            ) {
              edge = true;
              break;
            }
          }
          if (edge) continue;
          const e = vv - ph;
          W.nearest(P[0]! + d[0]! * vv, P[1]! + d[1]! * vv, P[2]! + d[2]! * vv, H, 1);
          const er = Math.abs(e) > 9 ? Math.abs(e) : Math.min(Math.abs(e), Math.abs(H.d));
          row.n++;
          row.err.push(er);
          if (er > 0.7 + ph * 0.004) {
            row.gross++;
            row.worst.push({
              e: Math.sign(e) * er,
              at: P.map((q) => +q.toFixed(1)),
              to: [
                P[0]! + d[0]! * Math.min(ph, vv),
                P[1]! + d[1]! * Math.min(ph, vv),
                P[2]! + d[2]! * Math.min(ph, vv),
              ].map((q) => +q.toFixed(1)),
              vis: +vv.toFixed(1),
              phy: +Math.min(ph, 9999).toFixed(1),
              what: prim < 0 ? 'zemin' : (W.prims[prim].draw?.type ?? `tag${tag}`),
            });
          }
        }
    };
    // eleme denetimi: aynı bakış bütün parçalarla yeniden çizilir; görüntü değişiyorsa bir cisim yanlışlıkla gizlenmiştir
    const hidden: { n: number; at: number[]; to: number[]; px: number }[] = [];
    const sel = sc.props.select.bind(sc.props);
    const depthNow = () => {
      dp.set({ uD: G.pipe.hdr.depth, uP: [cam.near, cam.far] });
      fullscreen(dp, out);
      gl.bindFramebuffer(gl.FRAMEBUFFER, out.fbo);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, px);
      return px.slice();
    };
    let culls = 0;
    const cull = (pos: number[], to: number[]) => {
      P = pos;
      const l = Math.hypot(to[0]! - P[0]!, to[1]! - P[1]!, to[2]! - P[2]!);
      F = [(to[0]! - P[0]!) / l, (to[1]! - P[1]!) / l, (to[2]! - P[2]!) / l];
      const v = G.pred.view;
      const keep = [v.x, v.y, v.z];
      const go = () => {
        v.x = P[0];
        v.y = P[1];
        v.z = P[2];
        G.pred.ready = false;
        G.frame(0.0001);
        v.x = keep[0];
        v.y = keep[1];
        v.z = keep[2];
      };
      go();
      const a = depthNow();
      sc.props.select = (c: any, i: number) => {
        sel(c, i);
        sc.props.vis = sc.props.chunks;
        return false;
      };
      go();
      const b2 = depthNow();
      sc.props.select = sel;
      let n = 0;
      for (let i = 0; i < a.length; i += 4) {
        const z = (q: Uint8Array) => (q[i]! / 255 + q[i + 1]! / 65025 + q[i + 2]! / 16581375) * 6000;
        const d = Math.abs(z(a) - z(b2));
        if (d > 1 + z(b2) * 0.02) n++;
      }
      culls++;
      if (n > 60) hidden.push({ n: culls, at: P.map((q) => +q.toFixed(1)), to: to.map((q) => +q.toFixed(1)), px: n });
    };
    const by = new Map<string, any[]>();
    for (const q of W.prims) {
      const t = q.draw?.type;
      if (!t || t === 'flower' || t === 'oak' || t === 'nest' || t === 'comb' || t === 'paper' || t === 'pedicel')
        continue;
      (by.get(t) ?? by.set(t, []).get(t)!).push(q);
    }
    for (const [t, l] of by) {
      if (only.length && !only.includes(t)) continue;
      const step = Math.max(1, Math.floor(l.length / 14));
      for (let k = 0; k < l.length; k += step) {
        const q = l[k];
        const c = [(q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.z0 + q.z1) / 2];
        const s = Math.hypot(q.x1 - q.x0, q.y1 - q.y0, q.z1 - q.z0) / 2;
        if (t === 'tree') {
          const T = W.trees[q.ref - 100];
          const H0 = 60;
          for (let a = 0; a < 3; a++)
            for (const y of [10, H0])
              look(
                t,
                [T.x + Math.cos(a * 2.1 + k) * (T.r + 70), T.y + y + 8, T.z + Math.sin(a * 2.1 + k) * (T.r + 70)],
                [T.x, T.y + y, T.z],
                160,
              );
          continue;
        }
        for (const [a, el] of [
          [0.4, 0.35],
          [1.9, 0.25],
          [3.5, 0.4],
          [5, 0.2],
          [2.7, 1.2],
          [1, -0.35],
        ] as const)
          look(
            t,
            [
              c[0]! + Math.cos(a) * Math.cos(el) * s * 2.3,
              c[1]! + Math.sin(el) * s * 2.3,
              c[2]! + Math.sin(a) * Math.cos(el) * s * 2.3,
            ],
            c,
            s * 3.6,
          );
      }
    }
    const some = (t: string) => !only.length || only.includes(t);
    const g = (o: number) => W.gate(o) as number[];
    if (some('kovan')) {
      for (const [o, x, y] of [
        [-34, 0, 0],
        [-26, 1, 1],
        [-20, 0, -1.5],
        [-12, 1, 0],
        [-6, 0, 1],
        [-62, 9, 4],
        [-80, -9, -6],
        [-62, -10, 20],
        [-50, 26, 10],
      ] as const) {
        const q = g(o);
        for (const to of [
          [0, 0, 200],
          [0, 0, -200],
          [60, 10, 40],
          [-60, -20, 40],
          [0, -80, 60],
          [50, 60, -60],
        ] as const)
          look('kovan', [q[0]! + x, q[1]! + y, q[2]!], [q[0]! + x + to[0], q[1]! + y + to[1], q[2]! + to[2]], 120);
      }
    }
    if (some('kovan ağzı'))
      for (const [a, el, D] of [
        [0, 0, 26],
        [0.6, 0.1, 24],
        [-0.6, 0.2, 24],
        [0, 0.7, 24],
        [0.9, 0.3, 40],
        [-0.9, 0, 40],
        [0, -0.4, 34],
        [0, 0, 60],
      ] as const) {
        const q = g(0);
        look(
          'kovan ağzı',
          [q[0]! + Math.sin(a) * D, q[1]! + Math.sin(el) * D, q[2]! + Math.cos(a) * D],
          [q[0]!, q[1]! - 1, q[2]!],
          90,
        );
      }
    if (some('yuva')) {
      const N = W.prims.find((q: any) => q.draw?.type === 'nest');
      const cx = (N.x0 + N.x1) / 2;
      const cz = (N.z0 + N.z1) / 2;
      const cy = W.nestY;
      const ax = [-0.955, 0.02, 0.296];
      for (const [t, y] of [
        [60, 0],
        [40, 4],
        [20, -6],
        [-10, 14],
        [-34, 1],
        [10, 12],
      ] as const)
        for (const to of [
          [200, 0, 0],
          [-200, 0, 0],
          [0, 60, 40],
          [0, -60, 40],
          [0, -40, -60],
          [0, 60, -40],
        ] as const) {
          const q = [cx + ax[0]! * t, cy + ax[1]! * t + y, cz + ax[2]! * t];
          look(
            'yuva',
            q,
            [q[0]! + ax[0]! * to[0] - ax[2]! * to[2], q[1]! + to[1], q[2]! + ax[2]! * to[0] + ax[0]! * to[2]],
            130,
          );
        }
      for (let a = 0; a < 6; a++)
        look('yuva dışı', [cx + Math.cos(a) * 130, cy + 30, cz + Math.sin(a) * 130], [cx, cy, cz], 190);
    }
    if (some('zemin'))
      for (let k = 0; k < 40; k++) {
        const a = k * 2.4;
        const r = 150 + k * 42;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        look('zemin', [x, W.height(x, z) + 22, z], [x + 40, W.height(x + 40, z) - 4, z], 90);
      }
    if (some('gizli')) {
      for (const [o, x, y] of [
        [-34, 0, 0],
        [-20, 0, -1.5],
        [-8, 0, 0],
        [-62, 9, 4],
        [-85, -9, -6],
        [-62, -10, 20],
        [4, 0, 0],
        [20, 6, 2],
        [60, -20, 10],
      ] as const) {
        const q = g(o);
        for (let a = 0; a < 8; a++)
          cull(
            [q[0]! + x, q[1]! + y, q[2]!],
            [q[0]! + x + Math.sin(a * 0.785) * 90, q[1]! + y + (a % 3) * 25 - 25, q[2]! + Math.cos(a * 0.785) * 90],
          );
      }
      const N = W.prims.find((q: any) => q.draw?.type === 'nest');
      const c = [(N.x0 + N.x1) / 2, W.nestY, (N.z0 + N.z1) / 2];
      for (const t of [55, 20, -30, 80, 160])
        for (let a = 0; a < 6; a++) {
          const q = [c[0]! - 0.955 * t, c[1]! + 0.02 * t, c[2]! + 0.296 * t];
          cull(q, [q[0]! + Math.cos(a * 1.047) * 90, q[1]! + (a % 2) * 30 - 15, q[2]! + Math.sin(a * 1.047) * 90]);
        }
      for (let k = 0; k < 24; k++) {
        const a = k * 2.4;
        const r = 200 + k * 70;
        const x = Math.cos(a) * r;
        const z = Math.sin(a) * r;
        cull(
          [x, W.height(x, z) + 30 + (k % 4) * 45, z],
          [x + Math.cos(a * 3) * 90, W.height(x, z) + 30, z + Math.sin(a * 3) * 90],
        );
      }
    }
    if (hidden.length)
      R.set('gizlenen', {
        type: 'gizlenen',
        views: culls,
        n: culls,
        gross: culls,
        err: [0],
        worst: hidden.map((q) => ({ e: q.px, at: q.at, to: q.to, vis: q.px, phy: 0, what: 'eleme' })),
      });
    else if (culls) R.set('gizlenen', { type: 'gizlenen', views: culls, n: culls, gross: 0, err: [0], worst: [] });
    return [...R.values()].map((r) => {
      r.err.sort((x, y) => x - y);
      const q = (f: number) => +(r.err[Math.floor(f * (r.err.length - 1))] ?? 0).toFixed(2);
      r.worst.sort((x, y) => Math.abs(y.e) - Math.abs(x.e));
      return {
        type: r.type,
        views: r.views,
        n: r.n,
        p50: q(0.5),
        p90: q(0.9),
        gross: r.n ? r.gross / r.n : 0,
        worst: r.worst.filter((_, i) => i % Math.max(1, Math.floor(r.worst.length / 5)) === 0).slice(0, 5),
      };
    });
  }, only);
  console.log('tür'.padEnd(13), 'bakış', ' nokta', ' ortanca', ' %90', ' kaba uyuşmazlık');
  for (const r of rows.sort((a, c) => c.gross - a.gross)) {
    const f = r.gross > LIMIT;
    if (f) bad++;
    console.log(
      `${f ? '✘' : '✔'} ${r.type.padEnd(11)} ${String(r.views).padStart(5)} ${String(r.n).padStart(6)} ${String(r.p50).padStart(8)} ${String(r.p90).padStart(5)}   %${(r.gross * 100).toFixed(1)}`,
    );
    if (process.env.AYRINTI || f)
      for (const q of r.worst)
        console.log(
          `     ${q.e > 0 ? 'görünmez engel' : 'içinden geçilir'} ${q.what}: görünen ${q.vis}, çarpılan ${q.phy}  kamera ${q.at.join(',')} → ${q.to.join(',')}`,
        );
  }
  if (errs.length) {
    console.log('KONSOL', errs.slice(0, 4).join('\n'));
    bad++;
  }
} finally {
  await b.close();
  await S.close();
}
console.log(bad ? `\n${bad} TÜRDE SORUN` : '\nHEPSİ GEÇTİ');
process.exit(bad ? 1 : 0);

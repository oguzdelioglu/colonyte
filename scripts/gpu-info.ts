import { launch, collectErrors } from './browser.ts';
const b = await launch();
const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const errs = collectErrors(p);
await p.goto('file://' + process.cwd() + '/ari-saf-webgl.html#capture');
await p.waitForFunction('window.ready===true', undefined, { timeout: 60000 });
const info = await p.evaluate(() => {
  const gl = document.createElement('canvas').getContext('webgl2')!;
  const d = gl.getExtension('WEBGL_debug_renderer_info')!;
  const o: Record<string, unknown> = {
    renderer: gl.getParameter(d.UNMASKED_RENDERER_WEBGL),
    exts: gl.getSupportedExtensions()!.filter((x) => /float|timer|multi_draw|clip|aniso/.test(x)),
  };
  const w = window as any;
  const c = document.getElementById('c') as HTMLCanvasElement,
    g = c.getContext('webgl2')!;
  const px = new Uint8Array(4);
  for (const N of [1, 3, 8]) {
    w.beeDraw(0, N, 0.016);
    g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    const t = performance.now();
    for (let i = 0; i < 12; i++) {
      w.beeDraw(i * 0.05, N, 0.016);
      g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    }
    o['ms N=' + N] = ((performance.now() - t) / 12).toFixed(2);
  }
  return o;
});
console.log(info, errs);
await p.evaluate(() => (window as any).beeDraw(0, 32, 0.016));
await p.screenshot({ path: '.shots/orijinal.png' });
await b.close();

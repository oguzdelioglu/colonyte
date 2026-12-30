// Açılış: motor, arı modelleri, dünya ve sunucu bağlantısı paralel hazırlanır.
import { checkPrograms, initGL, stats } from './engine/gl.ts';
import { detectQuality } from './engine/quality.ts';
import { Crew } from './bee/crew.ts';
import { World } from '../../shared/world.ts';
import { Net } from './net/net.ts';
import { GameClient } from './game/game.ts';
import { PROTOCOL } from '../../shared/protocol.ts';

const q = new URLSearchParams(location.search), canvas = document.getElementById('c') as HTMLCanvasElement, load = document.getElementById('load')!;
async function boot() {
  const t0 = performance.now(); if (!initGL(canvas)) { load.textContent = 'Bu tarayıcı WebGL 2 desteklemiyor.'; return; }
  const quality = detectQuality(q.get('q')), net = new Net(Number(q.get('lag') ?? 0)), url = `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`; net.connect(url);
  const world = new World(), crew = await Crew.load(quality, (d, n) => { load.textContent = `Kovan uyanıyor… %${Math.round((d / n) * 100)}`; }), game = new GameClient(canvas, quality, crew, world, net);
  if (q.has('day')) game.scene.force.day = Number(q.get('day')); if (q.has('season')) game.scene.force.season = Number(q.get('season'));
  net.listen('welcome', (m) => { if (m.protocol !== PROTOCOL || m.digest !== world.digest) { load.hidden = false; load.textContent = 'Sürüm farklı; sayfa yenilenmeli.'; return; } game.start(); load.hidden = true; });
  const join = () => net.send({ t: 'join', name: q.get('auto') ?? 'Misafir', kind: Number(q.get('kind') ?? 0) }); if (net.open) join(); else net.listen('open', join);
  let last = performance.now(); const manual = q.has('manual'), loop = (now: number) => { const dt = Math.min(0.1, (now - last) / 1000); last = now; if (!manual) { game.frame(dt); if (game.gov.tick(dt * 1000)) void 0; } requestAnimationFrame(loop); }; requestAnimationFrame(loop);
  Object.assign(window, { game, stats, checkPrograms, bootMs: performance.now() - t0, ready: true });
}
boot().catch((e) => { console.error(e); load.textContent = String(e); });

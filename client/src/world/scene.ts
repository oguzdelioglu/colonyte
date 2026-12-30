// Dünyanın görünen hâli: zaman, mevsim ve havaya göre ışık; bütün dış mekân çizicileri burada birleşir.
import { gl, type UniVal } from '../engine/gl.ts';
import { EnvMap } from '../engine/pmrem.ts';
import type { Camera } from '../engine/pipeline.ts';
import type { Quality } from '../engine/quality.ts';
import type { Mat4, V3 } from '../engine/math.ts';
import { clamp, damp, lerp, smooth } from '../engine/math.ts';
import { calendar, type Calendar } from '../../../shared/seasons.ts';
import type { World } from '../../../shared/world.ts';
import { Shared } from './common.ts';
import { Terrain } from './terrain.ts';
import { Sky, atmosphere, envSky, type Atmosphere } from './sky.ts';
import { HIVE_SKY } from './hive-light.ts';

export interface Weather { cloud: number; rain: number; fog: number; windX: number; windZ: number; snow: number }
export class Scene {
  shared: Shared; terrain = new Terrain(); sky = new Sky(); env = new EnvMap(envSky); hive = new EnvMap(HIVE_SKY); at: Atmosphere; cal: Calendar; q: Quality; world: World;
  /** Yumuşatılmış hava. */ wx: Weather = { cloud: 0.2, rain: 0, fog: 0, windX: 0, windZ: 0, snow: 0 }; wind: [number, number, number, number] = [0.4, 0.4, 0, 0]; private bakeT = 0; private hiveStep = false; time = 0; inside = 0; /** test ve fotoğraf kipi için sabit saat/mevsim */ force: { day?: number; season?: number } = {}; u: Record<string, UniVal> = {};
  constructor(world: World, q: Quality, epoch: number) { this.world = world; this.q = q; this.shared = new Shared(world); this.cal = calendar(epoch); this.at = atmosphere(this.cal.day, 0.2, 0, this.cal.season, 0); this.env.bake({ uSky: this.at.sky }); this.hive.bake({ uHiveSky: [0.8, 0.85, 0.8, 0.6] }); }
  tick(dt: number, epoch: number, w: Weather, inside: number) {
    this.time += dt; this.inside = inside; const c = (this.cal = { ...calendar(epoch), ...this.force }), k = damp(0.35, dt), x = this.wx; for (const f of ['cloud', 'rain', 'fog', 'windX', 'windZ', 'snow'] as const) x[f] += (w[f] - x[f]) * k;
    this.at = atmosphere(c.day, x.cloud, x.rain, c.season, this.time); this.at.fogDensity *= 1 + x.fog * 2.4; const sp = Math.hypot(x.windX, x.windZ); this.wind = [x.windX / 9, clamp(sp / 9, 0.05, 1.4), x.windZ / 9, 0];
    const s = c.season, fresh = s < 1 ? lerp(0.75, 1, smooth(0, 0.35, s)) : s < 2 ? lerp(1, 0.35, smooth(1.1, 1.95, s)) : s < 3 ? lerp(0.4, 0.55, s - 2) : 0.5, autumn = smooth(2.05, 2.55, s) * smooth(4.02, 3.7, s); this.shared.u.uSea = [fresh, autumn, x.snow, clamp(x.rain * 1.2)];
    // yansıma atlası arka planda, kare başına bir adımda tazelenir
    this.bakeT -= dt; if (this.bakeT < 0) { if (!this.hiveStep) { if (this.env.advance({ uSky: this.at.sky })) { this.hiveStep = true; } } else if (this.hive.advance({ uHiveSky: this.hiveLight() })) { this.hiveStep = false; this.bakeT = 1.2; } }
    this.u = { ...this.shared.u, uEnv: this.env.tex, uEnvHive: this.hive.tex };
  }
  private hiveLight() { const a = this.at, d = 1 - a.night; return [lerp(0.03, 0.95, d) * (0.6 + a.sunCol[0] * 0.08), lerp(0.05, 0.92, d), lerp(0.09, 0.82, d), 0.6]; }
  shadow(_m: Mat4, _i: number, _c: V3, _R: number) {}
  opaque(cam: Camera, shadowTex: WebGLTexture) { this.u.uShadowMap = shadowTex; this.terrain.draw(cam, this.u); }
  background(cam: Camera) { if (this.inside < 0.999) this.sky.draw(this.at, cam.rays()); }
  transparent(_cam: Camera) {}
}
void gl;

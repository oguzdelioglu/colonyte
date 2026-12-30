// Cihaza göre kalite kademesi ve kare süresine göre dinamik çözünürlük.
import { caps } from './gl.ts';
import { clamp } from './math.ts';

export interface Quality {
  name: 'yüksek' | 'orta' | 'düşük';
  msaa: number;
  dpr: number;
  heroHair: number;
  nearHair: number;
  hairDist: number;
  grass: number;
  grassDist: number;
  cascades: number;
  shadow: number;
  dof: 0 | 1 | 2;
  bloom: boolean;
  heroLod: number;
  wings: number;
  bump: boolean;
  particles: number;
  wingTex: [number, number];
  portraitN: number;
}
export const HIGH: Quality = {
  name: 'yüksek',
  msaa: 4,
  dpr: 2,
  heroHair: 57000,
  nearHair: 6500,
  hairDist: 34,
  grass: 1,
  grassDist: 1,
  cascades: 3,
  shadow: 2048,
  dof: 2,
  bloom: true,
  heroLod: 1,
  wings: 16,
  bump: true,
  particles: 1,
  wingTex: [1024, 512],
  portraitN: 8,
};
export const MID: Quality = {
  name: 'orta',
  msaa: 2,
  dpr: 1.25,
  heroHair: 24000,
  nearHair: 2600,
  hairDist: 22,
  grass: 0.55,
  grassDist: 0.8,
  cascades: 2,
  shadow: 1536,
  dof: 1,
  bloom: true,
  heroLod: 1,
  wings: 9,
  bump: true,
  particles: 0.6,
  wingTex: [1024, 512],
  portraitN: 8,
};
export const LOW: Quality = {
  name: 'düşük',
  msaa: 2,
  dpr: 1,
  heroHair: 9000,
  nearHair: 900,
  hairDist: 13,
  grass: 0.24,
  grassDist: 0.6,
  cascades: 1,
  shadow: 1024,
  dof: 0,
  bloom: true,
  heroLod: 2,
  wings: 5,
  bump: false,
  particles: 0.35,
  wingTex: [512, 256],
  portraitN: 8,
};

/** lower: önceki oturumda en düşük çözünürlükte bile yetişilemediyse bir kademe aşağıdan başlar. */
export function detectQuality(force?: string | null, lower = false): Quality {
  if (!force && lower) return detectQuality().name === 'yüksek' ? { ...MID } : { ...LOW };
  if (force === 'high') return { ...HIGH };
  if (force === 'mid') return { ...MID };
  if (force === 'low') return { ...LOW };
  const r = caps.renderer.toLowerCase(),
    touch = matchMedia('(pointer:coarse)').matches,
    mem = (navigator as any).deviceMemory ?? 8;
  // iOS bütün aygıtlara 'Apple GPU' der; Dynamic Island'lı ekran boyları A16 ve sonrası, 820 ve üstü iPad demektir
  const side = Math.min(screen.width, screen.height),
    apple = /^apple gpu/.test(r) && ([393, 402, 420, 430, 440].includes(side) || side >= 820);
  if (touch)
    return apple || /a1[7-9]|a2\d|m\d|adreno \(tm\) [78]\d\d/.test(r)
      ? { ...MID, msaa: 2, grass: 0.4, heroHair: 14000 }
      : { ...LOW };
  if (/swiftshader|llvmpipe|basic render/.test(r)) return { ...LOW, msaa: 0 };
  if (/apple m\d|rtx|radeon rx (6|7|8|9)|geforce (gtx 1[06]|rtx)|arc/.test(r)) return { ...HIGH };
  return mem <= 4 ? { ...LOW } : { ...MID };
}

/** Oyuncunun ayarları kademenin üstüne biner: çimen ve kıl kurulurken, gölge ve alan derinliği çalışırken değişebilir. */
export interface Tune {
  grass: number;
  hair: number;
  shadow: number;
  dof: boolean;
}
export function tune(base: Quality, s: Tune): Quality {
  const q = { ...base };
  q.grass *= s.grass;
  q.grassDist *= 0.7 + 0.3 * s.grass;
  q.heroHair = Math.round(q.heroHair * s.hair);
  q.nearHair = Math.round(q.nearHair * s.hair);
  if (!s.dof) q.dof = 0;
  if (s.shadow < 1) {
    q.cascades = 1;
    q.shadow = Math.min(q.shadow, 1024);
  }
  return q;
}

/** Hedef kare süresini tutmak için çözünürlük çarpanını 0,6-1,0 arasında gezdirir. */
export class Governor {
  scale = 1;
  private acc = 0;
  private n = 0;
  private cool = 0; /** 0,6'da bile yetişilmiyorsa artar */
  strain = 0;
  target: number;
  constructor(targetMs = 16.7) {
    this.target = targetMs;
  }
  tick(ms: number): boolean {
    if (ms > 200) return false;
    this.acc += ms;
    if (++this.n < 40) return false;
    const avg = this.acc / this.n;
    this.acc = 0;
    this.n = 0;
    if (this.cool > 0) {
      this.cool--;
      return false;
    }
    if (avg > this.target * 1.22) {
      if (this.scale > 0.61) {
        this.scale = clamp(this.scale * 0.88, 0.6, 1);
        this.cool = 1;
        return true;
      }
      this.strain++;
    } else if (avg < this.target * 1.03 && this.scale < 1) {
      this.scale = clamp(this.scale * 1.05, 0.6, 1);
      this.cool = 3;
      return true;
    }
    return false;
  }
}

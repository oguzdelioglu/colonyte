// Titreşim: telefonda kısa desenler, oyun kolunda iki motor. Ayarlardan kapatılır; her desen ağırlığıyla ölçeklenir.
import { clamp } from '../engine/math.ts';
import { settings } from '../ui/store.ts';

/** Desen: [telefon desenleri (ms), kolun kalın ve ince motoru, süre] */
type Beat = [number[], number, number, number];
const SET: Record<string, (v: number) => Beat> = {
  // yaralanma: darbe ne kadar ağırsa o kadar uzun ve çift vuruşlu
  hurt: (v) => {
    const k = clamp(v / 30, 0.25, 1);
    return [
      v > 22 ? [Math.round(70 * k), 40, Math.round(40 * k)] : [Math.round(30 + 45 * k)],
      0.35 + 0.65 * k,
      0.5 * k,
      120 + 160 * k,
    ];
  },
  hit: () => [[18], 0.25, 0.7, 70],
  end: () => [[24, 30, 60], 0.9, 0.7, 220],
  grabbed: () => [[60, 30, 60, 30, 90], 1, 0.8, 420],
  dodge: () => [[14], 0.1, 0.6, 90],
  warn: () => [[22, 60, 22], 0.3, 0.3, 160],
  land: () => [[9], 0.12, 0.2, 45],
  beat: (v) => [[Math.round(6 + 12 * v)], 0.28 * v, 0, 70],
  done: () => [[12, 45, 12, 45, 28], 0.15, 0.55, 240],
  level: () => [[16, 40, 16, 40, 16, 40, 50], 0.3, 0.7, 380],
  tap: () => [[8], 0, 0.15, 30],
  ring: () => [[12], 0.05, 0.4, 60],
  zone: () => [[9], 0, 0.3, 45],
  fine: () => [[10, 30, 16], 0.1, 0.5, 90],
  dash: () => [[10], 0.15, 0.35, 70],
  aim: () => [[14, 40, 14], 0.35, 0.5, 140],
  crit: () => [[30, 20, 40], 0.8, 0.9, 160],
  offer: () => [[8], 0, 0.2, 40],
  event: () => [[20, 50, 20, 50, 40], 0.4, 0.5, 320],
};
let last = 0;
let rank = 0;
/** Ağır bir titreşim sürerken hafif olan araya girmez. */
export function buzz(name: string, v = 0) {
  if (!settings.buzz) return;
  const f = SET[name];
  if (!f) return;
  const [ms, low, high, dur] = f(v);
  const now = performance.now();
  const w = low + high;
  if (now < last && w < rank) return;
  last = now + dur;
  rank = w;
  try {
    navigator.vibrate?.(ms);
  } catch {
    /* titreşim yok */
  }
  const pad = navigator.getGamepads?.().find((g) => g?.connected && g.mapping === 'standard') as
    | (Gamepad & { vibrationActuator?: { playEffect?: (t: string, o: object) => Promise<unknown> } })
    | null
    | undefined;
  try {
    void pad?.vibrationActuator
      ?.playEffect?.('dual-rumble', { duration: dur, strongMagnitude: clamp(low), weakMagnitude: clamp(high) })
      ?.catch?.(() => {});
  } catch {
    /* motor yok */
  }
}

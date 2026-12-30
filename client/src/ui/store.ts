// Tarayıcı deposu ve oyuncu ayarları. Gizli pencerede ya da depo engellenmişse oyun yine çalışır.
const P = 'colonyte.';
export function load(k: string): string {
  try {
    return localStorage.getItem(P + k) ?? '';
  } catch {
    return '';
  }
}
export function save(k: string, v: string) {
  try {
    if (v) localStorage.setItem(P + k, v);
    else localStorage.removeItem(P + k);
  } catch {
    /* depo kapalı */
  }
}

export interface Settings {
  // ---- görüntü ----
  quality: '' | 'high' | 'mid' | 'low' /** çözünürlük çarpanı */;
  res: number /** kare süresine göre çözünürlüğü kendisi düşürsün */;
  auto: boolean /** gölge: 0 yalın, 1 kademenin kendisi */;
  shadow: number;
  grass: number;
  hair: number;
  dof: boolean;
  bloom: number;
  light: number /** en çok kare; 0 sınırsız */;
  fps: number;
  meter: boolean;
  // ---- kamera ----
  /** uzaklık ve görüş açısı çarpanları */ dist: number;
  fov: number /** yükseklik ve omuz kayması, -1..1 */;
  height: number;
  side: number /** takip yumuşaklığı 0..1 */;
  soft: number /** uçarken bakışın gidişe dönmesi 0..1 */;
  follow: number /** kamera hareketi (hepsi) */;
  shake: boolean;
  shakeK: number /** hızlanınca açının açılması ve dönüşte yana yatma */;
  rush: number;
  bank: number;
  /** bakış hızı; dikey, dokunmatik ve oyun kolu çarpanları */ sens: number;
  sensY: number;
  sensT: number;
  sensP: number;
  invert: boolean;
  invertX: boolean;
  // ---- kumanda ----
  /** değiştirilen ana tuşlar */ keys: Record<string, string> /** hızlanma bas bırak çalışsın */;
  runLock: boolean /** yön tuşuna çift basınca atıl */;
  tap2: boolean /** konma ve saldırı yardımı */;
  aidLand: boolean;
  aidFoe: boolean /** telefon ve oyun kolu titreşimi */;
  buzz: boolean /** dokunmatik düğme boyu ve saydamlığı, solak düzen */;
  pad: number;
  padA: number;
  lefty: boolean;
  // ---- ses ----
  vol: number;
  vFx: number;
  vWing: number;
  vAmb: number;
  vUi: number;
  // ---- arayüz ----
  hud: number;
  names: boolean;
  nums: boolean;
  marks: boolean;
  compass: boolean;
  tips: boolean /** renk körlüğüne uygun renkler */;
  cb: boolean /** azaltılmış hareket */;
  calm: boolean;
}
export const BASE: Settings = {
  quality: '',
  res: 1,
  auto: true,
  shadow: 1,
  grass: 1,
  hair: 1,
  dof: true,
  bloom: 1,
  light: 1,
  fps: 0,
  meter: false,
  dist: 1,
  fov: 1,
  height: 0,
  side: 0,
  soft: 0.5,
  follow: 0,
  shake: true,
  shakeK: 1,
  rush: 1,
  bank: 1,
  sens: 1,
  sensY: 1,
  sensT: 1,
  sensP: 1,
  invert: false,
  invertX: false,
  keys: {},
  runLock: false,
  tap2: false,
  aidLand: true,
  aidFoe: true,
  buzz: true,
  pad: 1,
  padA: 1,
  lefty: false,
  vol: 0.7,
  vFx: 1,
  vWing: 1,
  vAmb: 1,
  vUi: 1,
  hud: 1,
  names: true,
  nums: true,
  marks: true,
  compass: true,
  tips: true,
  cb: false,
  calm: false,
};
/** Sekmelerin ayarları: "varsayılana dön" yalnız o sekmeyi sıfırlar. */
export const GROUPS = {
  view: ['quality', 'res', 'auto', 'shadow', 'grass', 'hair', 'dof', 'bloom', 'light', 'fps', 'meter'],
  camera: [
    'dist',
    'fov',
    'height',
    'side',
    'soft',
    'follow',
    'shake',
    'shakeK',
    'rush',
    'bank',
    'sens',
    'sensY',
    'sensT',
    'sensP',
    'invert',
    'invertX',
  ],
  control: ['keys', 'runLock', 'tap2', 'aidLand', 'aidFoe', 'buzz', 'pad', 'padA', 'lefty'],
  sound: ['vol', 'vFx', 'vWing', 'vAmb', 'vUi'],
  hud: ['hud', 'names', 'nums', 'marks', 'compass', 'tips', 'cb', 'calm'],
} as const satisfies Record<string, readonly (keyof Settings)[]>;
/** Sürgülerin sınırları. Kamera uzaklığı: arının dibi ile rahat bir kuş bakışı arası. */
export const DIST = [0.55, 1.9] as const,
  FOV = [0.8, 1.25] as const;
export const RANGE: Partial<Record<keyof Settings, readonly [number, number]>> = {
  res: [0.5, 1],
  shadow: [0, 1],
  grass: [0.2, 1],
  hair: [0.2, 1],
  bloom: [0, 1.6],
  light: [0.7, 1.4],
  fps: [0, 240],
  dist: DIST,
  fov: FOV,
  height: [-1, 1],
  side: [-1, 1],
  soft: [0, 1],
  follow: [0, 1],
  shakeK: [0, 1.5],
  rush: [0, 1.5],
  bank: [0, 1.5],
  sens: [0.3, 2.5],
  sensY: [0.4, 1.6],
  sensT: [0.4, 2],
  sensP: [0.4, 2],
  pad: [0.8, 1.35],
  padA: [0.35, 1],
  vol: [0, 1],
  vFx: [0, 1],
  vWing: [0, 1],
  vAmb: [0, 1],
  vUi: [0, 1],
  hud: [0.8, 1.35],
};
/** Depodaki bozuk ya da eski değerleri ayıklar: her alan kendi türünde ve sınırında olmalı. */
export function clean(o: unknown): Partial<Settings> {
  const r: Record<string, unknown> = {},
    q = (o && typeof o === 'object' ? o : {}) as Record<string, unknown>;
  for (const k of Object.keys(BASE) as (keyof Settings)[]) {
    const v = q[k],
      b = BASE[k];
    if (typeof v !== typeof b || v === null) continue;
    if (typeof v === 'number') {
      if (!Number.isFinite(v)) continue;
      const l = RANGE[k];
      r[k] = l ? Math.min(l[1], Math.max(l[0], v)) : v;
    } else if (k === 'keys')
      r[k] = Array.isArray(v)
        ? {}
        : Object.fromEntries(Object.entries(v as object).filter(([, c]) => typeof c === 'string' && c.length < 24));
    else if (k === 'quality') {
      if (['', 'high', 'mid', 'low'].includes(v as string)) r[k] = v;
    } else r[k] = v;
  }
  return r as Partial<Settings>;
}
/** Kameranın temel uzaklığı değişince eski uzaklık seçimi anlamını yitirir: bir kez bırakılır. */
const CAM = '2',
  stored = (): Partial<Settings> => {
    try {
      const s = clean(JSON.parse(load('settings') || '{}'));
      if (load('cam') !== CAM) {
        delete s.dist;
        save('cam', CAM);
      }
      return s;
    } catch {
      return {};
    }
  };
export const settings: Settings = { ...BASE, ...stored() };
/** Geliştirme adresinde (5173) ses kapalı başlar; ayarlardan açılırsa o tercih ayrıca hatırlanır. */
const DEV =
  !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV ||
  (typeof location !== 'undefined' && location.port === '5173');
if (DEV) settings.vol = Number(load('vol.dev') || 0);
const subs: (() => void)[] = [];
export const onSettings = (f: () => void) => {
  subs.push(f);
  f();
};
export function change(p: Partial<Settings>) {
  Object.assign(settings, p);
  if (DEV && p.vol !== undefined) save('vol.dev', String(p.vol));
  save('settings', JSON.stringify(settings));
  for (const f of subs) f();
}
export function reset(g: keyof typeof GROUPS) {
  change(
    Object.fromEntries(
      GROUPS[g].map((k) => [k, k === 'keys' ? {} : k === 'vol' && DEV ? 0 : BASE[k]]),
    ) as Partial<Settings>,
  );
}
/** Az hareket: oyuncunun seçimi ya da sistemin tercihi. */
export const calm = () => settings.calm || matchMedia('(prefers-reduced-motion:reduce)').matches;

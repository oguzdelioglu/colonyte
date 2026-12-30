// Tarayıcı deposu: gizli pencerede ya da engellenmişse oyun yine çalışır.
const P = 'colonyte.';
export function load(k: string): string { try { return localStorage.getItem(P + k) ?? ''; } catch { return ''; } }
export function save(k: string, v: string) { try { if (v) localStorage.setItem(P + k, v); else localStorage.removeItem(P + k); } catch { /* depo kapalı */ } }
export interface Settings { vol: number; sens: number; invert: boolean; quality: '' | 'high' | 'mid' | 'low'; shake: boolean; /** telefon ve oyun kolu titreşimi */ buzz: boolean; /** kamera uzaklığı ve görüş açısı çarpanları */ dist: number; fov: number }
export const settings: Settings = { vol: 0.7, sens: 1, invert: false, quality: '', shake: true, buzz: true, dist: 1, fov: 1, ...((): Partial<Settings> => { try { return JSON.parse(load('settings') || '{}'); } catch { return {}; } })() };
/** Kamera uzaklığının sınırları: arının dibi ile rahat bir kuş bakışı arası. */
export const DIST = [0.6, 2.2] as const, FOV = [0.8, 1.25] as const;
/** Geliştirme adresinde (5173) ses kapalı başlar; ayarlardan açılırsa o tercih ayrıca hatırlanır. */
const DEV = !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV || location.port === '5173'; if (DEV) settings.vol = Number(load('vol.dev') || 0);
const subs: (() => void)[] = []; export const onSettings = (f: () => void) => { subs.push(f); f(); };
export function change(p: Partial<Settings>) { Object.assign(settings, p); if (DEV && p.vol !== undefined) save('vol.dev', String(p.vol)); save('settings', JSON.stringify(settings)); for (const f of subs) f(); }

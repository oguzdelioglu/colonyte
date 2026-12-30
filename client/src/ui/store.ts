// Tarayıcı deposu: gizli pencerede ya da engellenmişse oyun yine çalışır.
const P = 'colonyte.';
export function load(k: string): string { try { return localStorage.getItem(P + k) ?? ''; } catch { return ''; } }
export function save(k: string, v: string) { try { if (v) localStorage.setItem(P + k, v); else localStorage.removeItem(P + k); } catch { /* depo kapalı */ } }
export interface Settings { vol: number; sens: number; invert: boolean; quality: '' | 'high' | 'mid' | 'low'; shake: boolean }
export const settings: Settings = { vol: 0.7, sens: 1, invert: false, quality: '', shake: true, ...((): Partial<Settings> => { try { return JSON.parse(load('settings') || '{}'); } catch { return {}; } })() };
/** Geliştirme adresinde (5173) ses kapalı başlar; ayarlardan açılırsa o tercih ayrıca hatırlanır. */
const DEV = !!(import.meta as { env?: { DEV?: boolean } }).env?.DEV || location.port === '5173'; if (DEV) settings.vol = Number(load('vol.dev') || 0);
const subs: (() => void)[] = []; export const onSettings = (f: () => void) => { subs.push(f); f(); };
export function change(p: Partial<Settings>) { Object.assign(settings, p); if (DEV && p.vol !== undefined) save('vol.dev', String(p.vol)); save('settings', JSON.stringify(settings)); for (const f of subs) f(); }

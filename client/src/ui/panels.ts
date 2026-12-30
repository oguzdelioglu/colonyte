// Pencereler: mola, ayarlar, kontroller, davet, kurtarma kodu. <dialog> odağı ve Esc'yi kendisi yönetir.
import { h, icon, show, text, touch, type IconName } from './dom.ts';
import { lang, onLang, setLang, t, type Key } from './i18n.ts';
import { DIST, FOV, change, settings } from './store.ts';
import { qrSvg } from './qr.ts';
import type { Session } from '../game/session.ts';

let cur: { el: HTMLDialogElement; build: () => HTMLElement[]; done: () => void } | null = null;
export const sheetOpen = () => cur !== null;
/** Tek pencere açık kalır; yenisi öncekinin yerine geçer. done: pencere kapanınca. */
export function sheet(build: () => HTMLElement[], done: () => void = () => {}) {
  closeSheet(true); const el = h('dialog', 'modal'), box = h('div', 'sheet'); box.append(...build()); el.append(box); document.body.append(el); el.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(); }); el.addEventListener('pointerdown', (e) => { if (e.target === el) closeSheet(); }); cur = { el, build, done }; el.showModal(); (box.querySelector('.go,.btn,button,input') as HTMLElement | null)?.focus({ preventScroll: true });
}
export function closeSheet(silent = false) { const c = cur; if (!c) return; cur = null; c.el.close(); c.el.remove(); if (!silent) c.done(); }
onLang(() => { if (cur) cur.el.firstElementChild!.replaceChildren(...cur.build()); });

// Tıklama olayı işleve geçirilmez: closeSheet onu 'silent' sanıp önceki pencereye dönmeyi atlardı.
const back = () => h('button', 'btn', { type: 'button', onclick: () => closeSheet() }, t('back')), line = () => h('div', 'hr');
const item = (ic: IconName, k: Key, f: () => void, cls = 'btn') => h('button', cls, { type: 'button', onclick: () => f() }, icon(ic), t(k));
/** Yerel ağ adresi http olduğundan pano arayüzü yoktur; o zaman gizli bir alandan kopyalanır. */
const copy = async (s: string) => { try { await navigator.clipboard.writeText(s); return true; } catch { /* aşağıda */ } const i = h('input', '', { value: s, readonly: true }), was = document.activeElement as HTMLElement | null; i.style.cssText = 'position:fixed;top:0;opacity:0'; (cur?.el ?? document.body).append(i); i.select(); let ok = false; try { ok = document.execCommand('copy'); } catch { /* izin yok */ } i.remove(); was?.focus({ preventScroll: true }); return ok; };

export function settingsSheet(ret: () => void = () => {}) {
  const was = settings.quality; const build = () => {
    const slide = (k: Key, v: number, lo: number, hi: number, f: (v: number) => void) => { const e = h('input', '', { type: 'range', min: lo, max: hi, step: (hi - lo) / 100, value: v, 'aria-label': t(k), oninput: () => { const n = Number(e.value); e.style.setProperty('--v', `${((n - lo) / (hi - lo)) * 100}%`); f(n); } }); e.style.setProperty('--v', `${((v - lo) / (hi - lo)) * 100}%`); return h('div', 'set', {}, h('span', '', {}, t(k)), e); };
    const sw = (k: Key, on: boolean, f: (v: boolean) => void) => { const e = h('button', 'sw', { type: 'button', role: 'switch', 'aria-checked': on, 'aria-label': t(k), onclick: () => { const v = e.getAttribute('aria-checked') !== 'true'; e.setAttribute('aria-checked', String(v)); f(v); } }); e.setAttribute('aria-checked', String(on)); return h('div', 'set', {}, h('span', '', {}, t(k)), e); };
    const seg = <T extends string>(k: Key, v: T, o: [T, string][], f: (v: T) => void, note = '') => { const bs = o.map(([id, n]) => h('button', '', { type: 'button', role: 'radio', 'aria-checked': String(id === v), onclick: () => { bs.forEach((b, i) => b.setAttribute('aria-checked', String(o[i]![0] === id))); f(id); } }, n)); return h('div', `set${o.length > 3 ? ' wide' : ''}`, {}, h('span', '', {}, t(k), note ? h('small', '', {}, note) : null), h('div', 'seg', { role: 'radiogroup', 'aria-label': t(k) }, ...bs)); };
    const re = h('button', 'btn', { type: 'button', onclick: () => location.reload() }, t('reload')); show(re, settings.quality !== was);
    return [h('h2', '', {}, t('settings')), slide('sound', settings.vol, 0, 1, (vol) => change({ vol })), slide('sens', settings.sens, 0.3, 2.5, (sens) => change({ sens })), sw('invert', settings.invert, (invert) => change({ invert })), slide('camDist', settings.dist, DIST[0], DIST[1], (dist) => change({ dist })), slide('camFov', settings.fov, FOV[0], FOV[1], (fov) => change({ fov })), sw('shakeL', settings.shake, (shake) => change({ shake })), sw('buzzL', settings.buzz, (buzz) => change({ buzz })), line(),
      seg('quality', settings.quality, [['', t('qAuto')], ['high', t('qHigh')], ['mid', t('qMid')], ['low', t('qLow')]], (quality) => { change({ quality }); show(re, quality !== was); }), h('p', '', {}, t('qNote')), re, seg('lang', lang, [['tr', 'Türkçe'], ['en', 'English']], (l) => setLang(l)), line(), back()];
  }; sheet(build, ret);
}
const KEYS: [string[], Key][] = [[['WASD'], 'kMove'], [['#mouse'], 'kLook'], [['#scroll'], 'kZoom'], [['Space'], 'kUp'], [['C'], 'kDown'], [['Shift'], 'kSprint'], [['E'], 'kUse'], [['#lmb'], 'kAttack'], [['#rmb', 'F'], 'kGuard'], [['R'], 'kWarm'], [['G'], 'kDance'], [['Q'], 'kVision'], [['N'], 'kSkip'], [['T', '1–6'], 'kWheel'], [['Tab'], 'kColony'], [['Esc'], 'kPause']];
const TOUCH: [IconName, Key][] = [['use', 'kUse'], ['up', 'kUp'], ['down', 'kDown'], ['sprint', 'kSprint'], ['sting', 'kAttack'], ['guard', 'kGuard'], ['warm', 'kWarm'], ['dance', 'kDance'], ['eye', 'kVision'], ['wheel', 'kWheel']];
export function controlsSheet(ret: () => void = () => {}) {
  sheet(() => { const dl = h('dl', 'keys'); if (touch()) for (const [i, k] of TOUCH) { const d = h('dt', 'tk'); d.append(icon(i)); dl.append(d, h('dd', '', {}, t(k))); } else for (const [ks, k] of KEYS) dl.append(h('dt', '', {}, ...ks.map((x) => h('kbd', '', {}, x[0] === '#' ? t(x.slice(1) as Key) : x))), h('dd', '', {}, t(k))); return [h('h2', '', {}, t('controls')), ...(touch() ? [h('p', '', {}, t('tipMoveT')), h('p', '', {}, t('tipZoomT'))] : []), dl, line(), back()]; }, ret);
}
/** Arkadaş bağlantısı: telefonda paylaşım menüsü, masaüstünde pano. localhost başkasında açılmaz; sunucudan ağ adresleri alınır. */
export function inviteSheet(s: Session, ret: () => void) {
  let links: [Key | null, string][] = [[null, s.invite]]; const share = touch() && 'share' in navigator;
  const build = () => [h('h2', '', {}, t('invite')), h('p', '', {}, t('inviteD')), ...links.map(([k, url]) => {
    const i = h('input', 'inp', { readonly: true, value: url, 'aria-label': t(k ?? 'invite'), onfocus: () => i.select() }), b = h('button', 'btn go', { type: 'button', onclick: async () => { if (share) { try { await navigator.share({ title: 'COLONYTE', text: t('tagline'), url }); } catch { /* vazgeçti */ } return; } text(b, (await copy(url)) ? t('copied') : url); } }, share ? t('share') : t('copyL'));
    const q = h('div', 'qr'); q.innerHTML = qrSvg(url); return h('div', 'invite', {}, q, h('div', '', {}, k ? h('span', '', {}, t(k)) : null, i, b));
  }), back()];
  sheet(build, ret); const mine = cur; if (/^(localhost|127\.|\[?::1)/.test(location.hostname)) void fetch('/api/addr').then((r) => r.json()).then((l: { net: string; url: string }[]) => { if (!l.length || cur !== mine || !mine) return; links = l.map((a) => [a.net === 'tailscale' ? 'invTail' : 'invLan', `${a.url}/?with=${s.inv}`]); mine.el.firstElementChild!.replaceChildren(...build()); }).catch(() => {});
}
export function codeSheet(s: Session, ret: () => void) { let code = ''; const e = h('div', 'code', { 'aria-live': 'polite' }, '· · ·'); s.onCode = (c) => { code = c; text(e, c); }; s.code(); sheet(() => { if (code) text(e, code); return [h('h2', '', {}, t('code')), h('p', '', {}, t('codeD')), e, back()]; }, () => { s.onCode = () => {}; ret(); }); }
export function recoverSheet(s: Session) {
  const i = h('input', 'inp', { maxlength: 14, autocomplete: 'off', autocapitalize: 'characters', spellcheck: 'false', placeholder: t('recoverPh'), 'aria-label': t('recoverPh') }), note = h('p', 'm-note', { role: 'status' }); s.onRecover = (ok) => { note.className = `m-note${ok ? '' : ' err'}`; text(note, t(ok ? 'recoverOk' : 'recoverBad')); if (ok) setTimeout(() => closeSheet(), 900); };
  sheet(() => [h('h2', '', {}, t('recoverT')), h('form', 'm-form', { onsubmit: (e: Event) => { e.preventDefault(); if (i.value.trim()) s.recover(i.value); } }, i, note, h('button', 'btn go', { type: 'submit' }, t('recoverGo'))), back()], () => { s.onRecover = () => {}; }); i.focus();
}
/** Mola: oyun sürer, arın yerinde bekler. */
export function pauseSheet(s: Session, resume: () => void, quit: () => void) {
  const again = () => pauseSheet(s, resume, quit); sheet(() => { const full = document.fullscreenEnabled && !document.fullscreenElement ? [item('exit', 'fuller', () => { void document.documentElement.requestFullscreen().catch(() => {}); closeSheet(); })] : []; return [h('h2', '', {}, t('paused')), h('div', 'list', {}, item('play', 'cont', () => closeSheet(), 'btn go'), item('friend', 'invite', () => inviteSheet(s, again)), item('gear', 'settings', () => settingsSheet(again)), item('hex', 'controls', () => controlsSheet(again)), item('key', 'code', () => codeSheet(s, again)), ...full, item('home', 'quit', () => { closeSheet(true); quit(); })), h('p', '', {}, t('quitD'))]; }, resume);
}

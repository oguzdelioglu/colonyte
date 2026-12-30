// Klavye + fare (imleç kilidi), dokunmatik ve oyun kolu. Hepsi aynı durumu üretir.
import { Btn } from '../../../shared/constants.ts';
import { clamp, wrapPi } from '../engine/math.ts';

const KEYS: Record<string, number> = { Space: Btn.up, KeyC: Btn.down, ControlLeft: Btn.down, ShiftLeft: Btn.sprint, ShiftRight: Btn.sprint, KeyE: Btn.use, KeyF: Btn.guard, KeyR: Btn.warm, KeyG: Btn.dance };
export class Input {
  fwd = 0; right = 0; yaw = 0; pitch = -0.12; btn = 0; private keys = new Set<string>(); private mouse = 0; touch = matchMedia('(pointer:coarse)').matches; private stick = { x: 0, y: 0, id: -1, ox: 0, oy: 0 }; private look = { id: -1, x: 0, y: 0 }; touchBtn = 0; sens = 1; invert = false; enabled = false; private el: HTMLElement; onKey: (code: string, down: boolean) => boolean = () => false; onStick: (x: number, y: number, ox: number, oy: number, on: boolean) => void = () => {}; idle = 0; private padBtn = 0; autoSprint = false;
  constructor(el: HTMLElement) {
    this.el = el; const d = document;
    d.addEventListener('keydown', (e) => { if (e.repeat || (e.target as HTMLElement).tagName === 'INPUT') return; if (this.onKey(e.code, true)) { e.preventDefault(); return; } if (!this.enabled) return; this.keys.add(e.code); if (e.code in KEYS || e.code === 'Tab') e.preventDefault(); });
    d.addEventListener('keyup', (e) => { this.keys.delete(e.code); this.onKey(e.code, false); }); addEventListener('blur', () => { this.keys.clear(); this.mouse = 0; });
    el.addEventListener('mousedown', (e) => { if (!this.enabled || this.touch) return; if (d.pointerLockElement !== el) { void this.lock(); return; } this.mouse |= e.button === 0 ? Btn.attack : e.button === 2 ? Btn.guard : 0; }); addEventListener('mouseup', (e: MouseEvent) => { this.mouse &= ~(e.button === 0 ? Btn.attack : e.button === 2 ? Btn.guard : 0); }); el.addEventListener('contextmenu', (e) => e.preventDefault());
    d.addEventListener('mousemove', (e) => { if (d.pointerLockElement === el && this.enabled) this.turn(e.movementX * 0.0023, e.movementY * 0.0023); });
    el.addEventListener('touchstart', (e) => { this.touch = true; if (!this.enabled) return; e.preventDefault(); for (const t of e.changedTouches) { if (t.clientX < innerWidth * 0.42 && this.stick.id < 0) { this.stick = { x: 0, y: 0, id: t.identifier, ox: t.clientX, oy: t.clientY }; this.onStick(0, 0, t.clientX, t.clientY, true); } else if (this.look.id < 0) this.look = { id: t.identifier, x: t.clientX, y: t.clientY }; } }, { passive: false });
    el.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) { if (t.identifier === this.stick.id) { let x = (t.clientX - this.stick.ox) / 56, y = (t.clientY - this.stick.oy) / 56; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; } this.stick.x = x; this.stick.y = y; this.onStick(x, y, this.stick.ox, this.stick.oy, true); } else if (t.identifier === this.look.id) { this.turn((t.clientX - this.look.x) * 0.0062, (t.clientY - this.look.y) * 0.0062); this.look.x = t.clientX; this.look.y = t.clientY; } } }, { passive: false });
    const end = (e: TouchEvent) => { for (const t of e.changedTouches) { if (t.identifier === this.stick.id) { this.stick = { x: 0, y: 0, id: -1, ox: 0, oy: 0 }; this.onStick(0, 0, 0, 0, false); } if (t.identifier === this.look.id) this.look.id = -1; } }; el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  }
  async lock() { try { await (this.el.requestPointerLock as any)({ unadjustedMovement: true }); } catch { try { await this.el.requestPointerLock(); } catch { /* kilit olmadan da oynanır */ } } }
  release() { this.keys.clear(); this.mouse = 0; this.touchBtn = 0; if (document.pointerLockElement) document.exitPointerLock(); }
  private turn(x: number, y: number) { this.yaw = wrapPi(this.yaw - x * this.sens); this.pitch = clamp(this.pitch - y * this.sens * (this.invert ? -1 : 1), -1.5, 1.45); this.idle = 0; }
  private pad(dt: number) { const p = navigator.getGamepads?.().find((g) => g && g.connected && g.mapping === 'standard'); this.padBtn = 0; if (!p) return null; const z = (v: number) => (Math.abs(v) < 0.14 ? 0 : v), b = (i: number) => p.buttons[i]?.pressed; this.turn(z(p.axes[2]!) * dt * 3, z(p.axes[3]!) * dt * 2.2); this.padBtn = (b(0) ? Btn.up : 0) | (b(1) ? Btn.down : 0) | (b(2) ? Btn.use : 0) | (b(3) ? Btn.dance : 0) | (b(5) || b(10) ? Btn.sprint : 0) | (b(7) ? Btn.attack : 0) | (b(6) ? Btn.guard : 0) | (b(4) ? Btn.warm : 0); return [z(p.axes[0]!), -z(p.axes[1]!)] as const; }
  poll(dt: number) {
    this.idle += dt; if (!this.enabled) { this.fwd = this.right = this.btn = 0; return; } const k = (c: string) => (this.keys.has(c) ? 1 : 0); let f = k('KeyW') + k('ArrowUp') - k('KeyS') - k('ArrowDown'), r = k('KeyD') + k('ArrowRight') - k('KeyA') - k('ArrowLeft'), b = this.mouse | this.touchBtn; for (const c of this.keys) b |= KEYS[c] ?? 0;
    if (this.stick.id >= 0) { f = -this.stick.y; r = this.stick.x; } const p = this.pad(dt); if (p && (p[0] || p[1])) { r = p[0]; f = p[1]; } this.fwd = clamp(f, -1, 1); this.right = clamp(r, -1, 1); this.btn = b | this.padBtn; if (f || r || b) this.idle = 0;
  }
}

// Klavye + fare (imleç kilidi), dokunmatik ve oyun kolu. Hepsi aynı durumu üretir.
import { Btn } from '../../../shared/constants.ts';
import { clamp, wrapPi } from '../engine/math.ts';
import { settings } from '../ui/store.ts';
import { type Action, actionOf, BITS } from './keys.ts';

/** Çubuk: ölü bölgeden sonra sıfırdan başlar, uca doğru hızlanır. */
const curve = (v: number, pow = 1) => {
  const a = Math.abs(v);
  return a < 0.14 ? 0 : Math.sign(v) * ((a - 0.14) / 0.86) ** pow;
};
/** Pencerenin kenar şeridinde -1..1, ortada 0. */
const band = (v: number) => (v < 0.1 ? -(0.1 - v) * 10 : v > 0.9 ? (v - 0.9) * 10 : 0);
/** Kısa basış en az bu kadar sürer: tikler arasına düşen atılma kaybolmaz. */
const PULSE = 0.09;
interface Finger {
  id: number;
  x: number;
  y: number;
}
export class Input {
  fwd = 0;
  right = 0;
  yaw = 0;
  pitch = -0.12;
  btn = 0; /** basılı tuşlar ve fare düğmeleri */
  private keys = new Set<string>();
  touch = matchMedia('(pointer:coarse)').matches;
  private stick = { x: 0, y: 0, id: -1, ox: 0, oy: 0 };
  private look: Finger = { id: -1, x: 0, y: 0 };
  private pinch: Finger = { id: -1, x: 0, y: 0 };
  touchBtn = 0;
  enabled = false; /** kilitli hızlanma */
  private run = false;
  private pulse = 0;
  private tapped: { a: string; t: number } = { a: '', t: -9 };
  private el: HTMLElement;
  onKey: (code: string, down: boolean) => boolean = () => false;
  onStick: (x: number, y: number, ox: number, oy: number, on: boolean) => void = () => {};
  idle = 0; /** oyuncu bakışı en son çevireli geçen süre */
  lookT = 9;
  private padBtn = 0; /** açıkken fare hareketi kameraya değil buraya gider (çark) */
  capture: ((dx: number, dy: number) => void) | null = null; /** imleç kilidi değişince */
  onLock: (locked: boolean) => void = () => {};
  onTouch: (touch: boolean) => void = () => {};
  /** yakınlaşma: uzaklık çarpanı; 0 sıradaki hazır uzaklığa geçer (oyun kolu) */ onZoom: (k: number) => void =
    () => {}; /** sağ parmak boştayken çubuğun bakışı çevirme hızı (rad/sn) */
  lean = 0;
  private rest = 9;
  private lockAt = 0;
  private flow = 0;
  private drag = false;
  private zoomed =
    false; /** tarayıcı imleci kilitlemiyor: fare serbestken de bakış döner, pencere kenarında dönmeyi sürdürür */
  free = false;
  private misses = 0;
  private edge = [0, 0];
  private wheel = { sum: 0, t: -9 };
  constructor(el: HTMLElement) {
    this.el = el;
    const d = document;
    window.addEventListener(
      'pointerdown',
      (e: PointerEvent) => {
        if (e.pointerType) this.setTouch(e.pointerType !== 'mouse');
      },
      true,
    );
    d.addEventListener('pointerlockchange', () => {
      this.lockAt = performance.now();
      this.flow = 0;
      this.drag = false;
      this.onLock(this.locked);
    });
    d.addEventListener('keydown', (e) => {
      if (e.repeat || (e.target as HTMLElement).tagName === 'INPUT') return;
      if (this.onKey(e.code, true)) {
        e.preventDefault();
        return;
      }
      if (!this.enabled) return;
      const a = actionOf(e.code);
      this.press(e.code, a);
      if (a || e.code === 'Tab') e.preventDefault();
    });
    d.addEventListener('keyup', (e) => {
      this.keys.delete(e.code);
      this.onKey(e.code, false);
    });
    addEventListener('blur', () => {
      this.keys.clear();
      this.run = false;
      this.drag = false;
    });
    el.addEventListener('mousedown', (e) => {
      if (!this.enabled || this.touch) return;
      if (!this.locked && !this.free) {
        this.drag = true;
        void this.lock();
        return;
      }
      if (e.button) e.preventDefault();
      const c = `Mouse${e.button}`;
      if (!this.onKey(c, true)) this.press(c, actionOf(c));
    });
    addEventListener('mouseup', (e: MouseEvent) => {
      this.drag = false;
      const c = `Mouse${e.button}`;
      if (this.keys.delete(c)) return;
      this.onKey(c, false);
    });
    el.addEventListener('contextmenu', (e) => e.preventDefault());
    // Kilit yoksa (tarayıcı izin vermediyse) basılı tutup sürükleyerek bakılır.
    d.addEventListener('mousemove', (e) => {
      if (!this.enabled || this.touch || !(this.locked || this.drag || this.free)) return;
      const x = e.movementX;
      const y = e.movementY;
      if (this.free && !this.locked) this.edge = [band(e.clientX / innerWidth), band(e.clientY / innerHeight)];
      if (this.capture) {
        this.capture(x, y);
        return;
      }
      if (this.real(Math.hypot(x, y))) this.turn(x * 0.0023, y * 0.0023);
    });
    el.addEventListener(
      'wheel',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        const d = clamp(e.deltaY * (e.deltaMode ? 33 : 1), -120, 120);
        const w = this.wheel;
        const now = performance.now() / 1000;
        if (!e.ctrlKey) {
          /* dokunmatik yüzeyde bakarken kayan parmak kamerayı oynatmasın: küçük adımlar birikince sayılır */ if (
            now - w.t > 0.3 ||
            w.sum * d < 0
          )
            w.sum = 0;
          w.t = now;
          if (Math.abs(d) < 40 && this.lookT < 0.15) {
            w.sum = 0;
            return;
          }
          w.sum += d;
          if (Math.abs(w.sum) < 32) return;
        }
        this.onZoom(Math.exp(d * (e.ctrlKey ? 0.006 : 0.0012)));
      },
      { passive: false },
    );
    el.addEventListener(
      'touchstart',
      (e) => {
        if (!this.enabled) return;
        e.preventDefault();
        for (const t of e.changedTouches) {
          const f = { id: t.identifier, x: t.clientX, y: t.clientY };
          if ((settings.lefty ? innerWidth - t.clientX : t.clientX) < innerWidth * 0.42 && this.stick.id < 0) {
            this.stick = { x: 0, y: 0, id: t.identifier, ox: t.clientX, oy: t.clientY };
            this.onStick(0, 0, t.clientX, t.clientY, true);
          } else if (this.look.id < 0) this.look = f;
          else if (this.pinch.id < 0) this.pinch = f;
        }
      },
      { passive: false },
    );
    el.addEventListener(
      'touchmove',
      (e) => {
        e.preventDefault();
        const { look: a, pinch: b } = this;
        const two = a.id >= 0 && b.id >= 0;
        const gap = Math.hypot(a.x - b.x, a.y - b.y);
        for (const t of e.changedTouches) {
          if (t.identifier === this.stick.id) {
            let x = (t.clientX - this.stick.ox) / 56;
            let y = (t.clientY - this.stick.oy) / 56;
            const l = Math.hypot(x, y);
            if (l > 1) {
              x /= l;
              y /= l;
            }
            this.stick.x = x;
            this.stick.y = y;
            this.onStick(x, y, this.stick.ox, this.stick.oy, true);
            continue;
          }
          const f = t.identifier === a.id ? a : t.identifier === b.id ? b : null;
          if (!f) continue;
          if (!two && f === a) this.turn((t.clientX - a.x) * 0.0062, (t.clientY - a.y) * 0.0062, settings.sensT);
          f.x = t.clientX;
          f.y = t.clientY;
        }
        if (two) {
          const now = Math.hypot(a.x - b.x, a.y - b.y);
          if (gap > 20 && now > 20) this.onZoom(gap / now);
        }
      },
      { passive: false },
    );
    const end = (e: TouchEvent) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stick.id) {
          this.stick = { x: 0, y: 0, id: -1, ox: 0, oy: 0 };
          this.onStick(0, 0, 0, 0, false);
        }
        if (t.identifier === this.pinch.id) this.pinch.id = -1;
        if (t.identifier === this.look.id) {
          this.look = { ...this.pinch };
          this.pinch.id = -1;
        }
      }
    };
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
  }
  private press(code: string, a: Action | undefined) {
    this.keys.add(code);
    if (a === 'dash') this.dash();
    if (a === 'sprint' && settings.runLock) this.run = !this.run;
    if (settings.tap2 && (a === 'fwd' || a === 'back' || a === 'left' || a === 'right')) {
      const now = performance.now() / 1000;
      if (this.tapped.a === a && now - this.tapped.t < 0.27) {
        this.dash();
        this.tapped.t = -9;
      } else this.tapped = { a, t: now };
    }
  }
  /** Atılma isteği. */
  dash() {
    this.pulse = PULSE;
  }
  /** Tarayıcıların imleç kilidinde ara sıra ürettiği sahte büyük sıçramayı ve kilit anındaki ilk hareketi ayıklar. */
  private real(m: number) {
    const ok = performance.now() - this.lockAt > 40 && !(m > 260 && m > this.flow * 7 + 90);
    this.flow += ((ok ? m : this.flow) - this.flow) * 0.35;
    return ok;
  }
  setTouch(v: boolean) {
    if (v === this.touch) return;
    this.touch = v;
    this.onTouch(v);
  }
  get locked() {
    return document.pointerLockElement === this.el;
  }
  /** Esc'den hemen sonra tarayıcı kilidi bir saniye kadar reddeder; oyuncu yeniden tıklamak zorunda kalmasın diye bir kez daha denenir. */
  async lock(again = true) {
    if (this.touch || this.locked) return;
    try {
      await (this.el.requestPointerLock as any)({ unadjustedMovement: true });
    } catch {
      try {
        await this.el.requestPointerLock();
      } catch {
        if (again)
          setTimeout(() => {
            if (this.enabled && document.hasFocus()) void this.lock(false);
          }, 1350);
        else if (++this.misses > 1) this.free = true; /* kilit olmadan da oynanır */
      }
    }
  }
  release() {
    this.keys.clear();
    this.run = false;
    this.pulse = 0;
    this.touchBtn = 0;
    this.capture = null;
    this.stick = { x: 0, y: 0, id: -1, ox: 0, oy: 0 };
    this.look.id = this.pinch.id = -1;
    this.drag = false;
    this.lean = 0;
    this.onStick(0, 0, 0, 0, false);
    if (document.pointerLockElement) document.exitPointerLock();
  }
  private turn(x: number, y: number, k = 1) {
    const S = settings;
    const s = S.sens * k;
    this.yaw = wrapPi(this.yaw - x * s * (S.invertX ? -1 : 1));
    this.pitch = clamp(this.pitch - y * s * S.sensY * (S.invert ? -1 : 1), -1.5, 1.45);
    this.idle = this.lookT = 0;
  }
  private pad(dt: number) {
    const p = navigator.getGamepads?.().find((g) => g?.connected && g.mapping === 'standard');
    this.padBtn = 0;
    if (!p) return null;
    const b = (i: number) => p.buttons[i]?.pressed;
    const x = curve(p.axes[2]!, 1.7);
    const y = curve(p.axes[3]!, 1.7);
    if (x || y) this.turn(x * dt * 3.6, y * dt * 2.4, settings.sensP);
    const z = !!b(11);
    if (z && !this.zoomed) this.onZoom(0);
    this.zoomed = z;
    this.padBtn =
      (b(0) ? Btn.up : 0) |
      (b(1) ? Btn.down : 0) |
      (b(2) ? Btn.use : 0) |
      (b(3) ? Btn.dance : 0) |
      (b(5) || b(10) ? Btn.sprint : 0) |
      (b(7) ? Btn.attack : 0) |
      (b(6) ? Btn.guard : 0) |
      (b(13) ? Btn.warm : 0) |
      (b(4) ? Btn.dash : 0);
    return [curve(p.axes[0]!), -curve(p.axes[1]!)] as const;
  }
  poll(dt: number) {
    this.idle += dt;
    this.lookT += dt;
    this.lean = 0;
    if (!this.enabled) {
      this.fwd = this.right = this.btn = 0;
      return;
    }
    let f = 0;
    let r = 0;
    let b = this.touchBtn;
    for (const c of this.keys) {
      const a = actionOf(c);
      if (!a) continue;
      if (a === 'fwd') f = Math.min(1, f + 1);
      else if (a === 'back') f = Math.max(-1, f - 1);
      else if (a === 'right') r = Math.min(1, r + 1);
      else if (a === 'left') r = Math.max(-1, r - 1);
      else if (a !== 'sprint' || !settings.runLock) b |= BITS[a] ?? 0;
    }
    if (this.run && settings.runLock) b |= Btn.sprint;
    if ((this.pulse -= dt) > 0) b |= Btn.dash;
    this.rest = this.look.id >= 0 ? 0 : this.rest + dt;
    if (this.stick.id >= 0) {
      f = -this.stick.y;
      r = this.stick.x;
      if (this.rest > 0.5 && f > -0.35) this.lean = r * Math.abs(r) * 1.1 * Math.min(1, (this.rest - 0.5) * 2);
    }
    if (this.free && !this.locked && !this.capture && (this.edge[0] || this.edge[1]))
      this.turn(this.edge[0]! * dt * 2.1, this.edge[1]! * dt * 1.1);
    const p = this.pad(dt);
    if (p && (p[0] || p[1])) {
      r = p[0];
      f = p[1];
    }
    this.fwd = clamp(f, -1, 1);
    this.right = clamp(r, -1, 1);
    this.btn = b | this.padBtn;
    if (f || r || b) this.idle = 0;
  }
}

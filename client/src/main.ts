// Uygulama akışı: açılış ekranı → doğum → oyun → Yaşam Kartı. Motor ve dünya, isim yazılırken hazırlanır.
import './ui/ui.css';
import { Mode } from '../../shared/actions.ts';
import { World } from '../../shared/world.ts';
import { Sound } from './audio/engine.ts';
import { Crew } from './bee/crew.ts';
import { checkPrograms, initGL, programs, stats } from './engine/gl.ts';
import { detectQuality, tune } from './engine/quality.ts';
import { GameClient } from './game/game.ts';
import { buzz } from './game/haptics.ts';
import { actionOf } from './game/keys.ts';
import { type Card, Session } from './game/session.ts';
import { language, onLanguageChange, t } from './i18n/index.ts';
import { Net } from './net/net.ts';
import { Backdrop, meadowOnly } from './ui/backdrop.ts';
import { EndScreen } from './ui/card.ts';
import { h, show, text } from './ui/dom.ts';
import { Hud } from './ui/hud.ts';
import { Menu } from './ui/menu.ts';
import { closeSheet, pauseSheet, sheetOpen } from './ui/panels.ts';
import { change, DIST, load, onSettings, save, settings } from './ui/store.ts';
import { TouchPad } from './ui/touch.ts';
import { Wheel } from './ui/wheel.ts';
import { palette } from './world/effects.ts';

type State = 'menu' | 'joining' | 'play' | 'dead';
const q = new URLSearchParams(location.search);
const canvas = document.getElementById('c') as HTMLCanvasElement;
const pause = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
const meter = h('div', 'fpsm', { 'aria-hidden': 'true' });
const veil = h('div', '', { id: 'veil' }, h('p'));
const cover = (on: boolean, m = '') => {
  text(veil.firstElementChild as HTMLElement, m);
  veil.classList.toggle('on', on);
};

/** Language and title of the page. */
function labelPage() {
  document.documentElement.lang = language();
  document.title = `COLONYTE: ${t('menu.tagline')}`;
}

async function boot() {
  const t0 = performance.now();
  const auto = q.get('auto');
  const manual = q.has('manual');
  labelPage();
  document.body.append(veil, meter);
  show(meter, false);
  if (auto !== null) cover(true, t('app.loading'));
  const setTouch = (v: boolean) => document.documentElement.classList.toggle('touch', v);
  setTouch(matchMedia('(pointer:coarse)').matches);
  if (!initGL(canvas)) {
    cover(true, t('app.noWebgl'));
    return;
  }
  const tier = detectQuality(q.get('q') ?? (settings.quality || null), load('strain') === '1');
  const quality = tune(tier, settings);
  const net = new Net(Number(q.get('lag') ?? 0));
  const sound = new Sound();
  let world: World | null = null;
  let game: GameClient | null = null;
  let hud: Hud | null = null;
  let pad: TouchPad | null = null;
  let state: State = 'menu';
  let back: Backdrop | null = null;
  let covered = 0;
  const session = new Session(
    net,
    `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`,
    () => world?.digest ?? null,
  );
  const menu = new Menu(session);
  const wheel = new Wheel((k) => {
    session.signal(k);
    if (game?.self) sound.cue('sig', k);
  });
  if (auto === null) meadowOnly();
  else menu.close();
  session.connect();

  // ---- modeller ve dünya: menü açıkken parça parça ----
  await pause();
  const crew = await Crew.load(quality, (d, n) => menu.progress((d / n) * 0.72));
  back = new Backdrop(crew, quality);
  back.pick(menu.side);
  menu.onSide = (k) => back!.pick(k);
  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if (settings.fps && now - last < 1000 / settings.fps - 2) return;
    const raw = (now - last) / 1000;
    const dt = Math.min(0.1, raw);
    last = now;
    if (manual) return;
    frame(dt, raw * 1000);
  };
  requestAnimationFrame(loop);
  await pause();
  world = new World();
  menu.progress(0.82);
  await pause();
  const G = (game = new GameClient(canvas, quality, crew, world, net));
  const end = new EndScreen(back, session);
  const I = G.input;
  if (q.has('day')) G.scene.force.day = Number(q.get('day'));
  if (q.has('season')) G.scene.force.season = Number(q.get('season'));
  if (auto === null)
    for (let i = 0; i < programs.length; i++) {
      programs[i]!.use();
      if (i % 5 === 4) {
        menu.progress(0.84 + 0.15 * (i / programs.length));
        await pause();
      }
    }
  const H = (hud = new Hud(G, session));
  const P = (pad = new TouchPad(I));
  H.onCue = (n, v) => {
    sound.cue(n, v);
    buzz(n === 'end2' ? 'end' : n, v);
  };
  G.onBeat = (k) => {
    sound.cue('beat', k);
    buzz('beat', k);
  };
  H.choice.onTake = (i) => {
    sound.cue('tap');
    net.send({ t: 'take', i });
  };
  H.choice.onPick = (k) => {
    sound.cue('perk');
    net.send({ t: 'pick', k });
  };
  H.onSkip = () => {
    sound.cue('tap');
    net.send({ t: 'skip' });
  };
  G.onDash = () => {
    sound.cue('dash');
    buzz('dash');
  };
  onSettings(() => {
    const S = settings;
    const C = G.cam;
    const on = S.shake && !S.calm;
    G.shakeOn = on;
    C.force = S.shakeK;
    C.reach = S.dist;
    C.wide = S.fov;
    C.high = S.height;
    C.aside = S.side;
    C.soft = S.soft;
    C.rush = S.calm ? 0 : S.rush;
    C.bank = on ? S.bank : 0;
    G.res = S.res;
    G.fx.bloom = S.bloom;
    G.fx.light = S.light;
    palette(S.cb);
    if (!S.auto) G.gov.scale = 1;
    G.gov.target = S.fps ? Math.max(16.7, 1000 / S.fps) : 16.7;
    show(meter, S.meter);
    const n = tune(tier, S);
    if (n.dof !== quality.dof || n.cascades !== quality.cascades || n.shadow !== quality.shadow) {
      quality.dof = n.dof;
      quality.cascades = n.cascades;
      quality.shadow = n.shadow;
      G.pipe.setQuality(quality);
    }
  });
  I.onZoom = (k) =>
    change({
      dist: k
        ? Math.min(DIST[1], Math.max(DIST[0], settings.dist * k))
        : ([0.7, 1, 1.35, 1.8].find((d) => d > settings.dist + 0.05) ?? 0.7),
    });
  onLanguageChange(() => {
    labelPage();
    menu.build();
  });
  const lockTip = h('div', 'tip sh', { style: 'bottom:auto;top:58%' });
  H.root.append(lockTip);
  show(lockTip, false);

  // Ölçer: kare hızı, kare süresi, ağ gecikmesi.
  let mN = 0;
  let mT = 0;
  const measure = (ms: number) => {
    if (!settings.meter || !ms) return;
    mN++;
    mT += ms;
    if (mT < 500) return;
    const a = mT / mN;
    text(
      meter,
      `${Math.round(1000 / a)} fps · ${a.toFixed(1)} ms · ${Math.round(net.rtt)} ms ${t('settings.latency')} · ${G.canvas.width}×${G.canvas.height}`,
    );
    mN = mT = 0;
  };

  // ---- durumlar ----
  const playing = () => state === 'play';
  const live = () => playing() && !sheetOpen() && !end.open;
  const focus = () => {
    I.enabled = true;
    if (!I.touch) void I.lock();
  };
  const enter = () => {
    state = 'play';
    sound.menu = false;
    menu.close();
    H.show(true);
    P.show(I.touch);
    I.enabled = true;
  };
  const toMenu = () => {
    state = 'menu';
    G.stop();
    I.release();
    H.show(false);
    H.status('');
    P.show(false);
    wheel.hide();
    end.hide();
    sound.menu = true;
    G.visionOn = false;
    menu.open();
    menu.refresh();
    cover(false);
  };
  const stop = () => {
    if (!playing() || sheetOpen() || end.open) return;
    wheel.hide();
    I.release();
    I.enabled = false;
    P.show(false);
    sound.cue('tap');
    pauseSheet(
      session,
      () => {
        sound.cue('tap');
        if (playing()) {
          P.show(I.touch);
          focus();
        }
      },
      () => {
        sound.cue('tap');
        session.leave();
        toMenu();
      },
    );
  };
  menu.onTap = end.onUi = () => sound.cue('tap');
  menu.onPlay = (name, side) => {
    state = 'joining';
    if (!I.touch) void I.lock();
    session.play(name, side);
  };
  H.onHere = () => {
    H.status('');
    session.resume();
  };
  session.onPeek = () => menu.refresh();
  session.onRefused = (why) => {
    toMenu();
    menu.say(t(why === 'full' ? 'app.serverFull' : 'menu.hornetsFull'), true);
  };
  session.onStatus = (s) => {
    menu.refresh();
    if (s === 'version') {
      cover(true, t('app.updated'));
      return;
    }
    if (state === 'menu') return;
    if (s === 'offline') {
      H.status(t('app.connectionLost'));
      wheel.hide();
    } else if (s === 'other') {
      I.release();
      I.enabled = false;
      P.show(false);
      H.status(t('app.openedElsewhere'), true);
    } else if (s === 'online') H.status('');
  };
  session.onWelcome = (m) => {
    cover(true);
    covered = 0.45;
    const fresh = state !== 'play' || end.open;
    end.hide();
    closeSheet(true);
    H.status('');
    G.start(m.yaw);
    enter();
    if (fresh) sound.cue('born');
    if (!I.touch && !I.locked && document.hasFocus() && auto === null) void I.lock();
  };
  net.listen('missed', (m: { card: Card }) => {
    setTimeout(() => {
      I.release();
      I.enabled = false;
      P.show(false);
      void end.show(m.card, true, () => {
        P.show(I.touch);
        focus();
      });
    }, 700);
  });
  net.listen('death', (m: { card: Card }) => {
    state = 'dead';
    closeSheet(true);
    wheel.hide();
    P.show(false);
    G.visionOn = false;
    I.enabled = false;
    sound.cue('end');
    H.show(false);
    setTimeout(
      () => {
        if (state !== 'dead') return;
        I.release();
        void end.show(m.card);
      },
      manual ? 300 : 3600,
    );
  });

  // ---- girdi ----
  I.onLock = (on) => {
    if (!on && live() && I.enabled && !wheel.open) stop();
  };
  I.onTouch = (v) => {
    setTouch(v);
    if (state === 'play') P.show(v && !sheetOpen());
  };
  let giving = 0;
  I.onKey = (code, down) => {
    if (sheetOpen() || end.open || state !== 'play') return false;
    const s = net.self;
    const act = actionOf(code);
    if (act === 'wheel') {
      if (down) {
        wheel.show(false);
        I.capture = (x, y) => wheel.move(x, y);
      } else {
        I.capture = null;
        wheel.release();
      }
      return true;
    }
    if (!down) {
      if (act === 'give') clearTimeout(giving);
      return false;
    }
    if (/^Digit[1-3]$/.test(code) && !wheel.open && H.choice.take(Number(code[5]) - 1)) return true;
    if (/^Digit[1-6]$/.test(code)) {
      wheel.fire(Number(code[5]) - 1);
      wheel.hide();
      I.capture = null;
      return true;
    }
    if (act === 'skip') {
      H.onSkip();
      return true;
    }
    if (act === 'vision') {
      G.visionOn = !G.visionOn;
      sound.cue('tap');
      return true;
    }
    if (act === 'colony') {
      H.toggleColony();
      return true;
    }
    if (act === 'pause') {
      if (wheel.open) {
        I.capture = null;
        wheel.hide();
      } else stop();
      return true;
    }
    if (s && s.hp <= 0 && s.mode !== Mode.dead) {
      if (act === 'use') {
        H.help();
        return true;
      }
      if (act === 'give') {
        giving = window.setTimeout(() => session.giveUp(), 900);
        return true;
      }
    }
    return false;
  };
  P.onPause = stop;
  P.onVision = () => {
    G.visionOn = !G.visionOn;
    sound.cue('tap');
  };
  P.onWheel = () => {
    if (wheel.open) wheel.hide();
    else wheel.show(true);
  };
  P.onColony = () => H.toggleColony();
  // Kovan dışında sekme yanlışlıkla kapanmasın (geliştirmede sormaz).
  if (!import.meta.env?.DEV)
    addEventListener('beforeunload', (e) => {
      if (playing() && net.self && !(net.self.flags & 2) && net.self.hp > 0) e.preventDefault();
    });

  // ---- kare ----
  function frame(dt: number, rawMs: number) {
    if (state === 'menu' || state === 'joining') {
      if (!sheetOpen() || dt < 0.05) back!.draw(dt);
      sound.update(dt, null);
      return;
    }
    if (!game) return;
    const G = game;
    G.frame(dt);
    measure(rawMs);
    if (rawMs && settings.auto && G.gov.tick(rawMs) === false && G.gov.strain === 7 && !settings.quality)
      save('strain', '1');
    hud!.update(dt);
    sound.update(dt, G);
    if (covered > 0 && net.combReady && G.net.self && (covered -= dt) <= 0) cover(false);
    const s = net.self;
    show(lockTip, live() && !I.touch && !I.locked && !I.free && auto === null);
    if (!lockTip.hidden) text(lockTip, t('app.clickToLook'));
    if (s && I.touch && playing()) {
      let hurt = false;
      for (const [id] of net.remotes) {
        const p = G.seen(id);
        if (p && p.mode === Mode.down && Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z) < 5) hurt = true;
      }
      pad!.update(
        s,
        G.assist.foe !== null,
        hurt,
        hud!.canLand,
        G.visionOn,
        hud!.lift,
        G.guide.duty?.k === 'warm',
        G.threats.aim !== null,
        G.pred.body.dash,
      );
    }
  }
  back.draw(0.016);
  menu.setReady();
  const again = session.again();
  if (auto !== null) session.play(auto || 'Misafir', Number(q.get('kind') ?? 0));
  else if (again !== null) {
    state = 'joining';
    session.play(session.name, again);
  }
  Object.assign(window, {
    game: G,
    hud: H,
    session,
    sound,
    menu,
    end,
    back,
    step: (dt: number) => frame(dt, 0),
    stats,
    checkPrograms,
    bootMs: performance.now() - t0,
    ready: true,
  });
}
boot().catch((e) => {
  console.error(e);
  cover(true, String((e as Error).message ?? e).slice(0, 300));
});

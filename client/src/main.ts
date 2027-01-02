// Start of the app. Engine and world are prepared while the player types a name in the menu.

import './ui/ui.css';
import { SIDES } from '../../shared/lineage.ts';
import { describeVersion } from '../../shared/page-version.ts';
import { PROTOCOL } from '../../shared/protocol.ts';
import { World } from '../../shared/world.ts';
import { Sound } from './audio/engine.ts';
import { Crew } from './bee/crew.ts';
import { goToCouchOnTv } from './couch/entrance.ts';
import { checkPrograms, initGL, programs, stats } from './engine/gl.ts';
import { detectQuality, tune } from './engine/quality.ts';
import { watchAchievements } from './game/achievements.ts';
import { watchDevices } from './game/device.ts';
import { GameClient } from './game/game.ts';
import { couch, isHalf, seat } from './game/seat.ts';
import { Session } from './game/session.ts';
import { SettingsSync } from './game/settings-sync.ts';
import { onLanguageChange, t } from './i18n/index.ts';
import { App, drawMenu } from './main/app.ts';
import { HalfGuide, whenPlayerIsHere } from './main/half-guide.ts';
import { PadControl } from './main/pad-control.ts';
import { canvas, cover, labelPage, nextFrame, parameters, preparePage } from './main/page.ts';
import { applySettings, zoomCamera } from './main/player-settings.ts';
import { restoreKeys, takeCodeFromAddress } from './net/account-keys.ts';
import { takeLoginFromAddress } from './net/login.ts';
import { Net } from './net/net.ts';
import { openLinksOutside, serverAddress } from './platform/addresses.ts';
import { shell } from './platform/shell.ts';
import { Backdrop, meadowOnly } from './ui/backdrop.ts';
import { EndScreen } from './ui/card.ts';
import { nameOfTwo } from './ui/family/names.ts';
import { Hud } from './ui/hud.ts';
import { WAY_NAMES } from './ui/login/ways.ts';
import { Menu } from './ui/menu.ts';
import { leaveTopWindow } from './ui/pad-focus.ts';
import { LineageWindow } from './ui/panels/lineage-sheet.ts';
import { finishLogin, loginSheet, recoverSheet, updateSheet } from './ui/panels.ts';
import { allKeys, onPerson, restorePeople } from './ui/people.ts';
import { load, loadSettingsOfPerson, onSettings, settings } from './ui/store.ts';
import { TouchPad } from './ui/touch.ts';
import { Wheel } from './ui/wheel.ts';
import { countMilestone } from './usage/analytics.ts';
import { describeArrival, noteArrival } from './usage/arrival.ts';
import { askForConsent } from './usage/consent-bar.ts';
import { watchFlightCheck, watchMilestones } from './usage/milestones.ts';

/** Longest time step of a frame in seconds: after a pause the game does not jump. */
/** Time to read who can open the account now. */
const STRANGE_LOGIN_SECONDS = 16;
const MAX_FRAME_SECONDS = 0.1;
/** Shares of the progress bar at which the steps of loading are done. */
const MODELS_LOADED = 0.72;
const WORLD_READY = 0.82;
const PROGRAMS_START = 0.84;
const PROGRAMS_SHARE = 0.15;
/** Shader programs that are prepared before the menu gets the next frame. */
const PROGRAMS_PER_FRAME = 5;

type DrawFrame = (dt: number, frameMs: number) => void;

/** The address of the connection. It tells the server which version this page is, and how the visit began. */
function connectionAddress() {
  const version = describeVersion({ protocol: PROTOCOL, store: shell?.store ?? '', app: shell?.version ?? '' });
  const values = new URLSearchParams({ ...version, ...describeArrival(noteArrival()) });
  if (couch) values.set('h', couch.screen);
  return `${serverAddress('/ws').replace(/^http/, 'ws')}?${values}`;
}

/** Runs in every frame of the browser, or less often when the player limits the frame rate. */
function runFrames(drawFrame: DrawFrame) {
  let last = performance.now();
  const loop = (now: number) => {
    requestAnimationFrame(loop);
    if (settings.fps && now - last < 1000 / settings.fps - 2) return;
    const seconds = (now - last) / 1000;
    last = now;
    drawFrame(Math.min(MAX_FRAME_SECONDS, seconds), seconds * 1000);
  };
  requestAnimationFrame(loop);
}

/** The first use of a program takes a while: this happens now, in parts, and not in the first frame of the game. */
async function warmUpPrograms(menu: Menu) {
  for (const [i, program] of programs.entries()) {
    program.use();
    if (i % PROGRAMS_PER_FRAME !== PROGRAMS_PER_FRAME - 1) continue;
    menu.progress(PROGRAMS_START + PROGRAMS_SHARE * (i / programs.length));
    await nextFrame();
  }
}

/** Finds the accounts of everybody who plays here when the browser has emptied its storage. */
async function findAccounts(session: Session) {
  if (seat === 2 || allKeys().length) return;
  const people = await restoreKeys();
  // the player may have been faster
  if (!people.length || session.token) return;
  restorePeople(people);
  session.findPerson();
}

/** Opens a window as soon as the server has answered for the first time. */
function openWithServer(net: Net, session: Session, open: () => void) {
  let isWaiting = true;
  net.listen('peek', () => {
    if (isWaiting) open();
    isWaiting = false;
  });
  if (net.open) session.ask();
}

/** On the start screen the insect of the side whose tree is open stands beside the window. */
function createLineageWindow(session: Session, menu: Menu, backdrop: Backdrop, sound: Sound) {
  const lineage = new LineageWindow(session, backdrop);
  lineage.onCue = (name) => sound.cue(name);
  lineage.onOpen = (from) => countMilestone('lineage_opened', { from });
  lineage.onSide = (side) => {
    if (menu.visible) backdrop.pick(SIDES.indexOf(side));
  };
  menu.onLineage = () => {
    const onClose = () => {
      backdrop.pick(menu.side);
      session.ask();
    };
    lineage.open({ behind: 'menu', side: SIDES[menu.side]!, onClose });
  };
  return lineage;
}

/** ?day and ?season fix the time in the meadow. */
function forceTime(game: GameClient) {
  const { force } = game.scene;
  if (parameters.has('day')) force.day = Number(parameters.get('day'));
  if (parameters.has('season')) force.season = Number(parameters.get('season'));
}

async function boot() {
  const startedAt = performance.now();
  const automaticName = parameters.get('auto');
  const isAutomatic = automaticName !== null;
  const isManual = parameters.has('manual');
  const code = takeCodeFromAddress();
  const login = takeLoginFromAddress();
  openLinksOutside(document);
  watchDevices();
  preparePage();
  if (isAutomatic) cover(true, t('app.loading'));
  if (!initGL(canvas)) {
    cover(true, t('app.noWebgl'));
    return;
  }
  const isSlow = load('strain') === '1' || isHalf();
  const baseQuality = detectQuality(parameters.get('q') ?? (settings.quality || null), isSlow);
  const quality = tune(baseQuality, settings);
  const net = new Net(Number(parameters.get('lag') ?? 0));
  const sound = new Sound();
  const padControl = new PadControl(sound);
  let world: World | null = null;
  let runningApp: App | null = null;
  const session = new Session(net, connectionAddress(), () => world?.digest ?? null);
  const menu = new Menu(session);
  const wheel = new Wheel((signal) => {
    session.signal(signal);
    if (net.self) sound.cue('sig', signal);
  });
  session.onSwitch = () => menu.forgetName();
  session.onErased = () => menu.say(t('account.erased'));
  session.onOutdated = () => updateSheet();
  session.onStatus = (status) => {
    menu.refresh();
    if (status === 'version' && !shell) cover(true, t('app.updated'));
  };
  onPerson(() => {
    loadSettingsOfPerson();
    menu.showPerson();
  });
  if (isAutomatic) menu.close();
  else {
    meadowOnly();
    if (couch) new HalfGuide(menu, session, login === 'back');
  }
  if (seat !== 2) askForConsent(document.body);
  new SettingsSync(net, session);
  watchMilestones(net, session);
  watchAchievements(net, session);
  // a window closes, otherwise the pause menu opens
  shell?.onBack?.(() => runningApp?.noticePress() || leaveTopWindow() || (runningApp?.goBack() ?? false));
  session.connect();
  const accountFound = isAutomatic ? Promise.resolve() : findAccounts(session);
  // somebody has come with a code from another device, is back from signing in, or wants to
  const openWindow = (open: () => void) => void accountFound.then(() => openWithServer(net, session, open));
  if (code) openWindow(() => recoverSheet(session, code));
  if (login === 'back') openWindow(() => void whenPlayerIsHere().then(() => finishLogin(session)));
  if (login === 'wanted') openWindow(() => loginSheet(session));

  // ---- models and world, in parts while the menu is open ----
  await nextFrame();
  if (couch && seat) await couch.turnOf(seat);
  const crew = await Crew.load(quality, (done, total) => menu.progress((done / total) * MODELS_LOADED));
  const backdrop = new Backdrop(crew, quality);
  const lineage = createLineageWindow(session, menu, backdrop, sound);
  backdrop.room = () => lineage.room() ?? menu.room();
  backdrop.style = () => session.style;
  backdrop.pick(menu.side);
  menu.onSide = (side) => backdrop.pick(side);
  runFrames((dt, frameMs) => {
    if (isManual) return;
    padControl.update(dt);
    if (runningApp) runningApp.frame(dt, frameMs);
    else drawMenu(backdrop, sound, dt);
  });
  await nextFrame();
  world = new World();
  menu.progress(WORLD_READY);
  await nextFrame();
  const game = new GameClient(canvas, quality, crew, world, net);
  game.family.nameWith = (mate, isWithChild) => nameOfTwo(session.name, mate, isWithChild);
  watchFlightCheck(game.flight);
  lineage.game = game;
  const end = new EndScreen(backdrop, session);
  end.onLineage = (side) => lineage.open({ behind: 'card', side });
  forceTime(game);
  if (!isAutomatic) await warmUpPrograms(menu);

  const hud = new Hud(game, session);
  session.onStrangeLogin = (logins) => {
    const ways = logins.map(({ way }) => t(WAY_NAMES[way])).join(', ');
    hud.toast(t('login.strange', { ways }), 'key', 'bad', STRANGE_LOGIN_SECONDS, 'login');
  };
  const pad = new TouchPad(game.input);
  const parts = { net, session, sound, game, hud, pad, menu, wheel, end, backdrop, lineage };
  const app = new App(parts, { isAutomatic, isManual });
  runningApp = app;
  padControl.attach(app);
  onSettings(() => applySettings(game, baseQuality, quality));
  game.input.onZoom = zoomCamera;
  onLanguageChange(() => {
    labelPage();
    menu.build();
  });

  backdrop.draw(0.016);
  await accountFound;
  menu.setReady();
  if (couch && seat) couch.tellReady(seat);
  countMilestone('game_ready', {
    load_seconds: Math.round((performance.now() - startedAt) / 100) / 10,
    quality: baseQuality.name,
  });
  const lastKind = session.kindToResume();
  if (isAutomatic) session.play(automaticName || 'Guest', Number(parameters.get('kind') ?? 0));
  else if (lastKind !== null && !login) app.startJoining(session.name, lastKind);

  // for tests, the scripts that take pictures, and the console
  Object.assign(window, {
    game,
    hud,
    session,
    sound,
    menu,
    end,
    back: backdrop,
    step: (dt: number) => app.frame(dt, 0),
    stats,
    checkPrograms,
    bootMs: performance.now() - startedAt,
    ready: true,
  });
}

if (!goToCouchOnTv())
  boot().catch((error) => {
    console.error(error);
    cover(true, String((error as Error).message ?? error).slice(0, 300));
  });

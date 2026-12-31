// The shots of the trailer: how each one is prepared, and how its camera moves. The editor picks the best part of each
// recording (see script.ts), so most of them are a little longer than needed.
import { Act, Mode } from '../../shared/actions.ts';
import { Button, Kind } from '../../shared/constants.ts';
import { BROOD_CELL, inPage } from '../film.ts';
import {
  combView,
  creatureView,
  duelView,
  followView,
  groupView,
  type Move,
  type Point,
  placeView,
  playerView,
} from './cameras.ts';
import { FORMATION_YAW, flyInFormation } from './formation.ts';
import { installPortrait, type PortraitKey, type PortraitPlan } from './portrait.ts';
import type { FilmSet, SetOptions } from './set.ts';

export interface Shot {
  /** Length of the recording, in seconds of the video. */
  seconds: number;
  /** Seconds of the game per second of the video; several values: evenly spread points of a curve. */
  speeds?: number[];
  set?: Partial<SetOptions>;
  /** Brings everything into position while the game runs at its normal speed. */
  prepare(set: FilmSet): Promise<unknown>;
  /** Made by `inPage`. */
  view: string;
  /** Starts the action when the slow motion is on. The recording begins right after it. */
  cue?(set: FilmSet): Promise<unknown>;
  /** Films the whole page with the texts of the game, not only the picture. Page function of the seconds. */
  screenAction?: string;
}

const PATIENCE_MS = 20_000;
/** A cell in the middle of the dance floor. */
const DANCE_CELL = 9600 + 60 * 40 + 30;
/** Direction of the setting and of the rising sun (yaw). */
const SUNSET_YAW = 2.07;
const REVEAL_YAW = 1.55;

const waitUntil = (set: FilmSet, condition: string) =>
  set.page.waitForFunction(condition, undefined, { timeout: PATIENCE_MS, polling: 30 });
const press = (set: FilmSet, ...keys: string[]) => Promise.all(keys.map((key) => set.page.keyboard.down(key)));
const turnTo = (set: FilmSet, yaw: number, pitch = 0) =>
  set.evaluate(`game.input.yaw=${yaw};game.input.pitch=${pitch}`);

/** The comb without marks for the player. */
const HIDE_COMB_MARKS = `for(const [name,value] of [['wantedCell',[-1,0,0,-1]],['selectedCell',-1]])
  Object.defineProperty(game.scene.comb,name,{get:()=>value,set:()=>{}})`;

/** Young bees have not touched a flower yet. */
const CLEAN = { pollen: 0, nectar: 0 };

async function standOnComb(set: FilmSet, cell: number, duty: string, condition: object) {
  await set.command({ cell, duty, set: { ...CLEAN, ...condition } });
  await set.evaluate(HIDE_COMB_MARKS);
  await set.wait(2);
}

/** Flies straight on in a direction. */
async function fly(set: FilmSet, [x, height, z]: Point, yaw: number, keys = ['w']) {
  await set.teleport(x, height, z);
  await turnTo(set, yaw);
  await set.wait(0.5);
  await press(set, ...keys);
  await set.wait(1.2);
}

/** A point relative to the middle of the entrance: to the east, up, and out of the tree. */
async function goToGate(set: FilmSet, [x, y, z]: Point, yaw = Math.PI) {
  const hiveY = await set.evaluate('game.world.hiveY');
  await set.command({ tp: [x, hiveY - 16 + y, z - 640] });
  await turnTo(set, yaw);
  await set.wait(0.6);
}

/** Runs in the page: the player stays at a place, against the wind. */
function hoverAt(x: number, z: number) {
  const { input, predictor } = (window as any).game;
  const poll = input.poll.bind(input);
  const effort = (distance: number) => Math.max(-0.5, Math.min(0.5, distance * 0.2));
  input.poll = (dt: number) => {
    poll(dt);
    const [toX, toZ] = [x - predictor.view.x, z - predictor.view.z];
    const [aheadX, aheadZ] = [-Math.sin(input.yaw), -Math.cos(input.yaw)];
    input.forward = effort(toX * aheadX + toZ * aheadZ);
    input.right = effort(toZ * aheadX - toX * aheadZ);
  };
}

/** In the page: a place in front of the nearest frog, within the reach of its tongue. */
const IN_FRONT_OF_FROG = `(()=>{const {x,z}=game.predictor.view,distance=(a)=>Math.hypot(a.x-x,a.z-z);
  const [frog]=[...game.net.remotes].filter(([,{net}])=>net.kind===${Kind.frog}).map(([id])=>game.seen(id))
    .sort((a,b)=>distance(a)-distance(b));
  return [frog.x+frog.hx*11,frog.y+4,frog.z+frog.hz*11]})()`;

/** Runs in the page: the cell with the most and the biggest larvae in front of the head of a bee that stands on it. */
function cellBelowLarvae() {
  const { comb } = (window as any).game.net;
  const [sides, rows, columns, larva] = [6, 80, 60, 4];
  /** Neighbours: rows up, columns to the right, weight. */
  const seen = [
    [1, 0, 3],
    [2, 0, 3],
    [1, 1, 2],
    [2, 1, 2],
    [2, -1, 1],
    [1, -1, 1],
    [3, 0, 1],
    [3, 1, 1],
    [0, 1, 1],
    [0, -1, 1],
  ] as const;
  let best = 0;
  let bestValue = 0;
  for (let side = 0; side < sides; side++) {
    for (let row = 2; row < rows - 4; row++) {
      for (let column = 2; column < columns - 2; column++) {
        const cell = (side * rows + row) * columns + column;
        let value = 0;
        for (const [up, right, weight] of seen) {
          const content = comb[cell + up * columns + right];
          if ((content & 15) === larva) value += weight * (1 + (content >> 4) / 8);
        }
        if (value > bestValue) [best, bestValue] = [cell, value];
      }
    }
  }
  return best;
}

/** Runs in the page: on every beat the next season with its own weather, with a fast change in between. */
function yearInFourBeats({ scene, weather }: any, seconds: number) {
  const { optics } = window as any;
  const parts = [
    { season: 0.4, day: 0.4, cloud: 0.6, rain: 0.8, fog: 0, snow: 0 },
    { season: 1.5, day: 0.36, cloud: 0.12, rain: 0, fog: 0, snow: 0 },
    { season: 2.45, day: 0.66, cloud: 0.3, rain: 0, fog: 0.08, snow: 0 },
    { season: 3.5, day: 0.42, cloud: 0.4, rain: 0.6, fog: 0.1, snow: 1 },
  ];
  const position = Math.min(parts.length - 0.001, seconds / 0.5);
  const index = Math.floor(position);
  const [now, next] = [parts[index]!, parts[Math.min(parts.length - 1, index + 1)]!];
  const share = optics.ease(((position % 1) - 0.76) / 0.24);
  const value = (key: keyof typeof now) => optics.mix(now[key], next[key], share);
  scene.force.season = value('season');
  scene.force.day = value('day');
  for (const key of ['cloud', 'rain', 'fog', 'snow'] as const) weather[key] = scene.weather[key] = value(key);
  return null;
}

// ---- views ----

const follow = (yaw: number, move: Move) => inPage(followView, yaw, move);
const around = (move: Move) => inPage(playerView, move);
const onComb = (move: Move) => inPage(combView, move);
const at = (origin: Point | 'gate' | 'ground', move: Move) => inPage(placeView, origin, move);
const creature = (kind: number, move: Move, isFixed = false) => inPage(creatureView, kind, move, isFixed);
/** The creatures of a kind that do something, as the page sees them. */
const creaturesWith = (kind: number, act: number) =>
  `[...game.net.remotes.values()].some(({net})=>net.kind===${kind}&&net.act===${act})`;

/** A sunflower that faces the camera, and how far away the flight to it begins (cm). */
const SUNFLOWER = { species: 4, number: 3, distance: 52 };

/** Makes a flower safe. Somebody else fights for it: a victory would give the player a new ability to choose. */
async function clearFlower(set: FilmSet, [x, y, z]: Point) {
  const ambushers = [Kind.mantis, Kind.crab];
  const isTaken = `[...game.net.remotes].some(([id,{net}])=>{const seen=${JSON.stringify(ambushers)}.includes(net.kind)&&game.seen(id);
    return seen&&Math.hypot(seen.x-(${x}),seen.y-(${y}),seen.z-(${z}))<30})`;
  if (!(await set.evaluate(isTaken))) return;
  const [helper] = await set.addActors(['Noah']);
  helper!.command({ tp: [x, y + 6, z], duty: 'free' });
  while (await set.evaluate(isTaken)) {
    for (const kind of ambushers) helper!.command({ slay: kind });
    await set.wait(0.4);
  }
  helper!.command({ tp: [0, 60, 0] });
}

/**
 * The real game with its display, in one language: a forager lands on a sunflower and drinks. In tall formats it is the
 * game on a phone.
 */
const play = (locale: string): Shot => ({
  seconds: 2.6,
  set: { withDisplay: true, detail: 2, pageWidth: 1280, phoneWidth: 430, locale },
  prepare: async (set) => {
    const { species, number, distance } = SUNFLOWER;
    const [x, y, z, yaw] = await set.evaluate(
      `(({x,y,z,nx,nz})=>[x,y,z,Math.atan2(nx,nz)])(game.world.flowers.filter((flower)=>flower.species===${species})[${number}])`,
    );
    const start = { tp: [x + Math.sin(yaw) * distance, y + 6, z + Math.cos(yaw) * distance] };
    await set.command(start);
    await set.wait(0.5);
    await clearFlower(set, [x, y, z]);
    await set.command({ ...start, set: { nectar: 0.2, pollen: 0.3, energy: 78, hp: 100 }, duty: 'nectar' });
    await turnTo(set, yaw, -0.2);
    await set.wait(1.2);
    // no announcements and no lessons for beginners over the picture
    await set.evaluate('hud.fest.clear();hud.fest.push=()=>{}');
    await set.page.addStyleTag({ content: '.tip{visibility:hidden}' });
    await press(set, 'w');
  },
  view: 'null',
  // holds the key to land, and presses it again to drink
  screenAction: `(seconds)=>{
    const change=(type,code)=>document.dispatchEvent(new KeyboardEvent(type,{code,bubbles:true}));
    const {self}=game.net;
    window.playStep??=0;
    if(playStep===0&&seconds>=.1){playStep=1;change('keydown','KeyE')}
    if(playStep===1&&self.mode===${Mode.walk}){playStep=2;window.landedAt=seconds;change('keyup','KeyW');change('keyup','KeyE')}
    if(playStep===2&&seconds>landedAt+.1){playStep=3;change('keydown','KeyE')}
  }`,
});

/** The start screen: a name is typed, and the button is pressed. */
const start = (locale: string, name: string): Shot => ({
  seconds: 2.4,
  set: { withDisplay: true, detail: 2, pageWidth: 1280, phoneWidth: 430, locale, isStartScreen: true },
  prepare: (set) => set.wait(1.6),
  view: 'null',
  screenAction: `(seconds)=>{
    const input=document.querySelector('#name'),button=document.querySelector('.btn.go'),name=${JSON.stringify(name)};
    input.style.caretColor='transparent';
    const letters=Math.max(0,Math.min(name.length,Math.floor((seconds-.25)/.13)));
    if(input.value.length!==letters){input.focus();input.value=name.slice(0,letters);
      input.dispatchEvent(new Event('input',{bubbles:true}))}
    const press=optics.clamp((seconds-1.5)/.1)*(1-optics.clamp((seconds-1.7)/.15));
    button.style.scale=String(1-.05*press);button.style.filter='brightness('+(1+.25*press)+')';
  }`,
});

/** A close-up. Its pictures are smooth without extra pixels. */
const portrait = (seconds: number, plan: PortraitPlan): Shot => ({
  seconds,
  set: { detail: 1 },
  prepare: async (set) => {
    await set.evaluate('film.running=false');
    await set.page.evaluate(installPortrait, plan);
  },
  view: 'null',
});

/** The camera comes nearer to the face of the hornet. */
const hornetKeys = (from: Point, to: Point): PortraitKey[] => [
  { at: 0, camera: [-11, 0.2, 1.8], target: from, fov: 16, lens: 0.1, focus: [-1.6, 0.1, 0.35], motion: 0.8 },
  { at: 1.6, camera: [-10.5, 0.4, 2.6], target: to, fov: 10, lens: 0.1, focus: [-1.7, 0.1, 0.35], motion: 0.8 },
];

export const SHOTS = {
  // ---- close-ups ----
  face: portrait(4.2, {
    species: 0,
    samples: 24,
    wide: [
      {
        at: 0,
        camera: [-9.4, 0.9, 4.6],
        target: [-0.1, 0.1, -0.9],
        fov: 16,
        lens: 0.1,
        focus: [-1.5, 0.1, 0.4],
        motion: 0.7,
      },
      {
        at: 3,
        camera: [-10.4, 0.4, 2.6],
        target: [-0.4, 0, -1.1],
        fov: 13.5,
        lens: 0.1,
        focus: [-1.5, 0.1, 0.4],
        motion: 0.5,
      },
      {
        at: 4,
        camera: [-8.5, 0.6, 7],
        target: [-1.2, 0.2, 0.75],
        fov: 0.6,
        lens: 0.01,
        focus: [-1.2, 0.2, 0.75],
        motion: 0.01,
      },
    ],
    tall: [
      {
        at: 0,
        camera: [-9.4, 0.9, 4.6],
        target: [-1, 0.75, 0.1],
        fov: 15,
        lens: 0.1,
        focus: [-1.5, 0.1, 0.4],
        motion: 0.7,
      },
      {
        at: 3,
        camera: [-10.4, 0.4, 2.6],
        target: [-1.1, 0.6, 0.1],
        fov: 12.5,
        lens: 0.1,
        focus: [-1.5, 0.1, 0.4],
        motion: 0.5,
      },
      {
        at: 4,
        camera: [-8.5, 0.6, 7],
        target: [-1.2, 0.2, 0.75],
        fov: 0.6,
        lens: 0.01,
        focus: [-1.2, 0.2, 0.75],
        motion: 0.01,
      },
    ],
  }),
  hornetFace: portrait(1.6, {
    species: 1,
    samples: 24,
    aside: 0.1,
    wide: hornetKeys([-1, -0.15, 0], [-1.3, -0.1, 0.1]),
    // the text stands above the face
    tall: hornetKeys([-1, 0.25, 0], [-1.3, 0.14, 0.1]),
  }),
  hero: portrait(6.4, { species: 0, samples: 16, approach: 0.008 }),

  // ---- the page, in both languages ----
  playEn: play('en-US'),
  playTr: play('tr-TR'),
  startEn: start('en-US', 'Luna'),
  startTr: start('tr-TR', 'Elif'),

  // ---- a life in the hive ----
  hatch: {
    seconds: 2.6,
    speeds: [2.3],
    prepare: async (set) => {
      await set.command({ set: CLEAN });
      await set.evaluate(HIDE_COMB_MARKS);
      await set.wait(2);
      await press(set, 'e');
      await waitUntil(set, 'game.net.self.workProgress>.12');
    },
    view: onComb({
      from: [2.5, -0.4, 1],
      to: [2, -0.15, 0.55],
      look: [0.5, 0.05, 0],
      fov: 0.62,
      aside: 0.13,
      aperture: 0.3,
      seconds: 2.6,
    }),
  },
  nurse: {
    seconds: 1.6,
    prepare: async (set) => {
      const cell = await set.evaluate(`(${cellBelowLarvae})()`);
      await standOnComb(set, cell, 'larva', { age: 5, jelly: 1 });
      await press(set, 'e');
      await set.wait(0.5);
    },
    view: onComb({
      from: [2.7, 1, -0.6],
      to: [2.2, 0.7, -0.2],
      look: [0, 0.5, 0],
      fov: 0.54,
      aside: 0.12,
      aperture: 0.2,
      seconds: 1.6,
    }),
  },
  builder: {
    seconds: 1.6,
    prepare: async (set) => {
      await standOnComb(set, BROOD_CELL - 60 * 24, 'build', { age: 15, wax: 1 });
      await press(set, 'e');
      await set.wait(0.5);
    },
    view: onComb({
      from: [1.2, 1.5, -1.7],
      to: [1.6, 1.3, -1.2],
      look: [0.1, 0.3, 0],
      fov: 0.62,
      aside: 0.06,
      aperture: 0.35,
      seconds: 1.6,
    }),
  },
  guard: {
    seconds: 1.6,
    prepare: async (set) => {
      await goToGate(set, [0, -4, 4]);
      await press(set, 'Control');
      await set.wait(1.4);
      await set.page.keyboard.up('Control');
      await press(set, 'f');
      await set.wait(0.4);
    },
    view: around({
      from: [3.6, 0.7, 2.2],
      to: [2.8, 0.4, 1.4],
      look: [0.2, 0.2, 0],
      fov: 0.62,
      aside: 0.15,
      aperture: 0.25,
      seconds: 1.6,
    }),
  },
  takeoff: {
    seconds: 1.8,
    speeds: [0.8],
    prepare: async (set) => {
      await goToGate(set, [0.2, -0.6, -15]);
      await set.wait(0.6);
    },
    view: at('gate', {
      from: [1.4, 0.6, -18.4],
      to: [0.4, 0, -7],
      look: [0, -0.8, 10],
      fov: 0.8,
      aperture: 0.2,
      focus: [0, 0, -13],
      seconds: 1.8,
      pace: 'easeIn',
    }),
    cue: (set) => press(set, 'w'),
  },

  // ---- the world ----
  reveal: {
    seconds: 4.8,
    speeds: [0.35, 0.8, 1, 1, 1],
    prepare: async (set) => {
      await set.evaluate('game.scene.force.day=.744');
      await fly(set, [-560, 50, 300], REVEAL_YAW);
    },
    view: follow(REVEAL_YAW, {
      from: [-1.9, 0.5, 1],
      to: [-6.2, 1.9, 1.2],
      look: [6, 0.1, -0.4],
      lookTo: [20, 0.6, -1],
      fov: 0.7,
      fovTo: 0.92,
      aperture: 0.1,
      focus: [0, 0, 0],
      seconds: 4.8,
      pace: 'easeOut',
      day: 0.744,
    }),
  },
  seasons: {
    seconds: 2.4,
    prepare: async (set) => {
      await set.teleport(-400, 60, -300);
      await set.wait(1);
    },
    view: `(game,seconds)=>(${inPage(yearInFourBeats)})(game,seconds)||(${at('ground', {
      from: [-520, 36, -350],
      to: [-484, 42, -384],
      look: [0, 135, -700],
      fov: 0.95,
      aperture: 0,
      seconds: 2.4,
      pace: 'even',
    })})(game,seconds)`,
  },
  dance: {
    seconds: 2.6,
    prepare: async (set) => {
      const site = { x: -700, z: 300, sp: 2, q: 5 };
      const followers = await set.addActors(['Ada', 'Noah', 'Elif', 'Yuki']);
      for (const [index, actor] of followers.entries())
        actor.command({ cell: DANCE_CELL + [2, -2, 121, -118][index]!, set: { age: 20 }, duty: 'free' });
      await standOnComb(set, DANCE_CELL, 'free', { site, age: 25 });
      await set.page.keyboard.press('g', { delay: 200 });
      await waitUntil(set, `game.net.self.mode===${Mode.dance}&&game.net.self.act===${Act.waggle}`);
    },
    view: onComb({
      from: [3.6, -2, 2.2],
      to: [2.8, -1.3, 1.2],
      look: [0, 0.25, 0],
      fov: 0.62,
      aside: 0.07,
      aperture: 0.25,
      seconds: 2.6,
    }),
  },

  // ---- the other players ----
  formation: {
    seconds: 4.6,
    prepare: (set) => flyInFormation(set, [395, 60, 446]),
    view: inPage(groupView, FORMATION_YAW, {
      from: [8.6, 0.3, -2.6],
      to: [8.8, 1, 5],
      look: [1.2, 0.2, -0.4],
      lookTo: [0.2, 0.2, 0.6],
      fov: 0.7,
      fovTo: 0.84,
      aperture: 0.08,
      seconds: 4.6,
      day: 0.72,
      tall: {
        from: [9.4, 0.4, -1.8],
        to: [9.4, 1.2, 2.8],
        look: [0.6, 0.1, -0.2],
        lookTo: [0.2, 0.1, 0.3],
        fov: 0.62,
        fovTo: 0.74,
        zoomTall: 1.12,
        liftTall: -0.055,
      },
    }),
  },

  // ---- dangers ----
  mantis: {
    seconds: 2,
    prepare: async (set) => {
      // it sits on a lavender, the bee hovers in front of its head
      const [flower, x, y, z] = await set.evaluate(
        `(({id,x,y,z})=>[id,x,y,z])(game.world.flowers.find((flower)=>flower.species===2&&flower.ny>.5&&
          Math.hypot(flower.x+780,flower.z-280)<200))`,
      );
      const place = { tp: [x + 4.6, y + 4.2, z] };
      await set.command(place);
      await set.wait(0.7);
      await set.command({ ...place, beast: Kind.mantis, at: [-4.6, -2.6, 0], ref: flower });
      await waitUntil(set, creaturesWith(Kind.mantis, Act.guard));
      await set.command(place);
    },
    view: creature(Kind.mantis, {
      from: [4.2, 3.4, 8.4],
      to: [3.8, 3, 7],
      look: [3.1, 2.4, 0],
      fov: 0.7,
      aperture: 0.15,
      seconds: 2,
    }),
  },
  frog: {
    seconds: 2.4,
    prepare: async (set) => {
      await set.teleport(950, 40, 800);
      await set.wait(1);
      const goInFront = async () => {
        const place = await set.evaluate(IN_FRONT_OF_FROG);
        await set.command({ tp: place });
        return place;
      };
      const isAiming = async () => {
        const condition = creaturesWith(Kind.frog, Act.guard);
        const aiming = set.page.waitForFunction(condition, undefined, { timeout: 1500, polling: 30 });
        return aiming.then(() => true).catch(() => false);
      };
      // it may just have jumped to another leaf
      do await goInFront();
      while (!(await isAiming()));
      const [x, , z] = await goInFront();
      await set.page.evaluate(`(${hoverAt})(${x},${z})`);
    },
    view: creature(Kind.frog, {
      from: [10.4, 3.4, 10],
      to: [9, 3, 9.2],
      look: [6.4, 2.6, 0],
      fov: 0.84,
      aperture: 0.12,
      seconds: 2.4,
      // over the shoulder of the frog: the tongue shoots into the depth of the picture
      tall: { from: [-6.4, 5.6, 5.4], to: [-5.4, 5, 4.6], look: [5, 2.9, 0], fov: 0.62, zoomTall: 1 },
    }),
  },
  dragonfly: {
    seconds: 2.4,
    prepare: async (set) => {
      await set.teleport(950, 30, 800);
      await set.wait(0.7);
      await set.command({ beast: Kind.dragonfly, at: [0, 6, -30] });
      await waitUntil(set, creaturesWith(Kind.dragonfly, Act.guard));
    },
    view: inPage(duelView, Kind.dragonfly, {
      from: [-3.6, 0.7, 1.3],
      look: [8, 1.3, 0],
      fov: 0.7,
      aperture: 0.1,
      focus: [4, 1, 0],
      aside: 0.1,
      seconds: 2.4,
      shake: 0.05,
    }),
  },
  web: {
    seconds: 3,
    prepare: async (set) => {
      const [x, y, z] = await set.evaluate('(({x,y,z,nx,nz})=>[x+nx*3,y-2,z+nz*3])(game.world.webs[0])');
      await set.command({ tp: [x, y, z] });
      await set.evaluate('(({nx,nz})=>{game.input.yaw=Math.atan2(nx,nz);game.input.pitch=0})(game.world.webs[0])');
      await set.wait(0.4);
      await press(set, 'w');
      await waitUntil(set, `game.net.self.mode===${Mode.held}`);
      await set.page.keyboard.up('w');
      await set.wait(4.4);
    },
    view: `(game,seconds)=>{const {nx,nz}=game.world.webs[0],{x,y,z}=game.predictor.view;
      return optics.travel({from:[4.6,-.9,2.8],to:[3.9,-.5,2.2],look:[0,.8,0],fov:.74,aperture:.2,seconds:3,aside:.08,lift:.14,liftTall:-.05},seconds,
        ([ahead,up,right])=>[x+nx*ahead-nz*right,y+up,z+nz*ahead+nx*right])}`,
  },

  // ---- battle ----
  siege: {
    seconds: 2.8,
    prepare: async (set) => {
      await goToGate(set, [-1.9, -3.4, -6]);
      const hiveY = await set.evaluate('game.world.hiveY');
      const guards = await set.addActors(['Ada', 'Noah']);
      for (const [index, guard] of guards.entries()) {
        guard.command({ tp: [[1.7, 0.2][index]!, hiveY - 19.6, [-645.5, -644][index]!], duty: 'free' });
        // lands, turns around and raises the forelegs
        guard.role = (seconds) => {
          if (seconds < 1) return { x: 0, y: -1, z: 0, buttons: Button.down, yaw: Math.PI };
          if (seconds < 1.25) return { x: 0, y: 0, z: 1 };
          return { x: 0, y: 0, z: 0, buttons: Button.guard, yaw: Math.PI };
        };
      }
      await press(set, 'Control');
      await set.wait(0.9);
      await set.page.keyboard.up('Control');
      await set.page.keyboard.press('w', { delay: 200 });
      await press(set, 'f');
      const [hornet] = await set.addActors(['Vex'], Kind.hornet);
      const [x, y, z] = [0.5, hiveY - 15.6, -640 + 1];
      const towards = (from: number, to: number) => Math.max(-0.6, Math.min(0.6, (to - from) * 0.09));
      hornet!.command({ tp: [x, y, z + 26], set: { energy: 95, hp: 100, heat: 38 }, duty: 'free' });
      hornet!.role = (_seconds, self) => ({
        x: towards(self.x, x),
        y: towards(self.y, y) * 3,
        z: towards(self.z, z),
        yaw: 0,
      });
      await set.wait(0.2);
    },
    view: `(game,seconds)=>{for(const body of game.others.all())body.flash=0;return (${at('gate', {
      from: [1, -1.4, -13],
      to: [0.6, -1.5, -10.5],
      look: [0, -0.7, 4],
      fov: 0.85,
      aperture: 0.1,
      focus: [0, 0, 1],
      seconds: 2.8,
    })})(game,seconds)}`,
  },
  ball: {
    seconds: 2.6,
    prepare: async (set) => {
      await set.teleport(60, 90, -420);
      await set.wait(0.7);
      await set.command({ hornet: [4, 1, -12], still: 1 });
      await set.wait(0.5);
      await set.command({ ball: 14 });
      await set.wait(0.6);
    },
    view: `(game,seconds)=>(${inPage((game: any, seconds: number, kind: number) => {
      const [ball] = [...game.net.remotes]
        .filter(([, remote]) => remote.net.kind === kind)
        .map(([id]) => game.seen(id))
        .filter(Boolean);
      if (!ball) return null;
      const angle = 3.7 + seconds * 0.5;
      const { optics } = window as any;
      const distance = optics.mix(8, 5.6, optics.ease(seconds / 2.6));
      return optics.frame(
        [ball.x + Math.cos(angle) * distance, ball.y + 0.9, ball.z + Math.sin(angle) * distance],
        [ball.x, ball.y, ball.z],
        0.6,
        { aperture: 0.2, aside: 0.1 },
      );
    }, Kind.hornet)})(game,seconds)`,
  },
  hornet: {
    seconds: 2.4,
    set: { kind: Kind.hornet },
    prepare: (set) => fly(set, [-560, 50, 300], SUNSET_YAW - 0.5),
    view: follow(SUNSET_YAW - 0.5, {
      from: [5.6, 0.2, 2.6],
      to: [4.6, 0.5, -1.8],
      look: [0, 0, 0],
      fov: 0.6,
      aside: 0.12,
      aperture: 0.2,
      seconds: 2.4,
      day: 0.74,
    }),
  },
} satisfies Record<string, Shot>;

export type ShotName = keyof typeof SHOTS;

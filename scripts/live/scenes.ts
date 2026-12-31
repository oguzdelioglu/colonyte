// The scenes: who takes part, how it begins, and what happens when. Every scene is one recording without a cut.
import { Mode } from '../../shared/actions.ts';
import type { Spot } from './crew.ts';
import { roles } from './crew.ts';
import type { Star, Studio } from './studio.ts';

/** The clock of a recording, in seconds since its first picture. */
export interface Clock {
  /** Waits for a moment. */
  at: (seconds: number) => Promise<void>;
  /** Waits until something is true, but not longer than this. */
  until: (isTrue: () => unknown, most: number) => Promise<void>;
  now: () => number;
  /** Notes that something has just happened. The captions of the finished video appear then. */
  cue: (name: string) => void;
}
export type Play = (clock: Clock) => Promise<void>;

export interface Scene {
  seconds: number;
  /** The players whose screens are recorded. */
  stars: { name: string; kind?: number }[];
  /** Brings everybody to the beginning and returns the course of the scene. */
  prepare: (studio: Studio, stars: Star[]) => Promise<Play>;
}

const PARTY = ['Kaan', 'Luna', 'Theo', 'Ada', 'Noah'] as const;
const HELPERS = ['Yuki', 'Mateo', 'Elif', 'Zoé', 'Sofia', 'Jonas'] as const;
const HORNET = 'Vex';

/** Places beside the filmed player: ahead, up, right (cm). */
const PARTY_PLACES: Record<(typeof PARTY)[number], [number, number, number]> = {
  Kaan: [7, 1.2, -3.6],
  Luna: [9, 0.4, 3.4],
  Theo: [13, 2.6, -0.6],
  Ada: [5, -0.6, 5.6],
  Noah: [12, 1.6, 7],
};

const distance = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const pause = (seconds: number) => new Promise((resolve) => setTimeout(resolve, seconds * 1000));

/** The boulder among the daisies, above which the fight takes place: x, z and the height of its top. */
const BOULDER = { x: 85, z: 285, top: 64 };

/** A party meets in the meadow, a hornet attacks one of them, and all of them bring it down together. */
const party: Scene = {
  seconds: 30,
  stars: [{ name: 'Mira' }],
  async prepare({ crew }, [mira, ...others]) {
    if (!mira) throw new Error('The scene needs a player');
    const { pilot } = mira;
    const heading = Math.PI / 2;
    const height = BOULDER.top + 22;
    const start = { x: BOULDER.x + 400, y: height, z: BOULDER.z };
    // whoever has a screen besides Mira plays a role as well
    for (const star of others) crew.join(star);
    await Promise.all([crew.add([...PARTY, ...HELPERS]), crew.add([HORNET], 1)]);
    const hornet = crew.get(HORNET);
    await crew.gather('Kaan', PARTY.slice(1));
    await mira.command({ clear: 1, wx: 'clear', tp: [start.x, start.y, start.z] });
    await pilot.look({ yaw: heading, pitch: -0.05 });
    for (const [index, name] of PARTY.entries()) {
      const actor = crew.get(name);
      const [ahead, up, right] = PARTY_PLACES[name];
      actor.command({ tp: [start.x - ahead, start.y + up, start.z - right] });
      actor.role = roles.escort(mira.place, PARTY_PLACES[name], () => heading, index);
    }
    for (const [index, name] of HELPERS.entries()) {
      const actor = crew.get(name);
      const place = { x: BOULDER.x - 90 + 25 * index, y: height - 8 + 4 * index, z: BOULDER.z - 110 };
      actor.command({ tp: [place.x, place.y, place.z] });
      actor.role = roles.go(() => place, 2.5, 1, mira.place);
    }
    const lair: Spot = { x: BOULDER.x - 16, y: height + 8, z: BOULDER.z + 16 };
    hornet.command({ tp: [lair.x, lair.y, lair.z] });
    hornet.role = roles.go(() => lair, 2.5, 1, mira.place);
    await pause(1.5);

    const arena: Spot = { x: BOULDER.x, y: height - 4, z: BOULDER.z };
    const enemy = crew.place(HORNET);
    const aroundArena = (angle: number, radius: number) => () => ({
      x: arena.x + radius * Math.cos(angle),
      y: arena.y + 3,
      z: arena.z + radius * Math.sin(angle),
    });
    return async ({ at, until, cue }) => {
      await pilot.hold('KeyW');
      await at(0.7);
      crew.get('Kaan').send({ t: 'party', do: 'invite', id: mira.id });
      await at(2.3);
      await mira.accept();
      crew.get('Kaan').signal(5);
      // Luna flies ahead, where the hornet waits
      crew.get('Luna').role = roles.go(() => ({ ...arena, y: arena.y + 6 }), 2);
      hornet.command({ set: { hp: 200 } });
      await at(4);
      await pilot.hold('ShiftLeft');
      await until(() => distance(crew.get('Luna').self!, arena) < 30, 5);
      hornet.role = roles.strike(crew.place('Luna'), 0.4, 0.5);
      await pause(0.3);
      await pilot.pursue(hornet.id);
      await until(() => crew.get('Luna').self!.hp < 95, 2);
      cue('ambush');
      crew.get('Luna').signal(2);
      hornet.role = roles.brawl(
        () => arena,
        () => [mira.place, crew.place('Theo'), crew.place('Ada')],
      );
      for (const [index, name] of PARTY.entries()) crew.get(name).role = roles.strike(enemy, index * 1.26, 1.6);
      await pilot.hold('Mouse0');
      await until(() => hornet.self!.hp < 48, 7);

      // the others make room, and Mira is the first to hold on
      for (const [index, name] of PARTY.entries()) crew.get(name).role = roles.go(aroundArena(index * 1.26, 10));
      hornet.role = roles.writhe(() => arena, 60, 1.5);
      await pilot.release('Mouse0');
      await pilot.hold('KeyF');
      await until(() => mira.isClinging, 3);
      if (!mira.isClinging) console.log('Mira does not hold on');
      cue('ball');
      await pilot.pursue(null);
      await pilot.look({ yaw: heading, pitch: -0.3 });
      await pilot.zoom(0.72);
      await pilot.hold('KeyR');
      hornet.command({ set: { ballTemperature: 41.5, hp: Math.min(46, hornet.self!.hp) } });
      for (const name of [...PARTY, ...HELPERS]) {
        crew.get(name).role = roles.cling(enemy);
        await pause(0.2);
      }
      hornet.role = roles.writhe(() => arena, 2.6);
      await pilot.circle(0.16);
      await until(() => hornet.self!.hp <= 0, 12);
      cue('victory');
      await pilot.release('KeyR', 'KeyF');
      // everybody gathers in front of the player
      const view = mira.yaw() + 0.5;
      await pilot.circle(0);
      await pilot.look({ yaw: view, pitch: -0.02 });
      await pilot.zoom(1.3);
      for (const [index, name] of [...PARTY, ...HELPERS].entries()) {
        const place = [12 + (index % 3) * 5, (index % 4) * 2.2 - 1.5, (index - 5) * 2.7] as const;
        crew.get(name).role = roles.escort(
          mira.place,
          place,
          () => view,
          index,
          () => view + 2.4,
        );
      }
      await pilot.tap('Space', 500);
      crew.get('Kaan').signal(4);
      await pause(0.7);
      crew.get('Luna').signal(4);
      await pause(1);
      await mira.signal(4);
    };
  },
};

/** A stone at the edge of the garden, with nothing tall around it. */
const GARDEN_STONE = { x: -901, z: -713, top: 60 };

/** A hornet raids a group of bees: it seizes one of them and has all the others after it. */
const raid: Scene = {
  seconds: 30,
  stars: [{ name: HORNET, kind: 1 }],
  async prepare({ crew }, [vex]) {
    if (!vex) throw new Error('The scene needs a player');
    const { pilot } = vex;
    const defenders = ['Mira', ...PARTY.filter((name) => name !== 'Luna'), ...HELPERS];
    // a few good catches are missing for the first place
    await vex.command({ gain: 30 });
    await crew.add(['Luna', ...defenders]);
    await crew.gather('Mira', ['Luna', 'Kaan', 'Theo', 'Ada', 'Noah']);
    await crew.rank({ Mira: 41, Kaan: 36, Yuki: 33, Luna: 29, Theo: 24, Sofia: 21, Mateo: 17, Noah: 13, Elif: 9 });
    const { x, z } = GARDEN_STONE;
    const y = GARDEN_STONE.top + 16;
    /** Everybody hovers above the stone. */
    const post = (index: number) => {
      const place = {
        x: x - 40 + 20 * (index % 5),
        y: y + 2 + 6 * (index % 3),
        z: z - 24 + 18 * Math.floor(index / 5),
      };
      return () => place;
    };
    await vex.command({ clear: 1, wx: 'clear', tp: [x + 24, y + 16, z + 270], set: { hp: 100, energy: 100 } });
    await pilot.look({ x, y: y + 6, z });
    const luna = crew.get('Luna');
    luna.command({ tp: [x + 8, y + 5, z + 50] });
    luna.role = roles.go(() => ({ x: x + 8, y: y + 5, z: z + 50 }));
    for (const [index, name] of defenders.entries()) {
      const place = post(index)();
      crew.get(name).command({ tp: [place.x, place.y, place.z] });
      crew.get(name).role = roles.go(post(index));
    }
    await pause(1.5);
    /** The fight stays above the stone: whoever attacks the hornet leaves it no reason to go elsewhere. */
    const near = (value: number, middle: number, range: number) =>
      Math.max(middle - range, Math.min(middle + range, value));
    const target = () => {
      const place = vex.place();
      return place && { ...place, x: near(place.x, x, 45), y: near(place.y, y, 6), z: near(place.z, z, 45) };
    };

    return async ({ until, now, cue }) => {
      await pilot.hold('KeyW');
      await pause(1.5);
      await pilot.pursue(luna.id);
      await until(() => distance(vex.place()!, luna.self!) < 25, 5);
      await pilot.hold('Mouse0');
      luna.signal(2);
      await until(() => luna.self!.hp < 45, 5);
      await pilot.release('Mouse0');
      for (const [index, name] of ['Mira', 'Kaan', 'Theo'].entries())
        crew.get(name).role = roles.strike(target, index * 2.1, 1.7);
      // the grip needs the key to be pressed anew
      const isHolding = () => luna.self!.mode === Mode.held;
      for (let i = 0; i < 12 && !isHolding(); i++) {
        await pilot.tap('KeyF', 120);
        await pause(0.15);
      }
      if (!isHolding()) console.log('Vex holds nobody');
      cue('catch');
      // the end of the prey comes sooner than usual
      luna.command({ set: { heldSeconds: 6.8 } });
      await pilot.pursue(null);
      // it carries the prey once around the stone
      await pilot.look({ yaw: vex.yaw(), pitch: 0.03 });
      await pilot.circle(1.1);
      await pilot.hold('KeyW');
      crew.get('Mira').signal(2);
      await until(() => !isHolding(), 6);
      cue('fight');
      await pilot.circle(0);

      // without its prey the hornet turns round and fights
      for (const [index, name] of ['Mira', 'Kaan', 'Theo', 'Ada', 'Noah'].entries())
        crew.get(name).role = roles.strike(target, index * 1.26, 1.9);
      const reserve = HELPERS.map((name, index) => ({ name, angle: index * 1.05 }));
      for (const { name, angle } of reserve)
        crew.get(name).role = roles.escort(target, [16 * Math.cos(angle), 5, 16 * Math.sin(angle)], () => angle);
      await pilot.release('KeyW');
      await pilot.pursue(crew.get('Mira').id);
      await pilot.hold('Mouse0');
      await until(() => crew.get('Mira').self!.hp < 35, 4);

      const canFight = (name: string) => crew.get(name).self!.hp > 0;
      while (now() < 19) {
        const next = defenders.find((name) => name !== 'Mira' && canFight(name)) ?? 'Mira';
        await pilot.pursue(crew.get(next).id);
        await until(() => !canFight(next) || now() > 19, 4);
      }

      // it breaks away and looks at the ranking of the players
      await pilot.pursue(null);
      await pilot.release('Mouse0');
      await pilot.look({ yaw: 0, pitch: 0.06 });
      await pilot.hold('KeyW');
      for (const [index, name] of defenders.entries())
        crew.get(name).role = roles.escort(
          vex.place,
          // the ranking covers the right side of the screen
          [15 + 5 * (index % 3), 3 * (index % 4) - 2, 3 - 2.6 * index],
          () => 0,
          index,
          () => 2.7,
        );
      await pause(2.2);
      await vex.openRanking();
      cue('league');
    };
  },
};

/** The same fight on the screens of four players at once. */
const squad: Scene = {
  ...party,
  stars: [{ name: 'Mira' }, { name: 'Luna' }, { name: 'Kaan' }, { name: HORNET, kind: 1 }],
};

export const SCENES = { party, raid, squad } satisfies Record<string, Scene>;
export type SceneName = keyof typeof SCENES;

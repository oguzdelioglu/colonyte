import { app } from './app.ts';
import { menu } from './menu.ts';
import { pause } from './pause.ts';
import { settings } from './settings.ts';
import { controls, signals } from './controls.ts';
import { status, actions, markers } from './status.ts';
import { play, notices, tips } from './play.ts';
import { tasks, steps, work } from './tasks.ts';
import { creatures } from './creatures.ts';
import { abilities, jobs, causes, lifeCard } from './life.ts';
import { seasons, places, flowers, compass } from './world.ts';

/** English: the source language. Every other language must have exactly these keys. */
export const en = {
  app,
  menu,
  pause,
  settings,
  controls,
  signals,
  status,
  actions,
  markers,
  play,
  notices,
  tips,
  tasks,
  steps,
  work,
  creatures,
  abilities,
  jobs,
  causes,
  lifeCard,
  seasons,
  places,
  flowers,
  compass,
};

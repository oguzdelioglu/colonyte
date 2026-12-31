import { app } from './app.ts';
import { controls, signals } from './controls.ts';
import { creatures } from './creatures.ts';
import { deeds, league, titles } from './league.ts';
import { abilities, causes, jobs, lifeCard } from './life.ts';
import { menu } from './menu.ts';
import { pause } from './pause.ts';
import { notices, play, tips } from './play.ts';
import { settings } from './settings.ts';
import { actions, markers, status } from './status.ts';
import { steps, tasks, work } from './tasks.ts';
import { compass, flowers, places, seasons } from './world.ts';

/** English: the source language. Every other language must have exactly these keys. */
export const en = {
  app,
  menu,
  league,
  titles,
  deeds,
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

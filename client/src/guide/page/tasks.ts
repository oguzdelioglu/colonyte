// Tables of tasks, abilities and colony events.
import { DOWN_S, JOBS, type Job, PERKS } from '../../../../shared/constants.ts';
import { DUTY_RISK, REWARDS } from '../../../../shared/rules.ts';
import { BREEZE, COBWEB, LIGHTS, MOTHS, SHIFT, STRAY } from '../../../../shared/scenes.ts';
import { STORM, STORM_SECONDS } from '../../../../shared/storm.ts';
import { SYNERGIES, type SynergyName } from '../../../../shared/synergy.ts';
import type { MessageKey } from '../../i18n/types.ts';
import type { IconName } from '../../ui/dom.ts';
import { figure, heading, icon, image, paragraphs, type Row, table } from './html.ts';
import type { Text } from './text.ts';

type TaskName = keyof Text['game']['tasks']['duties'];
type EventName = keyof Text['game']['tasks']['events'];
type Perk = (typeof PERKS)[number];

export const TASKS_OF_JOB: Record<Job, readonly TaskName[]> = {
  cleaner: ['clean', 'groom', 'trash', 'moth', 'snow'],
  nurse: ['feed', 'queen', 'royal', 'give', 'warm', 'thaw'],
  builder: ['build', 'repair', 'honey', 'uncap'],
  guard: ['guard', 'patrol', 'resin', 'ant', 'crab', 'dodge', 'mantis', 'lizard', 'dragonfly'],
  forager: [
    'nectar',
    'pollen',
    'flowers',
    'taste',
    'visit',
    'field',
    'trip',
    'race',
    'dew',
    'dance',
    'follow',
    'water',
    'airing',
  ],
};
const URGENT_TASKS: readonly TaskName[] = ['defend', 'rescue'];
/** The livelier tasks, by the place and the time in which they come, each with its job. */
export const LIVELY_TASKS: Record<'home' | 'outside' | 'night', Partial<Record<TaskName, Job>>> = {
  home: { breeze: 'nurse', hungry: 'nurse', shift: 'builder', inspect: 'guard', beetle: 'cleaner' },
  outside: {
    ...{ young: 'nurse', stray: 'nurse', scout: 'forager' },
    ...{ butterfly: 'forager', cobweb: 'guard', skim: 'forager' },
  },
  night: { lights: 'forager', mothhunt: 'guard' },
};
/** The {n} of an advice. */
const ADVICE_NUMBER: Partial<Record<TaskName, number>> = {
  rescue: DOWN_S,
  breeze: BREEZE.beats,
  shift: SHIFT.patience,
  stray: STRAY.traces,
  cobweb: COBWEB.threads,
  lights: LIGHTS.lights,
  mothhunt: MOTHS.moths,
};
const EVENT_SECONDS: readonly (readonly [EventName, number])[] = [
  ['flow', 180],
  ['ants', 160],
  ['moths', 150],
  ['swarm', 130],
  ['robbers', 150],
  ['storm', STORM_SECONDS],
  ['exodus', 240],
  ['frost', 150],
  ['mouse', 150],
];
const PERK_ICON: Record<Perk, IconName> = {
  wings: 'wing',
  sting: 'sting',
  crop: 'drop',
  warm: 'warm',
  wise: 'book',
  armor: 'guard',
  quick: 'dash',
  thrift: 'bolt',
  scout: 'eye',
  healer: 'heart',
  swift: 'sprint',
};

function dangerOf(task: TaskName, { g, risk }: Text): string {
  if (task === 'field' || task === 'visit') return g('tasks.byZone');
  if (task === 'trip') return `${risk(2)} ${risk(3)}`;
  return risk(DUTY_RISK[task] ?? 1);
}

function taskRow(task: TaskName, text: Text, job?: Job): Row {
  const { g, game, guide, rich } = text;
  const values = { place: g('tasks.farZone') };
  const { title, text: description } = game.tasks.duties[task];
  const advice = task in guide.howTo ? guide.howTo[task as keyof typeof guide.howTo] : '';
  const howTo = advice ? `<span class="how">${rich(advice, { n: ADVICE_NUMBER[task] ?? 0 })}</span>` : '';
  const jobNote = job ? `<span class="job">${rich(game.jobs[job])}</span>` : '';
  return [rich(title, values) + jobNote, `${rich(description, values)} ${howTo}`, dangerOf(task, text)];
}

const tableOf = (rows: readonly Row[], { g }: Text) =>
  table([g('labels.task'), g('labels.whatToDo'), g('labels.danger')], rows, 'duties');

export const taskTable = (tasks: readonly TaskName[], text: Text): string =>
  tableOf(
    tasks.map((task) => taskRow(task, text)),
    text,
  );

/** The livelier tasks: in the hive, in the meadow and at night. */
export function livelyTasks(text: Text): string {
  const { g } = text;
  const section = (place: keyof typeof LIVELY_TASKS, title: string) => {
    const tasks = Object.entries(LIVELY_TASKS[place]) as [TaskName, Job][];
    const rows = tasks.map(([task, job]) => taskRow(task, text, job));
    return heading(`lively-${place}`, title) + tableOf(rows, text);
  };
  return (
    heading('lively', g('lively.title')) +
    paragraphs(g('lively.intro')) +
    figure(image('young', g('lively.youngAlt'), 1280, 640), g('lively.youngCaption')) +
    section('home', g('lively.home')) +
    section('outside', g('lively.outside')) +
    section('night', g('lively.night')) +
    figure(image('lights', g('lively.lightsAlt'), 1280, 640), g('lively.lightsCaption'))
  );
}

/** The tasks of the bees, by job. */
export function taskTables(text: Text): string {
  const { t, game, rich } = text;
  const section = (id: string, title: string, tasks: readonly TaskName[]) =>
    heading(id, title) + taskTable(tasks, text);
  const byJob = JOBS.map((job) => section(`duty-${job}`, rich(game.jobs[job]), TASKS_OF_JOB[job]));
  return byJob.join('') + section('duty-urgent', t('play.urgentTask'), URGENT_TASKS);
}

export function rewardTable({ g, t, risk }: Text): string {
  const rows = ([1, 2, 3] as const).map((level) => {
    const { energy, hp, xp } = REWARDS[level];
    return [risk(level), `+${energy}`, `+${hp}`, `+${xp}`];
  });
  return table([g('labels.danger'), t('status.energy'), t('status.health'), g('labels.skill')], rows, 'num');
}

export function abilityList({ t }: Text): string {
  const items = PERKS.map((perk) => {
    const name = t(`abilities.${perk}` as MessageKey);
    const description = t(`abilities.${perk}Note` as MessageKey);
    return `<li>${icon(PERK_ICON[perk])}<b>${name}</b><span>${description}</span></li>`;
  });
  return `<ul class="perks wide">${items.join('')}</ul>`;
}

/** The pairs of abilities: both symbols, both names and the effect. */
export function synergyList({ t }: Text): string {
  const items = (Object.keys(SYNERGIES) as SynergyName[]).map((name) => {
    const perks = SYNERGIES[name];
    const symbols = perks.map((perk) => icon(PERK_ICON[perk])).join('');
    const names = perks.map((perk) => t(`abilities.${perk}` as MessageKey)).join(' + ');
    const title = t(`synergies.${name}` as MessageKey);
    return `<li class="pair">${symbols}<b>${title}</b><span>${names}: ${t(`synergies.${name}Note` as MessageKey)}</span></li>`;
  });
  return `<ul class="perks wide">${items.join('')}</ul>`;
}

export function eventTable({ g, game, rich, seconds }: Text): string {
  /** In the game two of the texts name the place; the guide speaks of any field. */
  const description = (event: EventName) => {
    if (event === 'flow') return g('events.flow');
    if (event === 'swarm') return g('events.swarm');
    if (event === 'storm') return g('events.storm', { warning: STORM.warning, floor: STORM.floor });
    return rich(game.tasks.events[event].text);
  };
  const rows = EVENT_SECONDS.map(([event, duration]) => [
    rich(game.tasks.events[event].title),
    description(event),
    seconds(duration, 0),
  ]);
  return table([g('events.event'), g('events.what'), g('events.time')], rows);
}

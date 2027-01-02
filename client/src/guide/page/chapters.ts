// The chapters of the guide. Numbers come from the rules of the game, words from the locales.

import { ADVENTURE_NAMES } from '../../../../shared/adventures.ts';
import { chatAge } from '../../../../shared/chat-rules.ts';
import { BROOD } from '../../../../shared/comb.ts';
import {
  AWAY,
  BALL,
  BEE_DAY_S,
  DASH,
  DAY_S,
  DOWN_S,
  HEAT,
  LIFE_DAYS,
  MAX_PERKS,
  MIN_BEES,
  WORLD_HALF,
  YEAR_S,
} from '../../../../shared/constants.ts';
import { GOLD } from '../../../../shared/gold.ts';
import { HAUL_FROM, HAUL_FULL } from '../../../../shared/haul.ts';
import { COMMON_TASKS, CONTESTS } from '../../../../shared/joint.ts';
import { ABILITY_AT, FAIR_LEVELS, PLACE_AT } from '../../../../shared/lineage.ts';
import { MAX_PEOPLE } from '../../../../shared/people.ts';
import { MAX_PLAYERS } from '../../../../shared/places.ts';
import { REPORT_HOURS } from '../../../../shared/reports.ts';
import { NEWCOMER, REST } from '../../../../shared/rules.ts';
import { NIGHT_SHARE } from '../../../../shared/seasons.ts';
import { SURGE } from '../../../../shared/surge.ts';
import { GROUNDS } from '../../../../shared/wild.ts';
import { ZONE_KEYS } from '../../../../shared/world.ts';
import { LANGUAGES } from '../../i18n/languages.ts';
import type { MessageKey } from '../../i18n/types.ts';
import { REPO } from '../../links.ts';
import type { IconName } from '../../ui/dom.ts';
import { bloomCalendar, lifeBar, yearBar } from './charts.ts';
import { controlTable, screenTour } from './controls.ts';
import { creatureCards } from './creatures.ts';
import { familySection } from './family.ts';
import { hornetSection } from './hornet.ts';
import { figure, heading, icon, image, list, note, paragraphs, type Row, steps, table, terms } from './html.ts';
import { leagueSection } from './league.ts';
import { lineageSection } from './lineage.ts';
import { map, ZONES_ON_MAP } from './map.ts';
import { abilityList, eventTable, livelyTasks, rewardTable, synergyList, taskTables } from './tasks.ts';
import type { Text } from './text.ts';
import { togetherSection } from './together.ts';
import { yearSection } from './year.ts';

/** `id` is part of public links: keep it when a title changes. */
export interface Section {
  readonly id: string;
  readonly title: string;
  readonly body: string;
}
export interface Chapter {
  readonly title: string;
  readonly sections: readonly Section[];
}

/** Rest on any surface gives full `REST` energy after about this many seconds. */
const REST_SECONDS = 25;
const STREAK_BONUS = 0.1;
const LEVEL_BONUS = 0.1;
const GUARD_PROTECTION = 0.4;
const COUNTER_DAMAGE = 1.6;
const STING_FROM_BEHIND = 1.5;
const COUNTER_SECONDS = 2.4;
/** Skill needed for each level of a job. */
const LEVEL_SKILL = [1, 2, 3, 4, 5].map((level) => 12 * level * level);
const UNITS_PER_METRE = 100;
const SECONDS_PER_HOUR = 3600;
const PROTECTED_HOURS = NEWCOMER.protectedFor / SECONDS_PER_HOUR;
/** An example of how many bees hold a hornet down. */
const CLINGING_BEES = 5;

function gettingStarted(text: Text): Chapter {
  const { g, t, game, number, percent, minutes, rich } = text;
  const lessons = game.tasks.lessons.map((lesson) => ({ title: rich(lesson.title), text: rich(lesson.text) }));
  const symptoms = [
    [`${t('status.energy')} ↓`, g('survive.energyWhy'), g('survive.energyDo', { limit: REST, seconds: REST_SECONDS })],
    [
      g('survive.cold'),
      g('survive.coldWhy', { takeoff: HEAT.takeoff, sustain: number(HEAT.sustain, 1) }),
      g('survive.coldDo'),
    ],
    [g('survive.hot'), g('survive.hotWhy'), g('survive.hotDo')],
    [g('survive.wet'), g('survive.wetWhy'), g('survive.wetDo')],
    [`${t('status.health')} ↓`, g('survive.healthWhy'), g('survive.healthDo')],
    [g('survive.wings'), g('survive.wingsWhy'), g('survive.wingsDo')],
  ];
  const symptomColumns = [g('survive.symptom'), g('survive.why'), g('labels.whatToDo')];
  return {
    title: g('chapters.start'),
    sections: [
      {
        id: 'start',
        title: g('sections.start'),
        body:
          paragraphs(g('start.intro')) +
          steps(lessons) +
          note(g('start.work')) +
          heading('protection', g('start.protectionTitle')) +
          paragraphs(
            g('start.protection', {
              hours: PROTECTED_HOURS,
              minutes: minutes(NEWCOMER.provoked),
              share: percent(NEWCOMER.damage),
            }),
          ),
      },
      {
        id: 'controls',
        title: t('pause.controls'),
        body:
          controlTable(text) +
          paragraphs(g('controls.note'), g('controls.pause')) +
          heading('gamepad', g('controls.gamepad')) +
          paragraphs(g('controls.pad'), g('controls.padSettings')),
      },
      { id: 'screen', title: g('sections.screen'), body: screenTour(text) },
      { id: 'couch', title: g('sections.couch'), body: sharedScreen(text) },
      {
        id: 'survive',
        title: g('sections.survive'),
        body:
          paragraphs(g('survive.intro')) +
          table(symptomColumns, symptoms, 'sym') +
          note(g('survive.hungerNote')) +
          heading('takeoff', g('survive.takeoffTitle')) +
          paragraphs(g('survive.takeoff')) +
          takeoffTable(text),
      },
      { id: 'news', title: g('sections.news'), body: newsList(text) },
    ],
  };
}

/** What the game says when a bee stays on the ground. */
const takeoffTable = ({ g, t }: Text): string =>
  table(
    [g('survive.message'), g('survive.outcome')],
    [
      [t('flight.cold'), g('survive.coldThen')],
      [t('flight.wet'), g('survive.wetThen')],
      [t('flight.stunned'), g('survive.stunnedThen')],
      [t('flight.tired'), g('survive.tiredThen')],
      [t('flight.clung', { n: CLINGING_BEES }), g('survive.clungThen')],
    ],
    'sym',
  );

/** Two people at one screen, several people in one browser, the profile of a child, and the television. */
const sharedScreen = ({ g, language }: Text): string =>
  paragraphs(g('couch.intro'), g('couch.shared')) +
  figure(image(`couch-${language}`, g('couch.alt'), 1600, 900), g('couch.caption')) +
  heading('devices', g('couch.devicesTitle')) +
  paragraphs(g('couch.devices')) +
  heading('ears', g('couch.earsTitle')) +
  paragraphs(g('couch.ears')) +
  heading('people', g('couch.peopleTitle')) +
  paragraphs(g('couch.people', { n: MAX_PEOPLE })) +
  heading('child', g('couch.childTitle')) +
  paragraphs(g('couch.child')) +
  heading('television', g('couch.tvTitle')) +
  paragraphs(g('couch.tv'));

function cellTable({ g, t, minutes }: Text): string {
  return table(
    [g('cells.cell'), g('cells.looks'), g('cells.use')],
    [
      [g('cells.clean'), g('cells.cleanLooks'), g('cells.cleanUse')],
      [g('cells.dirty'), g('cells.dirtyLooks'), g('cells.dirtyUse')],
      [g('cells.egg'), g('cells.eggLooks'), g('cells.eggUse', { time: minutes(BROOD.egg) })],
      [g('cells.larva'), g('cells.larvaLooks'), g('cells.larvaUse', { time: minutes(BROOD.larva) })],
      [g('cells.capped'), g('cells.cappedLooks'), g('cells.cappedUse', { time: minutes(BROOD.pupa) })],
      [g('cells.royal'), g('cells.royalLooks'), g('cells.royalUse')],
      [t('status.pollen'), g('cells.pollenLooks'), g('cells.pollenUse')],
      [t('status.nectar'), g('cells.nectarLooks'), g('cells.nectarUse')],
      [t('status.honey'), g('cells.honeyLooks'), g('cells.honeyUse')],
      [g('cells.worn'), g('cells.wornLooks'), g('cells.wornUse')],
    ],
  );
}

/** On which side of which comb a goal is. */
function hiveWay({ g, t, language }: Text): string {
  const names = {
    behind: t('combs.behind'),
    left: t('combs.left'),
    middle: t('combs.middle'),
    right: t('combs.right'),
  };
  return (
    paragraphs(g('way.intro')) +
    figure(image(`combs-${language}`, g('way.alt'), 1600, 900), g('way.caption')) +
    paragraphs(g('way.mark', names), g('way.map'))
  );
}

function danceDiagram({ g }: Text): string {
  const diagram = [
    '<path class="loop" d="M120 160C60 160 40 40 120 40M120 160c60 0 80-120 0-120"/>',
    '<path class="run" d="M120 160q8-10 0-20t0-20 0-20 0-20 0-20 0-20"/>',
    '<path class="arr" d="M120 24l10 18h-20z"/>',
    `<text x="120" y="190">${g('dance.up')}</text>`,
  ].join('');
  const rules = list(g('dance.find'), g('dance.begin'), g('dance.read'), g('dance.follow'), g('dance.earn'));
  return `<div class="split"><svg class="wag" viewBox="0 0 240 200" role="img" aria-label="${g('dance.diagram')}">${diagram}</svg><div>${rules}</div></div>`;
}

function signalList({ t }: Text): string {
  const signals: [IconName, MessageKey][] = [
    ['come', 'signals.come'],
    ['flower', 'signals.food'],
    ['alarm', 'signals.danger'],
    ['empty', 'signals.empty'],
    ['thanks', 'signals.thanks'],
    ['follow', 'signals.follow'],
  ];
  return `<ul class="sig">${signals.map(([symbol, name]) => `<li>${icon(symbol)}<b>${t(name)}</b></li>`).join('')}</ul>`;
}

function theHive(text: Text): Chapter {
  const { g, t, minutes } = text;
  return {
    title: g('chapters.hive'),
    sections: [
      {
        id: 'life',
        title: g('sections.life'),
        body:
          paragraphs(g('hive.life', { day: minutes(BEE_DAY_S), n: LIFE_DAYS, total: minutes(LIFE_DAYS * BEE_DAY_S) })) +
          lifeBar(text) +
          paragraphs(g('hive.age')),
      },
      { id: 'hive-way', title: g('sections.way'), body: hiveWay(text) },
      {
        id: 'cells',
        title: g('sections.cells'),
        body: figure(image('cells', g('cells.alt'), 960, 600), g('cells.caption')) + cellTable(text),
      },
      {
        id: 'queen',
        title: g('sections.queen'),
        body:
          figure(image('queen', g('queen.alt'), 960, 600), g('queen.caption')) +
          list(
            g('queen.hunger'),
            `<a href="#new-queen">${g('queen.death')}</a>`,
            g('queen.warmth'),
            g('queen.raised'),
          ) +
          paragraphs(g('queen.panel')),
      },
      { id: 'year', title: g('sections.year'), body: yearSection(text) },
      {
        id: 'dance',
        title: g('sections.dance'),
        body:
          paragraphs(g('dance.intro')) +
          heading('waggle', t('controls.dance')) +
          danceDiagram(text) +
          heading('wheel', t('controls.wheel')) +
          paragraphs(g('dance.wheel')) +
          signalList(text),
      },
      { id: 'chat', title: g('sections.chat'), body: chatRules(text) },
    ],
  };
}

function chatRules({ g, t }: Text): string {
  const channels: Row[] = [
    [t('chat.any'), g('chat.any', { all: t('chat.all') })],
    [t('chat.all'), g('chat.all')],
    [`${t('chat.bees')} / ${t('chat.hornets')}`, g('chat.side')],
    [t('chat.party'), g('chat.party')],
    [t('chat.family'), g('chat.family')],
    [t('chat.news'), g('chat.news')],
  ];
  return (
    paragraphs(g('chat.intro')) +
    table([g('chat.channel'), g('chat.who')], channels) +
    list(
      g('chat.rules', { age: chatAge('') }),
      g('chat.name'),
      g('chat.reports', { hours: REPORT_HOURS, friends: t('party.open') }),
      g('chat.manners'),
      g('chat.off'),
    )
  );
}

/** The latest changes, each with a link to its place in the guide. */
function newsList({ g, minutes }: Text): string {
  const january = [
    ['lively', g('news.lively')],
    ['duties', g('news.outside')],
    ['seasons', g('news.nights', { night: minutes(DAY_S * NIGHT_SHARE) })],
    ['zone-6', g('news.reeds')],
    ['shared-tasks', g('news.shared')],
    ['tasks-for-two', g('news.window')],
    ['tasks-for-two', g('news.activities')],
    ['contests', g('news.contests')],
    ['adventures', g('news.adventures')],
    ['takeoff', g('news.takeoff')],
    ['hive-way', g('news.way')],
    ['gathering', g('news.gathering')],
    ['warming', g('news.warming')],
    ['ears', g('news.ears')],
    ['privacy', g('news.privacy')],
    ['delete-account', g('news.erase')],
    ['chat', g('news.rules')],
    ['chat', g('news.words')],
    ['champions', g('news.champions')],
    ['swarm', g('news.swarm')],
    ['new-queen', g('news.queens')],
    ['winter', g('news.winter')],
    ['nest', g('news.nest')],
    ['cells', g('news.worn')],
    ['family', g('news.family')],
    ['corner', g('news.corner')],
    ['goals', g('news.goals')],
    ['together', g('news.bond')],
    ['tasks-for-two', g('news.tasksForTwo')],
    ['lineage', g('news.lineage')],
    ['notebook', g('news.notebook')],
    ['looks', g('news.looks')],
    ['perks', g('news.abilities')],
    ['duties', g('news.young')],
    ['couch', g('news.couch')],
    ['people', g('news.people')],
    ['television', g('news.tv')],
    ['gamepad', g('news.gamepad')],
    ['protection', g('news.protection', { hours: PROTECTED_HOURS })],
    ['faq', g('news.devices')],
    ['faq', g('news.connection')],
    ['death', g('news.inheritance')],
    ['queen', g('news.stores')],
    ['dance', g('news.fair')],
    ['death', g('news.helpers')],
  ];
  const december = [
    ['death', g('news.help')],
    ['controls', g('news.pause')],
    ['surge', g('news.surge')],
    ['events', g('news.storm')],
    ['chat', g('news.chat')],
    ['league', g('news.league')],
    ['synergies', g('news.synergies')],
    ['flowers', g('news.flowers')],
    ['death', g('news.death')],
    ['faq', g('news.away', { minutes: (AWAY.limit - AWAY.answer) / 60 })],
  ];
  const links = (news: string[][]) => list(...news.map(([id, text]) => `<a href="#${id}">${text}</a>`));
  return (
    paragraphs(g('news.intro')) +
    heading('news-2027-01', g('news.january')) +
    links(january) +
    heading('news-2026-12', g('news.december')) +
    links(december)
  );
}

function zoneArticles({ g, zone, risk }: Text): string {
  const articles = ZONE_KEYS.slice(0, ZONES_ON_MAP).map((key, index) => {
    const name = zone(index);
    const picture = image(`zone${index}`, name, 800, 500);
    const description = g(`zones.${key}` as 'zones.clover');
    return `<article id="zone-${index}">${picture}<h3>${name} ${risk(GROUNDS[index]!.risk)}</h3><p>${description}</p></article>`;
  });
  return `<div class="zones wide">${articles.join('')}</div>`;
}

function theMeadow(text: Text): Chapter {
  const { g, t, minutes } = text;
  const fullLoads = { nectar: t('load.fullNectar'), pollen: t('load.fullPollen') };
  return {
    title: g('chapters.meadow'),
    sections: [
      {
        id: 'map',
        title: g('sections.map'),
        body: map(text) + zoneArticles(text) + paragraphs(g('map.size', { size: (WORLD_HALF * 2) / UNITS_PER_METRE })),
      },
      {
        id: 'flowers',
        title: g('sections.flowers'),
        body:
          paragraphs(
            g('flowers.intro'),
            g('flowers.haul', { from: HAUL_FROM, full: HAUL_FULL }),
            g('flowers.gold', { n: GOLD.latest, seconds: GOLD.seconds, xp: GOLD.xp, energy: GOLD.energy, hp: GOLD.hp }),
          ) +
          bloomCalendar(text) +
          heading('gathering', g('gathering.title')) +
          paragraphs(
            g('gathering.flower', { empty: t('load.empty') }),
            g('gathering.full', fullLoads),
            g('gathering.store'),
          ),
      },
      {
        id: 'seasons',
        title: g('sections.seasons'),
        body:
          paragraphs(
            g('seasons.length', {
              day: minutes(DAY_S),
              night: minutes(DAY_S * NIGHT_SHARE),
              n: YEAR_S / SECONDS_PER_HOUR,
            }),
          ) +
          yearBar(text) +
          list(
            g('seasons.night'),
            g('seasons.rain'),
            g('seasons.winter'),
            `<a href="#year">${g('seasons.colony')}</a>`,
          ),
      },
    ],
  };
}

function tasksAndGrowth(text: Text): Chapter {
  const { g, percent, number } = text;
  const surge = {
    n: SURGE.tasks,
    seconds: number(SURGE.seconds),
    speed: percent(SURGE.speed - 1),
    damage: percent(1 - SURGE.damage),
  };
  const levels = { levels: LEVEL_SKILL.join(', '), share: percent(LEVEL_BONUS) };
  const abilities = { at: ABILITY_AT.slice(0, MAX_PERKS).join(', '), n: MAX_PERKS, more: PLACE_AT.length };
  return {
    title: g('chapters.tasks'),
    sections: [
      {
        id: 'duties',
        title: g('sections.tasks'),
        body:
          paragraphs(g('tasks.intro')) +
          rewardTable(text) +
          paragraphs(g('tasks.streak', { share: percent(STREAK_BONUS) })) +
          livelyTasks(text) +
          taskTables(text),
      },
      {
        id: 'perks',
        title: g('sections.abilities'),
        body:
          paragraphs(g('tasks.levels', levels), g('tasks.abilities', abilities)) +
          abilityList(text) +
          heading('synergies', g('synergies.title')) +
          paragraphs(g('synergies.intro')) +
          synergyList(text) +
          heading('surge', g('surge.title')) +
          paragraphs(g('surge.text', surge)),
      },
      { id: 'lineage', title: g('sections.lineage'), body: lineageSection(text) },
      { id: 'together', title: g('sections.together'), body: togetherSection(text) },
      { id: 'family', title: g('sections.family'), body: familySection(text) },
      { id: 'league', title: g('sections.league'), body: leagueSection(text) },
      { id: 'events', title: g('sections.events'), body: paragraphs(g('events.intro')) + eventTable(text) },
    ],
  };
}

function dangers(text: Text): Chapter {
  const { g, t, number, percent, seconds } = text;
  const combatFacts = terms([
    [g('combat.safe'), seconds(DASH.safe, 2)],
    [g('combat.cooldown'), seconds(DASH.cool)],
    [g('combat.counter'), `×${number(COUNTER_DAMAGE, 1)}`],
    [g('combat.counterWindow'), seconds(COUNTER_SECONDS)],
  ]);
  return {
    title: g('chapters.danger'),
    sections: [
      {
        id: 'foes',
        title: g('sections.creatures'),
        body:
          paragraphs(g('creatures.intro')) +
          `<div class="beasts wide">${creatureCards(text)}</div>` +
          heading('spray', g('creatures.spray')) +
          paragraphs(g('creatures.sprayNote')),
      },
      {
        id: 'combat',
        title: g('sections.combat'),
        body:
          `<dl class="facts">${combatFacts}</dl>` +
          list(
            g('combat.attack'),
            g('combat.dodge'),
            g('combat.guard', { share: percent(GUARD_PROTECTION) }),
            g('combat.behind', { factor: number(STING_FROM_BEHIND, 1) }),
            g('combat.breakFree'),
          ) +
          heading('duel', g('duel.title')) +
          list(g('duel.circle'), g('duel.clasp'), g('duel.venom')) +
          heading('ball', t('play.heatBall')) +
          paragraphs(g('combat.ball', { degrees: BALL.lethal })),
      },
      {
        id: 'death',
        title: g('sections.death'),
        body: list(
          g('death.down', { n: DOWN_S }),
          g('death.call'),
          g('death.first'),
          g('death.reward'),
          g('death.end'),
          g('death.reborn'),
          g('death.disconnect'),
        ),
      },
    ],
  };
}

/** With links to other pages where the answer goes on. */
function questions({ g, t, language }: Text): string {
  const { privacy, terms, erase } = LANGUAGES[language].legalPaths;
  const pages = (...links: [href: string, label: string][]) =>
    links.map(([href, label]) => ` <a class="link" href="${href}">${label}</a>`).join('');
  const answers = [
    [g('questions.account'), g('questions.accountAnswer')],
    [g('questions.login'), g('questions.loginAnswer', { n: MAX_PEOPLE })],
    [g('questions.takeoff'), g('questions.takeoffAnswer')],
    [g('questions.connection'), g('questions.connectionAnswer')],
    [g('questions.gamepad'), g('questions.gamepadAnswer')],
    [g('questions.couch'), g('questions.couchAnswer')],
    [
      g('questions.duo'),
      g('questions.duoAnswer', {
        activities: COMMON_TASKS.length,
        contests: CONTESTS.length,
        adventures: ADVENTURE_NAMES.length,
      }),
    ],
    [g('questions.child'), g('questions.childAnswer', { age: chatAge('') })],
    [g('questions.strength'), g('questions.strengthAnswer', { n: FAIR_LEVELS })],
    [g('questions.friend'), g('questions.friendAnswer')],
    [g('questions.block'), g('questions.blockAnswer')],
    [g('questions.players'), g('questions.playersAnswer', { n: MAX_PLAYERS, bees: MIN_BEES })],
    [
      g('questions.away'),
      g('questions.awayAnswer', { minutes: (AWAY.limit - AWAY.answer) / 60, seconds: AWAY.answer }),
    ],
    [g('questions.slow'), g('questions.slowAnswer')],
    [g('questions.lost'), g('questions.lostAnswer')],
    [
      g('questions.privacy'),
      g('questions.privacyAnswer') + pages([privacy, t('account.privacy')], [terms, t('account.terms')]),
      'privacy',
    ],
    [g('questions.erase'), g('questions.eraseAnswer') + pages([erase, t('account.eraseTitle')]), 'delete-account'],
    [g('questions.browsers'), g('questions.browsersAnswer')],
  ];
  return answers
    .map(([question, answer, id]) => {
      // a link to something inside opens the answer
      const paragraph = `<p${id ? ` id="${id}"` : ''}>${answer}</p>`;
      return `<details><summary>${question}</summary>${paragraph}</details>`;
    })
    .join('');
}

function sourceLinks({ g }: Text): string {
  const links = [
    `<a class="btn" href="${REPO}">${icon('github')}GitHub</a>`,
    `<a class="link" href="${REPO}/blob/main/LICENSE">${g('source.licenseLink')}</a>`,
    `<a class="link" href="${REPO}/blob/main/CONTRIBUTING.md">${g('source.contribute')}</a>`,
    `<a class="link" href="/licenses.txt">${g('source.notices')}</a>`,
  ];
  return `<p class="acts">${links.join('')}</p>`;
}

function more(text: Text): Chapter {
  const { g, t } = text;
  const tabs = [
    [t('settings.tabCamera'), g('settings.camera')],
    [t('settings.tabGraphics'), g('settings.graphics')],
    [t('settings.tabControls'), g('settings.controls')],
    [t('settings.tabPlayers'), g('settings.players')],
    [t('settings.tabSound'), g('settings.sound')],
    [t('settings.tabInterface'), g('settings.interface')],
  ];
  return {
    title: g('chapters.more'),
    sections: [
      {
        id: 'settings',
        title: t('pause.settings'),
        body: paragraphs(g('settings.intro')) + table([g('settings.tab'), g('settings.what')], tabs),
      },
      { id: 'faq', title: g('sections.questions'), body: questions(text) },
      {
        id: 'source',
        title: g('sections.source'),
        body: paragraphs(g('source.public'), g('source.license')) + sourceLinks(text),
      },
    ],
  };
}

export const chapters = (text: Text): Chapter[] => [
  gettingStarted(text),
  theHive(text),
  theMeadow(text),
  tasksAndGrowth(text),
  dangers(text),
  {
    title: text.g('chapters.hornet'),
    sections: [{ id: 'hornet', title: text.g('sections.hornet'), body: hornetSection(text) }],
  },
  more(text),
];

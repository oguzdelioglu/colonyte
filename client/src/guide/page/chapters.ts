// The chapters of the guide. Numbers come from the rules of the game, words from the locales.

import { BROOD } from '../../../../shared/comb.ts';
import {
  ACCOUNT_DAYS,
  AWAY,
  BALL,
  BEE_DAY_S,
  DASH,
  DAY_S,
  DOWN_S,
  HEAT,
  HORNET_RATIO,
  LIFE_DAYS,
  MAX_PERKS,
  MIN_BEES,
  WORLD_HALF,
  YEAR_S,
} from '../../../../shared/constants.ts';
import { MIN_FAMILY_POINTS, RANKED_FAMILY_SIZE } from '../../../../shared/family.ts';
import { GOLD } from '../../../../shared/gold.ts';
import { HAUL_FROM, HAUL_FULL } from '../../../../shared/haul.ts';
import { ABILITY_AT, FAIR_LEVELS, PLACE_AT } from '../../../../shared/lineage.ts';
import { MAX_PEOPLE } from '../../../../shared/people.ts';
import { HORNET_PLACES, MAX_PLAYERS } from '../../../../shared/places.ts';
import { lastPlaceOf, MIN_POINTS, POINTS_PER_XP, TIERS, TITLE_POINTS, type Tier } from '../../../../shared/ranking.ts';
import { NEWCOMER, REST } from '../../../../shared/rules.ts';
import { SURGE } from '../../../../shared/surge.ts';
import { GROUNDS } from '../../../../shared/wild.ts';
import { ZONE_KEYS } from '../../../../shared/world.ts';
import type { MessageKey } from '../../i18n/types.ts';
import { REPO } from '../../links.ts';
import type { IconName } from '../../ui/dom.ts';
import { bloomCalendar, lifeBar, yearBar } from './charts.ts';
import { controlTable, screenTour } from './controls.ts';
import { creatureCards } from './creatures.ts';
import { familySection } from './family.ts';
import { definitions, figure, heading, icon, image, list, note, paragraphs, steps, table, terms } from './html.ts';
import { lineageSection } from './lineage.ts';
import { map, ZONES_ON_MAP } from './map.ts';
import { abilityList, eventTable, rewardTable, synergyList, taskTables } from './tasks.ts';
import type { Text } from './text.ts';
import { togetherSection } from './together.ts';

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
/** The colours of the badges, see ui/styles/league.css. */
const TIER_COLORS: Record<Tier, string> = {
  throne: '#ffc93f',
  crown: '#e6e9ec',
  royal: '#c9a4ff',
  gold: '#f0b429',
  silver: '#bcc8cf',
  bronze: '#c58a5c',
};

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
        body: paragraphs(g('survive.intro')) + table(symptomColumns, symptoms, 'sym') + note(g('survive.hungerNote')),
      },
      { id: 'news', title: g('sections.news'), body: newsList(text) },
    ],
  };
}

/** Two people at one screen, several people in one browser, the profile of a child, and the television. */
const sharedScreen = ({ g, language }: Text): string =>
  paragraphs(g('couch.intro')) +
  figure(image(`couch-${language}`, g('couch.alt'), 1600, 900), g('couch.caption')) +
  heading('devices', g('couch.devicesTitle')) +
  paragraphs(g('couch.devices')) +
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
      [t('status.pollen'), g('cells.pollenLooks'), g('cells.pollenUse')],
      [t('status.nectar'), g('cells.nectarLooks'), g('cells.nectarUse')],
      [t('status.honey'), g('cells.honeyLooks'), g('cells.honeyUse')],
    ],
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
            g('queen.death'),
            g('queen.warmth'),
            g('queen.raised'),
            g('queen.swarm'),
            g('queen.winter'),
          ) +
          paragraphs(g('queen.panel')),
      },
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
  const channels = [
    [t('chat.any'), g('chat.any', { all: t('chat.all') })],
    [t('chat.all'), g('chat.all')],
    [`${t('chat.bees')} / ${t('chat.hornets')}`, g('chat.side')],
    [t('chat.party'), g('chat.party')],
    [t('chat.family'), g('chat.family')],
    [t('chat.news'), g('chat.news')],
  ].map(([name, readers]) => [`<b>${name}</b>`, readers!]);
  return (
    paragraphs(g('chat.intro')) +
    table([g('chat.channel'), g('chat.who')], channels) +
    list(g('chat.name'), g('chat.manners'), g('chat.off'))
  );
}

/** The latest changes, each with a link to its place in the guide. */
function newsList({ g }: Text): string {
  const january = [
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
  const { g, minutes } = text;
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
          ) + bloomCalendar(text),
      },
      {
        id: 'seasons',
        title: g('sections.seasons'),
        body:
          paragraphs(g('seasons.length', { day: minutes(DAY_S), n: YEAR_S / SECONDS_PER_HOUR })) +
          yearBar(text) +
          list(g('seasons.night'), g('seasons.rain'), g('seasons.winter')),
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
      { id: 'league', title: g('sections.league'), body: leagueRules(text) },
      { id: 'events', title: g('sections.events'), body: paragraphs(g('events.intro')) + eventTable(text) },
    ],
  };
}

/** The six tiers in their colours, with the places that belong to them. */
function tierTable({ g, rich, game }: Text): string {
  const rows = TIERS.map(({ key, from }, index) => {
    const last = lastPlaceOf(index);
    const sign = `<i class="tier" style="--tier:${TIER_COLORS[key]}"></i>`;
    return [`${sign}<b>${rich(game.tiers[key])}</b>`, from === last ? String(from) : `${from}–${last}`];
  });
  return table([g('league.tier'), g('league.places')], rows);
}

function leagueRules(text: Text): string {
  const { g, t, game, number, rich } = text;
  const titles = game.titles.list.map((title, index) => [rich(title), number(TITLE_POINTS[index] ?? 0)] as const);
  const periods = definitions([
    [t('league.week'), g('league.week')],
    [t('league.all'), g('league.all')],
    [t('family.league'), g('league.families', { members: RANKED_FAMILY_SIZE, points: MIN_FAMILY_POINTS })],
  ]);
  return (
    paragraphs(g('league.intro', { points: POINTS_PER_XP })) +
    periods +
    paragraphs(g('league.enter', { n: MIN_POINTS }), g('league.panel'), g('league.tiers')) +
    tierTable(text) +
    paragraphs(g('league.titles')) +
    table([g('league.title'), g('lineage.points')], titles, 'num')
  );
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

function theHornet({ g }: Text): Chapter {
  const hunt = [
    { title: g('hornet.hunt'), text: g('hornet.huntNote') },
    { title: g('hornet.hold'), text: g('hornet.holdNote') },
    { title: g('hornet.feed'), text: g('hornet.feedNote') },
    { title: g('hornet.steal'), text: g('hornet.stealNote') },
  ];
  return {
    title: g('chapters.hornet'),
    sections: [
      {
        id: 'hornet',
        title: g('sections.hornet'),
        body:
          paragraphs(g('hornet.intro', { n: HORNET_RATIO, players: HORNET_PLACES.playersForOne })) +
          figure(image('nest', g('hornet.nestAlt'), 800, 500), g('hornet.nestCaption')) +
          steps(hunt) +
          list(
            g('hornet.shield'),
            g('hornet.clinging', { degrees: BALL.lethal }),
            g('hornet.spider'),
            g('hornet.resin'),
            g('hornet.energy'),
          ),
      },
    ],
  };
}

function questions({ g }: Text): string {
  const answers = [
    [g('questions.account'), g('questions.accountAnswer')],
    [g('questions.connection'), g('questions.connectionAnswer')],
    [g('questions.gamepad'), g('questions.gamepadAnswer')],
    [g('questions.couch'), g('questions.couchAnswer')],
    [g('questions.child'), g('questions.childAnswer')],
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
    [g('questions.privacy'), g('questions.privacyAnswer', { days: ACCOUNT_DAYS })],
    [g('questions.browsers'), g('questions.browsersAnswer')],
  ];
  return answers
    .map(([question, answer]) => `<details><summary>${question}</summary><p>${answer}</p></details>`)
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
  theHornet(text),
  more(text),
];

// Turns the messages of the server into announcements, short notices and changes of the HUD.
import { Kind } from '../../../../shared/constants.ts';
import { HAUL_FROM } from '../../../../shared/haul.ts';
import type { JointNews } from '../../../../shared/joint.ts';
import type { PartyNews, TeamNews } from '../../../../shared/party.ts';
import { completedBy } from '../../../../shared/synergy.ts';
import { FLOWERS } from '../../../../shared/world.ts';
import { KIND_OF, type ThreatKind } from '../../game/threat.ts';
import { distance, eventText, flowerName, jobName, type MessageKey, raceTime, t } from '../../i18n/index.ts';
import { bondName, giftIcon, giftText } from '../bond.ts';
import type { Choice } from '../choice.ts';
import { rich } from '../dom.ts';
import { FOE_LOOKS, type FoeMarks } from '../foes.ts';
import { partyNewsText } from '../party-news.ts';
import { SYNERGY_LOOKS } from '../perks.ts';
import { colonyNotice } from './colony-notices.ts';
import type { HudContext } from './context.ts';
import type { DamageFeedback } from './damage.ts';
import type { EvadeWarning } from './evade-warning.ts';
import type { EventStrip } from './event-strip.ts';
import type { FamilyHerald } from './family-news.ts';
import type { Gauges } from './gauges.ts';
import type { HaulChip } from './haul-chip.ts';
import type { LineageNews } from './lineage-news.ts';
import type { ResultNews } from './result-news.ts';
import type { ServerMessages } from './server-messages.ts';
import type { SprayWarning } from './spray-warning.ts';
import { DANGER_SIGNAL, eventIcon, SIGNAL_LOOKS } from './symbols.ts';
import type { TaskCard } from './task-card.ts';
import type { Tips } from './tips.ts';
import type { WorkPrompt } from './work-prompt.ts';

export interface HudParts {
  choice: Choice;
  damage: DamageFeedback;
  evadeWarning: EvadeWarning;
  eventStrip: EventStrip;
  familyHerald: FamilyHerald;
  foeMarks: FoeMarks;
  gauges: Gauges;
  haulChip: HaulChip;
  lineageNews: LineageNews;
  resultNews: ResultNews;
  sprayWarning: SprayWarning;
  taskCard: TaskCard;
  tips: Tips;
  workPrompt: WorkPrompt;
  updateColony: (colony: ServerMessages['col']) => void;
}

type Listen = <Name extends keyof ServerMessages>(
  name: Name,
  listener: (message: ServerMessages[Name]) => void,
) => void;

/** Pause between two notices about bees that follow the player's dance. */
const FOLLOWERS_PAUSE_SECONDS = 5;
const BIRD_ATTACKS = 2;
const CAUGHT_IN_WEB = 2;

const nameOf = ({ by }: { by?: string }) => by || t('work.aBee');

export function listenToServer(context: HudContext, parts: HudParts) {
  const listen: Listen = (name, listener) => context.game.net.listen(name, listener);
  listenToTasks(listen, context, parts);
  listenToRaces(listen, context, parts);
  listenToHaul(listen, context, parts);
  listenToGold(listen, context);
  listenToSurge(context, parts);
  listenToMastery(listen, context, parts);
  listenToLineage(listen, parts);
  listenToFight(listen, context, parts);
  listenToEnemies(listen, context);
  listenToColony(listen, context, parts);
  listenToColonyEvents(listen, context, parts);
  listenToHelp(listen, context);
  listenToOtherBees(listen, context);
  listenToParty(listen, context);
  listenToTogether(listen, context);
  listenToFamily(listen, context, parts);
  listen('results', (results) => parts.resultNews.add(results));
  listenToDances(listen, context);
  listen('keepsafe', ({ h }) => {
    context.toasts.show(t('account.offerInGame', { n: h }), 'key', { tone: 'good', seconds: 14, key: 'keepsafe' });
    context.cue('soft');
  });
  listen('renamed', ({ name }) => {
    context.toasts.show(t('notices.renamed', { name }), 'flag', { tone: 'bad', seconds: 14, key: 'renamed' });
    context.cue('warn');
  });
}

function listenToTasks(listen: Listen, context: HudContext, { choice, taskCard, workPrompt }: HudParts) {
  const { toasts } = context;
  listen('offer', (message) => {
    if (context.isShown) choice.offer(message.l, message.cur, message.s);
  });
  listen('duty', (duty) => taskCard.receive(duty));
  listen('done', (message) => taskCard.complete(message));
  listen('late', () => {
    toasts.show(t('notices.ringsRestart'), 'flag', { tone: 'bad', key: 'late' });
    context.cue('late');
  });
  listen('calm', () => toasts.show(t('play.calm'), 'check', { tone: 'good', key: 'calm' }));
  listen('work', (message) => workPrompt.showGrade(message.q, message.n));
  listen('load', (message) => workPrompt.showEnd(message));
}

/** What a finished race says: the first time, a new best one, or how it compares. A relay belongs to two. */
const RACE_TEXTS = { first: 'notices.raceFirst', best: 'notices.raceBest', done: 'notices.raceDone' } as const;
const RELAY_TEXTS = { first: 'bond.relayFirst', best: 'bond.relayBest', done: 'bond.relayDone' } as const;

function raceText({ ms, best, two }: ServerMessages['raced']): string {
  const texts = two ? RELAY_TEXTS : RACE_TEXTS;
  const time = raceTime(ms);
  if (!best) return t(texts.first, { time });
  if (ms < best) return t(texts.best, { time, difference: raceTime(best - ms) });
  return t(texts.done, { time, best: raceTime(best) });
}

function listenToRaces(listen: Listen, { toasts, cue }: HudContext, { taskCard }: HudParts) {
  // the heading of the card shows the time to beat
  listen('ghost', () => taskCard.refresh(false));
  listen('split', ({ d }) => {
    const isAhead = d <= 0;
    const difference = raceTime(Math.abs(d), 1);
    toasts.show(t(isAhead ? 'notices.raceAhead' : 'notices.raceBehind', { difference }), 'flag', {
      tone: isAhead ? 'good' : '',
      seconds: 1.8,
      key: 'race',
    });
  });
  listen('raced', (race) => {
    const { ms, best } = race;
    const isBest = !best || ms < best;
    toasts.show(raceText(race), 'flag', { tone: isBest ? 'good' : '', seconds: 7, key: 'race' });
    if (best && isBest) cue('level');
  });
}

function listenToHaul(listen: Listen, { toasts, cue }: HudContext, { haulChip, tips }: HudParts) {
  listen('haul', ({ n, pts }) => {
    haulChip.show(n, pts);
    if (n >= HAUL_FROM) tips.showOnce('tips.haul', 9);
  });
  listen('haulpaid', ({ n, pts }) => {
    toasts.show(t('notices.haulPaid', { n, points: pts }), 'flower', { tone: 'good', seconds: 6, key: 'haul' });
    cue('soft');
  });
  listen('haullost', ({ n, pts }) => {
    toasts.show(t('notices.haulLost', { n, points: pts }), 'flower', { tone: 'bad', seconds: 7, key: 'haul' });
  });
}

function listenToGold(listen: Listen, { toasts, cue }: HudContext) {
  listen('gold', () => {
    toasts.show(t('notices.goldNear'), 'star', { tone: 'good', seconds: 6, key: 'gold' });
    cue('offer');
  });
  listen('goldgot', ({ pts }) => {
    toasts.show(t('notices.goldTaken', { points: pts }), 'star', { tone: 'good', seconds: 6, key: 'gold' });
    cue('level');
  });
}

function listenToSurge({ game, toasts, cue }: HudContext, { tips }: HudParts) {
  game.surge.onReady = () => {
    toasts.show(t('notices.surgeReady'), 'surge', { tone: 'good', seconds: 6, key: 'surge' });
    tips.showOnce('tips.surge', 9);
    cue('offer');
  };
  game.surge.onStart = (seconds, from) => {
    const text = from ? t('bond.sharedJelly', { name: from, n: Math.round(seconds) }) : t('notices.surgeTaken');
    toasts.show(text, 'surge', { tone: 'good', seconds: from ? 6 : 4, key: 'surge' });
    cue('level');
  };
}

function listenToMastery(listen: Listen, context: HudContext, { choice, gauges }: HudParts) {
  listen('perk', (message) => choice.perk(message.l, message.n));
  listen('perked', ({ k }) => {
    choice.picked();
    for (const name of completedBy(context.game.perks, k)) {
      const { name: title, note } = SYNERGY_LOOKS[name];
      context.fest.push({
        kind: 'level',
        small: t('play.synergy'),
        title: t(title),
        sub: `<span>${t(note)}</span>`,
        icon: 'link',
        seconds: 3.4,
      });
      context.cue('level');
    }
  });
  listen('level', (message) => {
    const job = jobName(message.job, context.session.kind === Kind.hornet);
    context.fest.push({
      kind: 'level',
      small: job,
      title: t('play.levelUp', { job, level: message.lv }),
      sub: `<span>${t('play.levelUpNote')}</span>`,
      icon: 'star',
      seconds: 2.4,
    });
    context.cue('level');
  });
  listen('me', ({ perks, trait }) => gauges.showPerks([...(perks ?? []), ...(trait ? [trait] : [])]));
}

function listenToLineage(listen: Listen, { lineageNews }: HudParts) {
  listen('kin', (level) => lineageNews.addLevel(level));
  listen('note', (entry) => lineageNews.addEntry(entry));
}

function hitCue({ end, crit, soft }: ServerMessages['hit']): string {
  if (end) return 'end2';
  if (crit) return 'crit';
  return soft ? 'soften' : 'hit';
}

function defeatNotice(kind: ThreatKind, isOwn: boolean): string {
  // nobody kills a mouse
  if (kind === 'mouse') return t('notices.mouseGone');
  return t(isOwn ? 'notices.defeated' : 'notices.defeatedTogether', { animal: t(FOE_LOOKS[kind].name) });
}

function listenToFight(listen: Listen, context: HudContext, parts: HudParts) {
  const { damage, evadeWarning, foeMarks, gauges } = parts;
  listen('hurt', (message) => {
    damage.showDamage(message.x, message.z, message.c);
    const bee = context.game.predictor.view;
    if (message.d >= 1) foeMarks.showNumber(`−${message.d}`, bee.x, bee.y + 0.5, bee.z, 'me');
    gauges.flashHealth();
    context.cue('hurt', message.d);
  });
  listen('hit', (message) => {
    const isEnd = !!message.end;
    const isCritical = !!message.crit;
    damage.showHit(isEnd);
    foeMarks.hit(message.id, message.d, message.hp, isEnd, isCritical || !!message.soft);
    if (message.soft) parts.tips.showOnce('tips.behind');
    context.cue(hitCue(message), message.d);
    if (isCritical) evadeWarning.endPraise();
  });
  listen('slain', (message) => {
    const kind = KIND_OF[message.k];
    if (!kind) return;
    const notice = defeatNotice(kind, !!message.own);
    const reward = message.xp ? `  +${message.xp}` : '';
    context.toasts.show(notice + reward, FOE_LOOKS[kind].icon, { tone: 'good', key: 'slain' });
  });
  listen('aim', () => {
    evadeWarning.endPraise();
    context.cue('aim');
  });
  listen('dodge', () => {
    evadeWarning.praiseDodge();
    context.cue('dodge');
  });
  listen('pinned', () => {
    context.toasts.show(t('play.pinned'), 'sting', { tone: 'good', key: 'pinned' });
  });
  listen('spared', (message) => {
    context.toasts.show(t('notices.spared', { name: nameOf(message) }), 'guard', { key: 'spared' });
  });
  listen('unprotected', () => {
    context.toasts.show(t('notices.unprotected'), 'guard', { seconds: 12, key: 'spared' });
    context.cue('soft');
  });
  listen('unfair', (message) => {
    context.toasts.show(t('notices.unfair', { name: nameOf(message) }), 'guard', { seconds: 6, key: 'unfair' });
  });
  listen('relative', (message) => {
    context.toasts.show(t('notices.relative', { name: nameOf(message) }), 'seal', { seconds: 6, key: 'unfair' });
  });
  listen('grapple', () => context.cue('clasp'));
  listen('shaken', () => context.cue('dodge'));
  listen('burst', () => {
    context.toasts.show(t('notices.burst'), 'claw', { tone: 'good', seconds: 7, key: 'burst' });
    context.cue('level');
  });
  listen('grabbed', () => context.cue('grabbed'));
  listen('alarm', () => {
    // A player who is hunted or has an urgent task knows already.
    if (!context.toasts.has('hunt') && !parts.taskCard.isHot)
      context.toasts.show(t('notices.alarm'), 'alarm', { tone: 'bad', seconds: 5, key: 'alarm' });
    context.cue('alarm');
  });
}

function listenToEnemies(listen: Listen, { toasts, cue }: HudContext) {
  listen('frog', () => {
    toasts.show(t('notices.frogWatching'), 'frog', { tone: 'bad', key: 'frog' });
    cue('warn');
  });
  listen('hunt', ({ rival }) => {
    toasts.remove('alarm');
    toasts.show(t(rival ? 'notices.robberAttacks' : 'notices.hunted'), 'sting', { tone: 'bad', key: 'hunt' });
    cue('warn');
  });
  listen('bird', (message) => {
    const isAttack = message.w === BIRD_ATTACKS;
    const notice = t(isAttack ? 'notices.birdAttack' : 'notices.tooHigh');
    toasts.show(notice, 'bird', { tone: 'bad', seconds: 5, key: 'bird' });
    cue(isAttack ? 'screech' : 'warn');
  });
  listen('web', (message) => {
    if (message.on === CAUGHT_IN_WEB) cue('web');
  });
  listen('ballkill', () => {
    toasts.show(t('notices.ballKilled'), 'warm', { tone: 'good', seconds: 7 });
    cue('level');
  });
}

function listenToColony(listen: Listen, { fest, toasts, cue }: HudContext, { sprayWarning, updateColony }: HudParts) {
  listen('col', (colony) => updateColony(colony));
  listen('colony', (message) => {
    const notice = colonyNotice(message.e);
    if (!notice) return;
    toasts.show(t(notice.text), notice.icon, { tone: notice.tone, seconds: 8 });
    cue(notice.tone === 'bad' ? 'warn' : 'level');
  });
  listen('crowned', ({ n }) => {
    toasts.show(t('notices.queenRaised', { n }), 'queen', { tone: 'good', seconds: 8, key: 'crowned' });
    cue('level');
  });
  listen('nest', ({ e: event, n, xp = 0 }) => {
    if (event === 'grown') {
      fest.push({
        kind: 'event',
        small: t('play.nestGrown'),
        title: t('play.nestStorey', { n }),
        sub: [t('play.nestGrownNote'), xp ? t('play.nestEarned', { n: xp }) : ''].filter(Boolean).join(' · '),
        icon: 'nest',
        seconds: 4,
      });
    } else if (event === 'founded' || event === 'ended') {
      const isNew = event === 'founded';
      const text = isNew ? t('notices.nestFounded') : t('notices.nestEnded', { n });
      toasts.show(text, 'nest', { tone: isNew ? 'good' : '', seconds: 9, key: 'nest' });
    }
    cue('level');
  });
  listen('hz', (message) => sprayWarning.setActive(!!message.spray));
  listen('spray', (message) => {
    if (message.on) sprayWarning.announce(message.s);
    else sprayWarning.end();
  });
}

/** What an event that was lost has cost. */
const LOSSES: Record<string, MessageKey> = {
  exodus: 'play.swarmLost',
  frost: 'play.frostLost',
  mouse: 'play.mouseFed',
};

function lossText({ k, lost }: ServerMessages['evend'], isHornet: boolean): string {
  if (isHornet && k === 'exodus') return t('play.queenGotAway');
  const loss = LOSSES[k];
  if (loss) return t(loss);
  return lost ? t('play.eventHoneyLost', { n: Math.round(lost) }) : t('play.eventLate');
}

function listenToColonyEvents(listen: Listen, context: HudContext, { eventStrip }: HudParts) {
  const { fest, toasts, session } = context;
  const isHornet = () => session.kind === Kind.hornet;
  listen('event', (message) => {
    eventStrip.show(message);
    if (!message.fresh || !context.isShown) return;
    const event = eventText(message.k, message.zone, isHornet());
    fest.push({
      kind: 'event',
      small: t('play.eventStarted'),
      title: event.title,
      sub: rich(event.text),
      icon: eventIcon(message.k),
      seconds: 4,
    });
    context.cue('event');
  });
  listen('caught', () => {
    toasts.show(t('notices.stormCaught'), 'storm', { tone: 'bad', seconds: 6, key: 'storm' });
    context.cue('warn');
  });
  listen('evend', (message) => {
    eventStrip.stop();
    if (!context.isShown) return;
    if (!message.ok) {
      toasts.show(lossText(message, isHornet()), eventIcon(message.k), { tone: 'bad', seconds: 7, key: 'ev' });
      return;
    }
    fest.push({
      kind: 'event',
      small: eventText(message.k, undefined, isHornet()).title,
      title: t(isHornet() ? 'play.queenFallen' : 'play.eventWon'),
      sub: rich(message.mine ? t('play.eventWonReward', { n: message.xp ?? 0 }) : t('play.eventWonOthers')),
      icon: 'star',
      seconds: 3.4,
    });
    context.cue('level');
  });
}

function listenToHelp(listen: Listen, { toasts, cue }: HudContext) {
  listen('sos', (message) => {
    const notice = t('notices.callsHelp', { name: nameOf(message) });
    toasts.show(notice, 'sos', { tone: 'bad', seconds: 6, key: `sos${message.id}` });
    cue('warn');
  });
  listen('coming', ({ n: helpers }) => {
    if (!helpers) {
      toasts.show(t('notices.helpAlone'), 'sos', { seconds: 6, key: 'coming' });
      return;
    }
    toasts.show(t('notices.helpComing', { n: helpers }), 'thanks', { tone: 'good', seconds: 6, key: 'coming' });
    cue('soft');
  });
  listen('saved', (message) => {
    toasts.show(t('notices.savedYou', { name: nameOf(message) }), 'thanks', { tone: 'good', seconds: 6 });
    cue('level');
  });
  listen('rescued', (message) => {
    toasts.show(t('notices.youSaved', { name: nameOf(message) }), 'thanks', { tone: 'good', seconds: 6 });
    cue('level');
  });
}

function listenToOtherBees(listen: Listen, { game, toasts, cue }: HudContext) {
  listen('groomed', (message) => {
    toasts.show(t('notices.groomedYou', { name: nameOf(message) }), 'thanks', { tone: 'good', key: 'groomed' });
    cue('soft');
  });
  listen('fed', (message) => {
    toasts.show(t('notices.fedYou', { name: nameOf(message) }), 'drop', { tone: 'good', key: 'fed' });
    cue('soft');
  });
  listen('warms', (message) => {
    toasts.show(t('notices.warmsYou', { name: nameOf(message) }), 'warm', { tone: 'good', key: 'warm' });
    cue('soft');
  });
  listen('warmed', (message) => {
    const text = t(message.gave ? 'notices.youWarmed' : 'notices.warmedYou', { name: nameOf(message) });
    toasts.show(text, 'warm', { tone: 'good', seconds: 5, key: 'warm' });
    cue('full');
  });
  listen('ask', (message) => {
    toasts.show(t('notices.asksFood', { name: nameOf(message) }), 'drop', { seconds: 6, key: `ask${message.id}` });
    cue('soft');
  });
  listen('bornfrom', (message) => {
    toasts.show(t('notices.larvaBorn', { name: nameOf(message) }), 'thanks', { tone: 'good', seconds: 7 });
    cue('level');
  });
  listen('raised', (message) =>
    toasts.show(t('notices.raisedYou', { name: nameOf(message) }), 'thanks', { tone: 'good', seconds: 7 }),
  );
  listen('friend', (message) => {
    toasts.show(t('notices.friendNear', { name: nameOf(message) }), 'friend', { tone: 'good', seconds: 7 });
    cue('level');
  });
  listen('sig', (message) => {
    const signal = SIGNAL_LOOKS[message.k];
    if (!signal) return;
    if (message.id !== game.net.self?.id) {
      const sender = game.net.remotes.get(message.id)?.net.name ?? '';
      const tone = message.k === DANGER_SIGNAL ? 'bad' : '';
      toasts.show(`${sender}: ${t(signal.name)}`, signal.icon, { tone, key: `sig${message.id}` });
    }
    cue('sig', message.k);
  });
}

/** News that are a small feast. */
const GOOD_NEWS: ReadonlySet<PartyNews> = new Set(['joined', 'youJoined', 'friends', 'friendHere']);

/** What another one has done with the task of all. */
const TEAM_TEXTS = {
  skipped: 'party.teamSkipped',
  chosen: 'party.teamChosen',
  missed: 'party.teamMissed',
} as const satisfies Record<TeamNews, MessageKey>;

function listenToParty(listen: Listen, { toasts, cue }: HudContext) {
  listen('partynews', ({ k, by }) => {
    const text = partyNewsText(k, by);
    if (!text) return;
    const isWelcome = GOOD_NEWS.has(k);
    toasts.show(text, 'friend', { tone: isWelcome ? 'good' : '', key: 'party' });
    cue(isWelcome ? 'level' : 'soft');
  });
  listen('teamnews', ({ k, by }) => {
    toasts.show(t(TEAM_TEXTS[k], { name: by }), 'friend', { seconds: 6, key: 'team' });
    cue('soft');
  });
  listen('invited', () => cue('offer'));
  listen('friendask', () => cue('offer'));
}

/** What becomes of a question or of a task for two. That the other one is ready, the question itself shows. */
const JOINT_NEWS: Partial<Record<JointNews, MessageKey>> = {
  asked: 'bond.newsAsked',
  busy: 'bond.newsBusy',
  declined: 'bond.newsDeclined',
  silent: 'bond.newsSilent',
  apart: 'bond.newsApart',
  left: 'bond.newsLeft',
  gone: 'bond.newsGone',
  over: 'bond.newsOver',
  impossible: 'bond.newsImpossible',
};

function listenToTogether(listen: Listen, { fest, session, toasts, cue }: HudContext) {
  listen('joint', () => cue('offer'));
  listen('jointnews', ({ k, by }) => {
    const text = JOINT_NEWS[k];
    if (text) toasts.show(t(text, { name: by }), 'bond', { seconds: 6, key: 'joint' });
    cue('soft');
  });
  listen('bond', ({ by, lv: step }) => {
    fest.push({
      kind: 'bond',
      small: t('bond.you', { name: by }),
      title: bondName(step),
      sub: rich(giftText(step, session.kind)),
      icon: giftIcon(step),
      seconds: 5.5,
    });
    cue('level');
  });
  listen('call', ({ by }) => {
    toasts.show(t('bond.calls', { name: by }), 'come', { tone: 'good', seconds: 7, key: 'call' });
    cue('offer');
  });
}

function listenToFamily(listen: Listen, { cue }: HudContext, { familyHerald }: HudParts) {
  listen('familyask', () => cue('offer'));
  listen('familynews', (news) => familyHerald.addNews(news));
  listen('familylevel', (level) => familyHerald.addLevel(level));
  listen('familyaway', (away) => familyHerald.addAway(away));
  listen('goal', (goal) => familyHerald.addGoal(goal));
}

function listenToDances(listen: Listen, context: HudContext) {
  const { game, toasts } = context;
  let followersNoticedAt = -9;
  listen('nodance', () => toasts.show(t('notices.danceNeedsPatch'), 'dance', { seconds: 5, key: 'dance0' }));
  listen('danceroom', () => toasts.show(t('notices.danceNeedsRoom'), 'dance', { seconds: 5, key: 'dance0' }));
  listen('dance', (message) => {
    const gate = game.world.gate(0);
    const notice = t('notices.danceSeen', {
      name: nameOf(message),
      flower: flowerName(FLOWERS[message.sp]?.key),
      distance: distance(Math.hypot(message.x - gate[0], message.z - gate[2])),
    });
    toasts.show(notice, 'dance', { tone: 'good', seconds: 6, key: 'dance' });
    // The dance repeats, the sound belongs to its beginning.
    if (message.k <= 1) context.cue('soft');
  });
  listen('followers', (message) => {
    if (context.time - followersNoticedAt <= FOLLOWERS_PAUSE_SECONDS) return;
    followersNoticedAt = context.time;
    const notice = t('notices.danceFollowers', { n: message.n });
    toasts.show(notice, 'dance', { tone: 'good', key: 'follow' });
  });
}

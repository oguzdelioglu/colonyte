// What has happened in the party, as a sentence.
import type { PartyNews } from '../../../shared/party.ts';
import { type MessageKey, t } from '../i18n/index.ts';

const TEXTS: Record<PartyNews, MessageKey> = {
  joined: 'party.newsJoined',
  youJoined: 'party.newsYouJoined',
  left: 'party.newsLeft',
  youLeft: 'party.newsYouLeft',
  removed: 'party.newsRemoved',
  youRemoved: 'party.newsYouRemoved',
  invited: 'party.newsInvited',
  declined: 'party.newsDeclined',
  full: 'party.newsFull',
  busy: 'party.newsBusy',
  wait: 'party.newsWait',
  gone: 'party.newsGone',
};

export const partyNewsText = (news: PartyNews, by: string) => t(TEXTS[news], { name: by || t('work.aBee') });

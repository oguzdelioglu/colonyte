// Everyone who can be asked into the family right now, those who are closest first.
import { Kind } from '../../../../../shared/constants.ts';
import {
  FAMILY_ASK_SECONDS,
  FAMILY_SIZE,
  type FamilyCandidate,
  type FamilyView,
} from '../../../../../shared/family.ts';
import { type MessageKey, t } from '../../../i18n/index.ts';
import { createElement, icon } from '../../dom.ts';
import { createRow, listOf, textButton } from '../list-parts.ts';
import { actionButton } from '../sheet.ts';

const RELATIONS: Record<FamilyCandidate['how'], MessageKey> = {
  party: 'family.inParty',
  friend: 'family.isFriend',
  home: 'family.atHome',
  near: 'family.onSide',
};

export interface InviteActions {
  isAsked: (id: number) => boolean;
  ask: (id: number) => void;
  /** Opens the window with the link for somebody who is not in the game. */
  openLink: () => void;
}

/** candidates: null until the server has answered. */
export function createInvitePage(
  { list }: FamilyView,
  candidates: readonly FamilyCandidate[] | null,
  { isAsked, ask, openLink }: InviteActions,
): HTMLElement[] {
  if (list.length >= FAMILY_SIZE) return [createElement('p', '', {}, t('family.allTaken', { n: FAMILY_SIZE }))];
  const answerOf = ({ id, busy }: FamilyCandidate) => {
    if (busy) return createElement('em', '', {}, t('family.hasFamily'));
    if (isAsked(id)) return createElement('em', '', {}, t('party.asked'));
    return textButton(`i${id}`, 'party.invite', () => ask(id));
  };
  const rows = candidates?.map((candidate) => {
    const { name, kind, how } = candidate;
    const picture = icon(kind === Kind.hornet ? 'hornet' : 'wing');
    return createRow(picture, name, t(RELATIONS[how]), answerOf(candidate));
  });
  const link = actionButton('share', 'party.link', openLink);
  if (!rows) return [createElement('p', '', {}, t('party.searching'))];
  if (!rows.length) return [createElement('p', '', {}, t('family.inviteNobody')), link];
  return [listOf(rows), createElement('p', '', {}, t('family.inviteNote', { n: FAMILY_ASK_SECONDS })), link];
}

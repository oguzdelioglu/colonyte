// The name that two players get who become a family with one key. The head of the family can change it later.
import { FAMILY_NAME_LENGTH } from '../../../../shared/family.ts';
import { t } from '../../i18n/index.ts';

/** Both names where there is room for them. A family with a child is called after the one who is grown up. */
export function nameOfTwo(own: string, mate: string, isWithChild: boolean): string {
  const both = `${own} & ${mate}`;
  return !isWithChild && [...both].length <= FAMILY_NAME_LENGTH ? both : t('family.ofOne', { name: own });
}

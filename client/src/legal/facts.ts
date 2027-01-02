// What stands on the pages about the law and cannot come from the rest of the code.
import type { LegalPage } from '../i18n/languages.ts';
import { REPO } from '../links.ts';

/**
 * Who answers for the game. The law wants a name and an address at which somebody can be reached, and only the owner of
 * the project can give them: what is empty here is shown as a gap.
 */
export const OWNER = {
  account: 'oguzdelioglu',
  accountUrl: 'https://github.com/oguzdelioglu',
  contactUrl: `${REPO}/issues`,
  name: '',
  address: '',
  email: '',
} as const;

/** The day on which each page was last changed. */
export const CHANGED: Record<LegalPage, string> = { privacy: '2027-01-02', terms: '2027-01-02', erase: '2027-01-02' };

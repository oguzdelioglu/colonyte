// What server and page both have to know about traits and perks. Their names are in constants.ts.
import { Kind } from './constants.ts';

const BEE_ONLY = ['crop', 'healer'];

/** A hornet carries no nectar and heals nobody. */
export const isUsefulFor = (perk: string, kind: number) => kind !== Kind.hornet || !BEE_ONLY.includes(perk);

import type { en } from './locales/en.ts';

/** The same structure with other words. None of these texts needs forms for one and for many. */
type Reworded<Texts> = Texts extends string
  ? string
  : Texts extends readonly (infer Item)[]
    ? readonly Reworded<Item>[]
    : { readonly [Key in keyof Texts]: Reworded<Texts[Key]> };

/** All texts of the pages about the law. A language that misses one does not compile. */
export type LegalMessages = Reworded<typeof en>;

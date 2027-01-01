import type { en } from './locales/en/index.ts';

/** A message whose wording depends on a count. The form is chosen by the placeholder {n}. */
export type PluralForms = Partial<Record<Intl.LDMLPluralRule, string>> & { other: string };
export type Message = string | PluralForms;

/** Same keys as the source language, any wording. */
export type Translated<T> = T extends Message
  ? Message
  : T extends readonly (infer Item)[]
    ? readonly Translated<Item>[]
    : { readonly [Key in keyof T]: Translated<T[Key]> };

/** The full set of game texts. A language that misses a key does not compile. */
export type Messages = Translated<typeof en>;

/** Path of a single message in a two-level set of texts, such as 'menu.play'. */
export type KeyOf<Texts> = {
  [Area in keyof Texts & string]: {
    [Name in keyof Texts[Area] & string]: Texts[Area][Name] extends Message ? `${Area}.${Name}` : never;
  }[keyof Texts[Area] & string];
}[keyof Texts & string];
export type MessageKey = KeyOf<Messages>;

/** Values for placeholders. Numbers are written in the format of the language. */
export type MessageValues = Readonly<Record<string, string | number>>;

/** The language of texts that both the game and its guide show: that of the player, or that of the page. */
export interface Words {
  t: (name: MessageKey, values?: MessageValues) => string;
  percent: (share: number) => string;
}

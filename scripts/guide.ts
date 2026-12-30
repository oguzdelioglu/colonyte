// Vite plugin: fills the guide pages from the game's own data. Each language has a page at its own address.
import { head, render } from '../client/src/guide/page/index.ts';
import { LANGUAGE_CODES, LANGUAGES } from '../client/src/i18n/languages.ts';

export const guide = () => ({
  name: 'colonyte-guide',
  transformIndexHtml: {
    order: 'pre' as const,
    handler: (html: string, { path }: { path: string }) => {
      const language = LANGUAGE_CODES.find((code) => path.startsWith(LANGUAGES[code].guidePath));
      if (!language) return html;
      return html.replace('<!--head-->', () => head(language)).replace('<!--page-->', () => render(language));
    },
  },
});

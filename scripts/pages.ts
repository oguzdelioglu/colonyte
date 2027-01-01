// Vite plugin: fills the pages that are only text, the guide and the pages about the law, from the game's own data. Each
// language has its own address.
import { head as guideHead, render as renderGuide } from '../client/src/guide/page/index.ts';
import { LANGUAGE_CODES, LANGUAGES } from '../client/src/i18n/languages.ts';
import { LEGAL_PAGES, head as legalHead, render as renderLegal } from '../client/src/legal/page/index.ts';

interface TextPage {
  /** Its address. The file below `client` has the same name. */
  path: string;
  head(): string;
  render(): string;
}

export const TEXT_PAGES: readonly TextPage[] = LANGUAGE_CODES.flatMap((language) => {
  const { guidePath, legalPaths } = LANGUAGES[language];
  return [
    { path: guidePath, head: () => guideHead(language), render: () => renderGuide(language) },
    ...LEGAL_PAGES.map((page) => ({
      path: legalPaths[page],
      head: () => legalHead(page, language),
      render: () => renderLegal(page, language),
    })),
  ];
});

export const textPages = () => ({
  name: 'colonyte-text-pages',
  transformIndexHtml: {
    order: 'pre' as const,
    handler: (html: string, { path }: { path: string }) => {
      const page = TEXT_PAGES.find((one) => path.startsWith(one.path));
      if (!page) return html;
      return html.replace('<!--head-->', () => page.head()).replace('<!--page-->', () => page.render());
    },
  },
});

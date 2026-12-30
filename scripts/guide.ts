// Vite eklentisi: rehber sayfalarının içini (Türkçe /rehber/, İngilizce /guide/) oyunun kendi verisinden doldurur.
import { head, render } from '../client/src/guide/page.ts';

export const guide = () => ({
  name: 'colonyte-guide',
  transformIndexHtml: {
    order: 'pre' as const,
    handler: (html: string, c: { path: string }) => {
      const l = c.path.startsWith('/rehber/') ? 'tr' : c.path.startsWith('/guide/') ? 'en' : null;
      return l ? html.replace('<!--head-->', () => head(l)).replace('<!--page-->', () => render(l)) : html;
    },
  },
});

// Testler ve ekran görüntüleri için gerçek GPU'lu, başsız Chrome.
import { chromium, type Browser, type Page } from 'playwright-core';

/** vsync: gerçek oyun döngüsü 60 kareyle sınırlı kalsın (uçtan uca testler). Ses her zaman kapalıdır. */
export async function launch(vsync = false, extra: string[] = []): Promise<Browser> {
  return chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--use-angle=metal',
      '--enable-gpu',
      '--ignore-gpu-blocklist',
      ...(vsync ? [] : ['--disable-frame-rate-limit', '--disable-gpu-vsync']),
      '--mute-audio',
      '--allow-file-access-from-files',
      ...extra,
    ],
  });
}

/** Sayfadaki hata ve uyarıları toplar; testler sonunda boş olmasını bekler. */
export function collectErrors(page: Page): string[] {
  const out: string[] = [];
  page.on('pageerror', (e) => out.push('pageerror: ' + e.message + '\n' + (e.stack ?? '')));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') out.push(m.type() + ': ' + m.text());
  });
  return out;
}

// Testler ve ekran görüntüleri için gerçek GPU'lu, başsız Chrome.
import { chromium, type Browser, type Page } from 'playwright-core';

export async function launch(): Promise<Browser> {
  return chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--disable-frame-rate-limit', '--disable-gpu-vsync', '--mute-audio', '--allow-file-access-from-files'],
  });
}

/** Sayfadaki hata ve uyarıları toplar; testler sonunda boş olmasını bekler. */
export function collectErrors(page: Page): string[] {
  const out: string[] = [];
  page.on('pageerror', (e) => out.push('pageerror: ' + e.message + '\n' + (e.stack ?? '')));
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') out.push(m.type() + ': ' + m.text()); });
  return out;
}

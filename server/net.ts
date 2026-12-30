// Yerel ağda paylaşım: kimler içeri alınır, oyuna hangi adreslerden girilir.
import { networkInterfaces } from 'node:os';

const bare = (ip: string) => ip.replace(/^::ffff:/i, '').replace(/%.*$/, '');
const part = (ip: string) => bare(ip).split('.').map(Number) as [number, number];
export const isLoopback = (ip: string) => {
  const a = bare(ip);
  return a.startsWith('127.') || a === '::1';
};
/** Tailscale IPv4 aralığı: 100.64.0.0/10 */
export const isTailscale = (ip: string) => {
  const [a, b] = part(ip);
  return a === 100 && b >= 64 && b < 128;
};
/** Bu bilgisayar, yerel ağ ya da Tailscale. */
export function isLocal(ip: string): boolean {
  const q = bare(ip);
  if (q.includes(':')) return q === '::1' || /^f[cd]/i.test(q) || /^fe[89ab]/i.test(q);
  const [a, b] = part(q);
  return (
    a === 127 ||
    a === 10 ||
    (a === 172 && b >= 16 && b < 32) ||
    (a === 192 && b === 168) ||
    (a === 169 && b === 254) ||
    isTailscale(q)
  );
}
/** Başkalarının bu bilgisayara ulaşabileceği IPv4 adresleri; yerel ağ önce gelir. */
export function addresses(): { net: 'lan' | 'tailscale'; ip: string }[] {
  const l: { net: 'lan' | 'tailscale'; ip: string }[] = [];
  for (const [name, a] of Object.entries(networkInterfaces()))
    for (const i of a ?? [])
      if (
        i.family === 'IPv4' &&
        !i.internal &&
        isLocal(i.address) &&
        !i.address.startsWith('169.254.') &&
        !/^(bridge|docker|veth|vmnet|br-)/.test(name)
      )
        l.push({ net: isTailscale(i.address) ? 'tailscale' : 'lan', ip: i.address });
  return l.sort((a, b) => (a.net === b.net ? 0 : a.net === 'lan' ? -1 : 1));
}

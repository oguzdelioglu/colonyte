// Sharing in the local network: who is let in, and which addresses lead to the game.
import { networkInterfaces } from 'node:os';

export interface ReachableAddress {
  net: 'lan' | 'tailscale';
  ip: string;
}

/** Interfaces of virtual machines and containers, which other devices cannot reach. */
const VIRTUAL_INTERFACE = /^(bridge|docker|veth|vmnet|br-)/;

/** Addresses a device gives itself when nobody assigns one. */
const LINK_LOCAL_PREFIX = '169.254.';

/** Removes the IPv4-in-IPv6 prefix and the zone suffix (fe80::1%en0). */
const bareAddress = (ip: string) => ip.replace(/^::ffff:/i, '').replace(/%.*$/, '');

/** The first two numbers of an IPv4 address decide which network it belongs to. */
const leadingOctets = (ip: string) => bareAddress(ip).split('.').map(Number) as [number, number];

export const isLoopback = (ip: string) => {
  const address = bareAddress(ip);
  return address.startsWith('127.') || address === '::1';
};

/** Tailscale's IPv4 range: 100.64.0.0/10 */
export const isTailscale = (ip: string) => {
  const [first, second] = leadingOctets(ip);
  return first === 100 && second >= 64 && second < 128;
};

/** This computer, the local network or Tailscale. */
export function isLocal(ip: string): boolean {
  const address = bareAddress(ip);
  const isIPv6 = address.includes(':');
  if (isIPv6) return address === '::1' || /^f[cd]/i.test(address) || /^fe[89ab]/i.test(address);
  const [first, second] = leadingOctets(address);
  return (
    first === 127 ||
    first === 10 ||
    (first === 172 && second >= 16 && second < 32) ||
    (first === 192 && second === 168) ||
    (first === 169 && second === 254) ||
    isTailscale(address)
  );
}

/** IPv4 addresses at which others can reach this computer. The local network comes first. */
export function addresses(): ReachableAddress[] {
  const found: ReachableAddress[] = [];
  for (const [name, entries] of Object.entries(networkInterfaces())) {
    if (VIRTUAL_INTERFACE.test(name)) continue;
    for (const { family, internal, address } of entries ?? []) {
      const isReachable = family === 'IPv4' && !internal && isLocal(address) && !address.startsWith(LINK_LOCAL_PREFIX);
      if (isReachable) found.push({ net: isTailscale(address) ? 'tailscale' : 'lan', ip: address });
    }
  }
  const order = { lan: 0, tailscale: 1 };
  return found.sort((a, b) => order[a.net] - order[b.net]);
}

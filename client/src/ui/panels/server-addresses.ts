// During development, and when somebody plays on a server at home, that server has a name that only this computer knows.
// Other devices need one of its addresses in the network.
import { serverAddress } from '../../platform/addresses.ts';

/** An address of this computer, from the server. */
export interface ServerAddress {
  net: string;
  url: string;
}

const LOCAL_HOST = /^(localhost|127\.|\[?::1)/;

/** The addresses under which other devices reach this server. Empty: the one that this page uses is good for everyone. */
export async function loadServerAddresses(): Promise<ServerAddress[]> {
  if (!LOCAL_HOST.test(new URL(serverAddress('/')).hostname)) return [];
  try {
    const response = await fetch(serverAddress('/api/addr'));
    return (await response.json()) as ServerAddress[];
  } catch {
    return [];
  }
}

// During development, and when somebody plays on a server at home, the page is open under a name that only this computer
// knows. Other devices need one of its addresses in the network.

/** An address of this computer, from the server. */
export interface ServerAddress {
  net: string;
  url: string;
}

const LOCAL_HOST = /^(localhost|127\.|\[?::1)/;

/** The addresses under which other devices reach this server. Empty: that of the page is good for everyone. */
export async function loadServerAddresses(): Promise<ServerAddress[]> {
  if (!LOCAL_HOST.test(location.hostname)) return [];
  try {
    const response = await fetch('/api/addr');
    return (await response.json()) as ServerAddress[];
  } catch {
    return [];
  }
}

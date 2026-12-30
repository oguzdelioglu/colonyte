// The elements of studio.html and the parameters of its address.

/** ?golden: comparison with the original scene, ?bare: without panel, ?q=low|mid|high: quality */
export const parameters = new URLSearchParams(location.search);
export const element = (id: string) => document.getElementById(id)!;
export const canvas = element('c') as HTMLCanvasElement;

// İsim temizliği: görünmez karakterler atılır, uzunluk sınırlanır, küfürlü isim varsayılana döner.
const BAD = [
  'orospu',
  'pezevenk',
  'yarrak',
  'amcik',
  'amcık',
  'sikis',
  'sikiş',
  'siktir',
  'sikeyim',
  'sikerim',
  'gavat',
  'kahpe',
  'ibne',
  'gotveren',
  'götveren',
  'fuck',
  'shit',
  'bitch',
  'cunt',
  'nigger',
  'nigga',
  'faggot',
  'whore',
  'slut',
  'rape',
  'hitler',
  'nazi',
  'dick',
  'pussy',
  'porn',
];
const MAP: Record<string, string> = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  $: 's',
  '!': 'i',
};
export function cleanName(raw: string, fallback: string): string {
  const s = [
    ...raw
      .normalize('NFC')
      .replace(/[\p{C}\p{Zl}\p{Zp}<>]/gu, '')
      .replace(/\s+/g, ' ')
      .trim(),
  ]
    .slice(0, 16)
    .join('')
    .trim();
  if (!s) return fallback;
  const flat = [...s.toLocaleLowerCase('tr')]
    .map((c) => MAP[c] ?? c)
    .join('')
    .replace(/[^\p{L}]/gu, '')
    .replace(/(.)\1+/gu, '$1');
  return BAD.some((w) => flat.includes(w.replace(/(.)\1+/gu, '$1'))) ? fallback : s;
}

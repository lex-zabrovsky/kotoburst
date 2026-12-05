/** Fold an answer so equivalent spellings compare equal: NFKC, no whitespace, katakana → hiragana. */
export function normalizeAnswer(s: string): string {
  return s
    .normalize('NFKC')
    .replace(/\s/g, '')
    .replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
}

/** Number of leading characters two strings share. */
export function commonPrefixLength(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

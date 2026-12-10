const normalizedWords = new Map<string, string>();

export function normalizeKeyword(word: string) {
  const cached = normalizedWords.get(word);
  if (cached !== undefined) return cached;
  const normalized = word.normalize('NFKC').trim().toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ');
  if (normalizedWords.size < 4096 && word.length <= 160) normalizedWords.set(word, normalized);
  return normalized;
}

export function hasKeyword(keywords: readonly string[] | undefined, ...expected: string[]) {
  if (!keywords?.length || !expected.length) return false;
  if (expected.length === 1) {
    const name = normalizeKeyword(expected[0]);
    return keywords.some(word => normalizeKeyword(word) === name);
  }
  const names = expected.map(normalizeKeyword);
  return keywords.some(word => names.includes(normalizeKeyword(word)));
}

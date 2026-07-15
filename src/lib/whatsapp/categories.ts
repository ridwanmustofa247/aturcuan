type CategoryRow = { id: string; name: string; type: string };

function normalizeName(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
}

/** Fuzzy-ish match: exact, contains, or shared token. */
export function matchCategory(
  categories: CategoryRow[],
  type: 'INCOME' | 'EXPENSE',
  hint?: string | null
): CategoryRow | null {
  const typed = categories.filter((c) => c.type === type);
  if (!typed.length) return null;
  if (!hint) return typed[0];

  const h = normalizeName(hint);
  if (!h) return typed[0];

  const exact = typed.find((c) => normalizeName(c.name) === h);
  if (exact) return exact;

  const contains = typed.find(
    (c) => normalizeName(c.name).includes(h) || h.includes(normalizeName(c.name))
  );
  if (contains) return contains;

  const hintTokens = h.split(/\s+/).filter(Boolean);
  let best: CategoryRow | null = null;
  let bestScore = 0;
  for (const c of typed) {
    const name = normalizeName(c.name);
    const score = hintTokens.filter((t) => name.includes(t)).length;
    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }
  if (best && bestScore > 0) return best;

  // Common Indonesian keyword fallbacks
  const keywords: Record<string, string[]> = {
    bbm: ['bensin', 'bbm', 'solar', 'pertamax'],
    makanan: ['makan', 'makanan', 'kopi', 'makanan & minuman', 'konsumsi'],
    penjualan: ['jual', 'penjualan', 'omzet', 'order'],
    gaji: ['gaji', 'upah', 'salary'],
    utilitas: ['listrik', 'air', 'internet', 'pulsa'],
  };
  for (const c of typed) {
    const name = normalizeName(c.name);
    for (const [key, words] of Object.entries(keywords)) {
      if (name.includes(key) || words.some((w) => name.includes(w))) {
        if (words.some((w) => h.includes(w)) || h.includes(key)) return c;
      }
    }
  }

  return typed[0];
}

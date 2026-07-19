type Identified = { id: string };
type Named = { name: string };

function normalizeName(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function resolveExplicitReference<T extends Identified>(
  rows: T[],
  reference: string
): T | null {
  const normalized = reference.trim().toLowerCase();
  const exact = rows.find((row) => row.id.toLowerCase() === normalized);
  if (exact) return exact;
  const prefix = rows.filter((row) => row.id.toLowerCase().startsWith(normalized));
  return prefix.length === 1 ? prefix[0] : null;
}

/** Match rekening by display name (exact, then unique partial). */
export function matchAccountByName<T extends Named>(
  accounts: T[],
  hint: string
): { match: T } | { ambiguous: T[] } | { notFound: true } {
  const key = normalizeName(hint);
  if (!key) return { notFound: true };
  const exact = accounts.find((account) => normalizeName(account.name) === key);
  if (exact) return { match: exact };
  const matches = accounts.filter((account) => {
    const name = normalizeName(account.name);
    return name.includes(key) || key.includes(name);
  });
  if (matches.length === 1) return { match: matches[0] };
  if (matches.length > 1) return { ambiguous: matches };
  return { notFound: true };
}

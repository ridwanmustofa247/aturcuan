type Identified = { id: string };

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

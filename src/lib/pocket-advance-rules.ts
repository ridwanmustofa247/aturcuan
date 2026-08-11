export type AdvanceEdge = { borrowerPocketId: string; lenderPocketId: string };

export function wouldCreateAdvanceCycle(
  edges: AdvanceEdge[],
  borrowerPocketId: string,
  lenderPocketId: string
) {
  if (borrowerPocketId === lenderPocketId) return true;
  const graph = new Map<string, string[]>();
  for (const edge of edges) {
    const targets = graph.get(edge.borrowerPocketId) ?? [];
    targets.push(edge.lenderPocketId);
    graph.set(edge.borrowerPocketId, targets);
  }

  const queue = [lenderPocketId];
  const seen = new Set<string>();
  while (queue.length) {
    const node = queue.shift()!;
    if (node === borrowerPocketId) return true;
    if (seen.has(node)) continue;
    seen.add(node);
    queue.push(...(graph.get(node) ?? []));
  }
  return false;
}

export type OutstandingAdvance = {
  id: string;
  outstandingAmount: number;
  date: Date;
  createdAt?: Date;
};

export function suggestedRepaymentAmount(input: {
  borrowerBalance: number;
  minimumSafeBalance: number | null;
  outstandingAmount: number;
  accountBalance?: number;
}) {
  if (input.minimumSafeBalance == null) return 0;
  const pocketSurplus = Math.max(
    0,
    Math.floor(input.borrowerBalance - input.minimumSafeBalance)
  );
  const accountBalance = Math.max(
    0,
    Math.floor(input.accountBalance ?? Number.MAX_SAFE_INTEGER)
  );
  return Math.min(
    pocketSurplus,
    accountBalance,
    Math.max(0, Math.floor(input.outstandingAmount))
  );
}

export function allocateRepaymentOldestFirst(
  advances: OutstandingAdvance[],
  requestedAmount: number
) {
  let remaining = Math.max(0, Math.floor(requestedAmount));
  return [...advances]
    .sort(
      (left, right) =>
        left.date.getTime() - right.date.getTime() ||
        (left.createdAt?.getTime() ?? 0) - (right.createdAt?.getTime() ?? 0) ||
        left.id.localeCompare(right.id)
    )
    .map((advance) => {
      const amount = Math.min(
        remaining,
        Math.max(0, Math.floor(advance.outstandingAmount))
      );
      remaining -= amount;
      return { pocketAdvanceId: advance.id, amount };
    })
    .filter((allocation) => allocation.amount > 0);
}

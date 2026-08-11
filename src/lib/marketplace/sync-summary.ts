export function reconcileNewOrderSummary<T>({
  createdDuringSync,
  unseenSinceLastView,
  unseenOrders,
}: {
  createdDuringSync: number;
  unseenSinceLastView: number;
  unseenOrders: T[];
}) {
  return {
    // Webhooks can persist an order before the user starts a manual sync. In
    // that case the sync job reports an update, while the order is still new
    // to the user. Keep either signal so the result does not incorrectly say 0.
    count: Math.max(0, createdDuringSync, unseenSinceLastView),
    orders: unseenOrders.slice(0, 4),
  };
}

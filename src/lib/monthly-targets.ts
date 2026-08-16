/**
 * Allows older deployments to keep rendering while the database migration for
 * Target Bulanan is still waiting to be applied.
 */
export function isMonthlyTargetTableMissing(error: unknown) {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "P2021"
  );
}

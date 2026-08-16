import Link from "next/link";
import { ArrowRight, Landmark, WalletCards } from "lucide-react";
import { formatCurrency } from "@/lib/utils";

type DashboardAccountBalance = {
  id: string;
  name: string;
  type: string;
  balance: number;
  color?: string | null;
};

type DashboardPocketBalance = {
  id?: string;
  name: string;
  percentage: number;
  amount: number;
  pocketBalance?: number;
  color?: string | null;
  accountName?: string | null;
};

type DashboardCompactBalancesProps = {
  accounts: DashboardAccountBalance[];
  pockets: DashboardPocketBalance[];
  totalBalance: number;
  totalAllocated: number;
};

export default function DashboardCompactBalances({
  accounts,
  pockets,
  totalBalance,
  totalAllocated,
}: DashboardCompactBalancesProps) {
  const visibleAccounts = [...accounts].sort(
    (left, right) => right.balance - left.balance,
  );
  const visiblePockets = pockets.slice(0, 4);

  return (
    <section
      className="dashboard-compact-balances"
      aria-label="Ringkasan saldo"
    >
      <article
        className="glass-card dashboard-compact-balance-card"
        data-tour="dash-accounts"
      >
        <div className="dashboard-compact-balance-header">
          <div className="dashboard-compact-balance-title">
            <span className="is-blue">
              <Landmark size={17} aria-hidden />
            </span>
            <div>
              <small>Saldo rekening</small>
              <strong className="currency">
                {formatCurrency(totalBalance)}
              </strong>
            </div>
          </div>
          <Link href="/accounts" aria-label="Lihat semua rekening">
            Lihat semua <ArrowRight size={14} aria-hidden />
          </Link>
        </div>

        {visibleAccounts.length > 0 ? (
          <div className="dashboard-compact-balance-list">
            {visibleAccounts.map((account) => (
              <div className="dashboard-compact-balance-row" key={account.id}>
                <span
                  className="dashboard-compact-balance-dot"
                  style={{ background: account.color || "var(--blue)" }}
                />
                <span className="dashboard-compact-balance-name">
                  <strong>{account.name}</strong>
                  <small>
                    {account.type === "CASH"
                      ? "Kas"
                      : account.type === "EWALLET"
                        ? "E-wallet"
                        : "Bank"}
                  </small>
                </span>
                <strong
                  className={`currency ${account.balance < 0 ? "is-negative" : ""}`}
                >
                  {formatCurrency(account.balance)}
                </strong>
              </div>
            ))}
          </div>
        ) : (
          <div className="dashboard-compact-empty">Belum ada rekening.</div>
        )}

      </article>

      <article
        className="glass-card dashboard-compact-balance-card"
        data-tour="dash-pockets"
      >
        <div className="dashboard-compact-balance-header">
          <div className="dashboard-compact-balance-title">
            <span className="is-purple">
              <WalletCards size={17} aria-hidden />
            </span>
            <div>
              <small>Saldo kantong</small>
              <strong className="currency">
                {formatCurrency(totalAllocated)}
              </strong>
            </div>
          </div>
          <Link href="/accounts?tab=kantong" aria-label="Lihat semua kantong">
            Lihat semua <ArrowRight size={14} aria-hidden />
          </Link>
        </div>

        {visiblePockets.length > 0 ? (
          <div className="dashboard-compact-balance-list">
            {visiblePockets.map((pocket, index) => {
              const balance = pocket.pocketBalance ?? pocket.amount;
              return (
                <div
                  className="dashboard-compact-balance-row"
                  key={pocket.id || `${pocket.name}-${index}`}
                >
                  <span
                    className="dashboard-compact-balance-dot"
                    style={{ background: pocket.color || "var(--purple)" }}
                  />
                  <span className="dashboard-compact-balance-name">
                    <strong>
                      {pocket.name} <em>{pocket.percentage || 0}%</em>
                    </strong>
                    <small>
                      {pocket.accountName || "Belum tertaut rekening"}
                    </small>
                  </span>
                  <strong
                    className={`currency ${balance < 0 ? "is-negative" : ""}`}
                  >
                    {formatCurrency(balance)}
                  </strong>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="dashboard-compact-empty">
            Belum ada kantong alokasi.
          </div>
        )}

        {pockets.length > visiblePockets.length && (
          <div className="dashboard-compact-balance-more">
            +{pockets.length - visiblePockets.length} kantong lainnya
          </div>
        )}
      </article>
    </section>
  );
}

import Link from "next/link";
import type { LucideIcon } from "lucide-react";
import {
  ArrowLeftRight,
  ArrowRight,
  CircleCheckBig,
  CircleMinus,
  CirclePlus,
  Link2,
  ListTodo,
  SlidersHorizontal,
  Sparkles,
  WalletCards,
} from "lucide-react";
import { formatCurrency } from "@/lib/utils";
import DashboardPeriodInsightCard from "@/components/DashboardPeriodInsightCard";

type DashboardCommandAllocation = {
  id?: string;
  name: string;
  percentage: number;
  color: string;
  accountId?: string | null;
};

type DashboardCommandCenterProps = {
  periodLabel: string;
  allocations: DashboardCommandAllocation[];
  transferRecommendationCount: number;
  unallocatedBalance: number;
  unlinkedAccountCount: number;
  totalBalance: number;
  totalAllocated: number;
  totalsMismatch: boolean;
  allocationBalanceMismatch: boolean;
  unallocatedIncomeCount: number;
  unallocatedIncomeAmount: number;
  comparePeriodLabel?: string;
  totalIncome: number;
  totalExpense: number;
  profit: number;
  previousIncome: number;
  previousExpense: number;
  expenseByCategory: {
    name: string;
    value: number;
    color?: string | null;
  }[];
};

type AttentionTone = "amber" | "blue" | "rose";

type AttentionItem = {
  title: string;
  detail: string;
  href: string;
  action: string;
  icon: LucideIcon;
  tone: AttentionTone;
};

function formatPercentage(value: number) {
  return Number.isInteger(value) ? value.toFixed(0) : value.toFixed(1);
}

export default function DashboardCommandCenter({
  periodLabel,
  allocations,
  transferRecommendationCount,
  unallocatedBalance,
  unlinkedAccountCount,
  totalBalance,
  totalAllocated,
  totalsMismatch,
  allocationBalanceMismatch,
  unallocatedIncomeCount,
  unallocatedIncomeAmount,
  comparePeriodLabel,
  totalIncome,
  totalExpense,
  profit,
  previousIncome,
  previousExpense,
  expenseByCategory,
}: DashboardCommandCenterProps) {
  const plannedAllocations = allocations.filter(
    (allocation) => allocation.percentage > 0,
  );
  const totalPercentage = plannedAllocations.reduce(
    (total, allocation) => total + allocation.percentage,
    0,
  );
  const unlinkedPocketCount = plannedAllocations.filter(
    (allocation) => !allocation.accountId,
  ).length;
  const hasUnallocatedBalance = Math.abs(unallocatedBalance) >= 1;
  const hasBalanceMismatch =
    allocationBalanceMismatch || (totalsMismatch && !hasUnallocatedBalance);

  const attentionItems: AttentionItem[] = [];

  if (unallocatedIncomeCount > 0) {
    attentionItems.push({
      title: `${unallocatedIncomeCount} pemasukan belum dialokasikan`,
      detail: `${formatCurrency(unallocatedIncomeAmount)} belum masuk pembagian kantong.`,
      href: "/transactions?type=income&allocation=unallocated&action=allocate",
      action: "Alokasikan sekarang",
      icon: ListTodo,
      tone: "amber",
    });
  }

  if (
    plannedAllocations.length === 0 ||
    Math.abs(totalPercentage - 100) >= 0.01
  ) {
    attentionItems.push({
      title:
        plannedAllocations.length === 0
          ? "Atur pembagian kantong"
          : "Lengkapi pembagian kantong",
      detail:
        plannedAllocations.length === 0
          ? "Belum ada target alokasi untuk pemasukan pada periode ini."
          : `Total pembagian saat ini ${formatPercentage(totalPercentage)}%. Sesuaikan hingga 100%.`,
      href: "/accounts?tab=kantong",
      action: "Atur kantong",
      icon: SlidersHorizontal,
      tone: "blue",
    });
  }

  if (transferRecommendationCount > 0) {
    attentionItems.push({
      title: `Selesaikan ${transferRecommendationCount} saran transfer`,
      detail:
        "Lokasi dana di rekening belum mengikuti target kantong yang sudah dibuat.",
      href: "/accounts",
      action: "Lihat saran",
      icon: ArrowLeftRight,
      tone: "amber",
    });
  }

  if (unlinkedAccountCount > 0) {
    attentionItems.push({
      title: `${unlinkedAccountCount} rekening belum tertaut kantong`,
      detail: hasUnallocatedBalance
        ? `${formatCurrency(Math.abs(unallocatedBalance))} masih berada di rekening tanpa kantong tertaut.`
        : "Tautkan rekening agar saldo dan alokasi tetap terbaca dengan tepat.",
      href: "/accounts?tab=kantong",
      action: "Tautkan",
      icon: Link2,
      tone: "blue",
    });
  }

  if (unlinkedPocketCount > 0) {
    attentionItems.push({
      title: `${unlinkedPocketCount} kantong belum punya rekening`,
      detail:
        "Tautkan rekening agar saldo dan rekomendasi transfer bisa dihitung dengan tepat.",
      href: "/accounts?tab=kantong",
      action: "Lengkapi",
      icon: WalletCards,
      tone: "blue",
    });
  }

  if (hasBalanceMismatch) {
    attentionItems.push({
      title: "Periksa kecocokan saldo",
      detail: `Total rekening ${formatCurrency(totalBalance)} belum sama dengan total kantong ${formatCurrency(totalAllocated)}.`,
      href: "/accounts",
      action: "Periksa",
      icon: WalletCards,
      tone: "rose",
    });
  }

  const quickActions = [
    {
      label: "Pemasukan",
      href: "/transactions?type=income&action=new",
      icon: CirclePlus,
      tone: "emerald",
    },
    {
      label: "Pengeluaran",
      href: "/transactions?type=expense&action=new",
      icon: CircleMinus,
      tone: "rose",
    },
    {
      label: "Transfer",
      href: "/accounts?action=transfer",
      icon: ArrowLeftRight,
      tone: "blue",
    },
    {
      label: "Alokasikan",
      href: "/transactions?type=income&allocation=unallocated&action=allocate",
      icon: ListTodo,
      tone: "purple",
    },
  ] as const;

  return (
    <section
      className="dashboard-command-center"
      aria-label="Pusat tindakan keuangan"
    >
      <article className="dashboard-command-card dashboard-command-card--focus">
        <div className="dashboard-command-header">
          <div>
            <div className="dashboard-command-eyebrow">
              <Sparkles size={14} aria-hidden />
              Fokus sekarang
            </div>
            <h2>Yang perlu kamu lakukan</h2>
            <p>
              {attentionItems.length > 0
                ? `Rapikan ${attentionItems.length} hal agar posisi keuangan ${periodLabel.toLowerCase()} tetap akurat.`
                : `Posisi keuangan ${periodLabel.toLowerCase()} sudah rapi.`}
            </p>
          </div>
          <span
            className={`dashboard-command-status ${attentionItems.length === 0 ? "is-clear" : "is-attention"}`}
          >
            {attentionItems.length === 0
              ? "Semua rapi"
              : `${attentionItems.length} perlu dicek`}
          </span>
        </div>

        <div className="dashboard-attention-list">
          {attentionItems.length > 0 ? (
            attentionItems.map((item) => {
              const Icon = item.icon;
              return (
                <Link
                  href={item.href}
                  className={`dashboard-attention-item is-${item.tone}`}
                  key={`${item.title}-${item.href}`}
                >
                  <span className="dashboard-attention-icon">
                    <Icon size={17} aria-hidden />
                  </span>
                  <span className="dashboard-attention-copy">
                    <strong>{item.title}</strong>
                    <small>{item.detail}</small>
                  </span>
                  <span className="dashboard-attention-action">
                    {item.action}
                    <ArrowRight size={14} aria-hidden />
                  </span>
                </Link>
              );
            })
          ) : (
            <div className="dashboard-all-clear">
              <span>
                <CircleCheckBig size={20} aria-hidden />
              </span>
              <div>
                <strong>Tidak ada hal mendesak</strong>
                <small>Semua rekening dan kantong sudah siap dipantau.</small>
              </div>
            </div>
          )}
        </div>

        <div className="dashboard-quick-actions">
          <span>Aksi cepat</span>
          <div className="dashboard-quick-action-grid">
            {quickActions.map((action) => {
              const Icon = action.icon;
              return (
                <Link
                  href={action.href}
                  key={action.label}
                  className={`dashboard-quick-action is-${action.tone}`}
                >
                  <Icon size={17} aria-hidden />
                  <span>{action.label}</span>
                </Link>
              );
            })}
          </div>
        </div>
      </article>

      <DashboardPeriodInsightCard
        periodLabel={periodLabel}
        comparePeriodLabel={comparePeriodLabel}
        totalIncome={totalIncome}
        totalExpense={totalExpense}
        profit={profit}
        previousIncome={previousIncome}
        previousExpense={previousExpense}
        expenseByCategory={expenseByCategory}
      />
    </section>
  );
}

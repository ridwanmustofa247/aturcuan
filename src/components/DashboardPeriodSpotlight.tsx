import Link from "next/link";
import { Building2, CalendarRange, Pencil, User } from "lucide-react";
import DashboardPeriodFilter from "@/components/DashboardPeriodFilter";
import type { DashboardPeriodInput } from "@/lib/dashboard-period";

type DashboardCompany = {
  name: string;
  displayName?: string;
  accountType?: string;
  logo?: string | null;
  avatar?: string | null;
} | null;

type DashboardPeriodSpotlightProps = {
  period: DashboardPeriodInput;
  periodLabel: string;
  company: DashboardCompany;
  onPeriodChange: (period: DashboardPeriodInput) => void;
};

export default function DashboardPeriodSpotlight({
  period,
  periodLabel,
  company,
  onPeriodChange,
}: DashboardPeriodSpotlightProps) {
  const companyName =
    company?.displayName || company?.name || "Profil belum tersedia";
  const isIndividual = company?.accountType === "INDIVIDUAL";
  const image = isIndividual ? company?.avatar : company?.logo;

  return (
    <section className="dashboard-period-spotlight" data-tour="dash-header">
      <div className="dashboard-period-identity">
        <span className="dashboard-period-icon">
          <CalendarRange size={20} aria-hidden />
        </span>
        <div>
          <span>Periode dashboard</span>
          <strong>{periodLabel}</strong>
          <small>Semua angka di halaman ini mengikuti periode tersebut.</small>
        </div>
      </div>

      <div className="dashboard-period-control" data-tour="dash-period">
        <DashboardPeriodFilter value={period} onChange={onPeriodChange} />
      </div>

      {company && (
        <div className="dashboard-company-chip">
          <span className="dashboard-company-avatar">
            {image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={image}
                alt={companyName}
                className={isIndividual ? "" : "is-logo"}
                referrerPolicy="no-referrer"
              />
            ) : isIndividual ? (
              <User size={17} aria-hidden />
            ) : (
              <Building2 size={17} aria-hidden />
            )}
          </span>
          <span className="dashboard-company-copy">
            <small>{isIndividual ? "Profil aktif" : "Usaha aktif"}</small>
            <strong>{companyName}</strong>
          </span>
          <Link href="/settings?tab=profil" aria-label="Edit profil">
            <Pencil size={14} aria-hidden />
          </Link>
        </div>
      )}
    </section>
  );
}

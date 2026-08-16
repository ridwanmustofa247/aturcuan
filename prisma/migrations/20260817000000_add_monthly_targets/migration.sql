-- Sasaran omzet, pengeluaran, dan profit yang disimpan per perusahaan dan bulan.
CREATE TABLE "MonthlyTarget" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "period" TEXT NOT NULL,
    "incomeTarget" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "expenseLimit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "profitTarget" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MonthlyTarget_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MonthlyTarget_companyId_period_key"
ON "MonthlyTarget"("companyId", "period");


ALTER TABLE "MonthlyTarget"
ADD CONSTRAINT "MonthlyTarget_companyId_fkey"
FOREIGN KEY ("companyId") REFERENCES "Company"("id")
ON DELETE CASCADE ON UPDATE CASCADE;

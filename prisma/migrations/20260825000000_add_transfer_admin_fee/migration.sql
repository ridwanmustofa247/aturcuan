ALTER TABLE "AccountTransfer" ADD COLUMN "adminFee" DOUBLE PRECISION NOT NULL DEFAULT 0;

ALTER TABLE "Transaction" ADD COLUMN "transferAdminFeeForId" TEXT;

CREATE UNIQUE INDEX "Transaction_transferAdminFeeForId_key" ON "Transaction"("transferAdminFeeForId");

ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_transferAdminFeeForId_fkey"
FOREIGN KEY ("transferAdminFeeForId") REFERENCES "AccountTransfer"("id") ON DELETE CASCADE ON UPDATE CASCADE;

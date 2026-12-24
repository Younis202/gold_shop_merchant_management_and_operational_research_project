ALTER TABLE "ShopSetting" ADD COLUMN "backupEnabled" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "ShopSetting" ADD COLUMN "backupDir" TEXT;
ALTER TABLE "ShopSetting" ADD COLUMN "backupHour" INTEGER NOT NULL DEFAULT 23;
ALTER TABLE "ShopSetting" ADD COLUMN "backupRetention" INTEGER NOT NULL DEFAULT 14;
ALTER TABLE "ShopSetting" ADD COLUMN "lastBackupAt" DATETIME;
ALTER TABLE "ShopSetting" ADD COLUMN "lastBackupError" TEXT;
ALTER TABLE "ShopSetting" ADD COLUMN "etaStatus" TEXT NOT NULL DEFAULT 'UNCONFIRMED';
ALTER TABLE "ShopSetting" ADD COLUMN "taxRegistrationNumber" TEXT;
CREATE TABLE "TaxRuleVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "effectiveFrom" DATETIME NOT NULL,
    "damghaPiastersPerGram" INTEGER NOT NULL,
    "vatRateBps" INTEGER NOT NULL,
    "vatAvg21PiastersPerGram" INTEGER NOT NULL,
    "vatAvg18PiastersPerGram" INTEGER NOT NULL,
    "sourceNote" TEXT,
    "createdById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "TaxRuleVersion_tenantId_effectiveFrom_idx" ON "TaxRuleVersion"("tenantId", "effectiveFrom");
ALTER TABLE "Invoice" ADD COLUMN "taxRuleId" TEXT REFERENCES "TaxRuleVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "TaxRuleVersion" ADD COLUMN "vatAvg14PiastersPerGram" INTEGER NOT NULL DEFAULT 8047;

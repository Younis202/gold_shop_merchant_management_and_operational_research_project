-- بوابة الرقم المؤقت + دورة حياة عرض السعر
ALTER TABLE "User" ADD COLUMN "mustChangePin" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "QuoteLog" ADD COLUMN "status" TEXT NOT NULL DEFAULT 'OPEN';
ALTER TABLE "QuoteLog" ADD COLUMN "decidedAt" DATETIME;
ALTER TABLE "QuoteLog" ADD COLUMN "decidedById" TEXT;
-- القديم: اشترى = BOUGHT، وسجل بسبب = مشي LEFT، وغير كده لسه مفتوح
UPDATE "QuoteLog" SET "status" = 'BOUGHT', "decidedAt" = "createdAt" WHERE "bought" = true;
UPDATE "QuoteLog" SET "status" = 'LEFT', "decidedAt" = "createdAt" WHERE "bought" = false AND "reason" IS NOT NULL;
CREATE INDEX "QuoteLog_tenantId_status_createdAt_idx" ON "QuoteLog"("tenantId", "status", "createdAt");

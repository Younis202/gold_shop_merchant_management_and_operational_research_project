-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "pinHash" TEXT NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ShopSetting" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'main',
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "shopName" TEXT NOT NULL DEFAULT 'محل دهب',
    "locale" TEXT NOT NULL DEFAULT 'ar',
    "digitStyle" TEXT NOT NULL DEFAULT 'arab',
    "damghaPiastersPerGram" INTEGER NOT NULL DEFAULT 900,
    "vatRateBps" INTEGER NOT NULL DEFAULT 1400,
    "vatAvg21PiastersPerGram" INTEGER NOT NULL DEFAULT 6441,
    "vatAvg18PiastersPerGram" INTEGER NOT NULL DEFAULT 9664,
    "hedgeLowFineMg" INTEGER NOT NULL DEFAULT 380000,
    "hedgeHighFineMg" INTEGER NOT NULL DEFAULT 460000,
    "costOfCapitalBpsPerMonth" INTEGER NOT NULL DEFAULT 150,
    "deadAfterDays" INTEGER NOT NULL DEFAULT 120,
    "discountLimitSalesPiasters" INTEGER NOT NULL DEFAULT 50000,
    "discountLimitCashierPiasters" INTEGER NOT NULL DEFAULT 0,
    "openingCashPiasters" INTEGER NOT NULL DEFAULT 1000000,
    "monthlyFixedCostPiasters" INTEGER NOT NULL DEFAULT 4500000,
    "openDaysPerMonth" INTEGER NOT NULL DEFAULT 26,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "PriceBoard" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "branchId" TEXT NOT NULL DEFAULT 'main',
    "version" INTEGER NOT NULL,
    "note" TEXT,
    "createdById" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PriceBoard_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PriceLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "boardId" TEXT NOT NULL,
    "karat" INTEGER NOT NULL,
    "sellPiastersPerGram" INTEGER NOT NULL,
    "buyPiastersPerGram" INTEGER NOT NULL,
    CONSTRAINT "PriceLine_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "PriceBoard" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "nationalId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Counterparty" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "phone" TEXT,
    "settlementUnit" TEXT NOT NULL DEFAULT 'EQUIV21',
    "wastageToleranceBps" INTEGER NOT NULL DEFAULT 150,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "Piece" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "branchId" TEXT NOT NULL DEFAULT 'main',
    "tag" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "karat" INTEGER NOT NULL,
    "grossMg" INTEGER NOT NULL,
    "stoneMg" INTEGER NOT NULL DEFAULT 0,
    "otherDeductionMg" INTEGER NOT NULL DEFAULT 0,
    "netMg" INTEGER NOT NULL,
    "makingPiastersPerGram" INTEGER NOT NULL,
    "hallmarkStatus" TEXT NOT NULL DEFAULT 'HALLMARKED',
    "status" TEXT NOT NULL DEFAULT 'IN_STOCK',
    "supplierId" TEXT,
    "source" TEXT NOT NULL DEFAULT 'SUPPLIER',
    "photoUrl" TEXT,
    "location" TEXT NOT NULL DEFAULT 'MAIN_VAULT',
    "intakeAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Piece_supplierId_fkey" FOREIGN KEY ("supplierId") REFERENCES "Counterparty" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Invoice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "branchId" TEXT NOT NULL DEFAULT 'main',
    "number" INTEGER NOT NULL,
    "type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'POSTED',
    "customerId" TEXT,
    "actorId" TEXT NOT NULL,
    "boardId" TEXT NOT NULL,
    "saleTotalPiasters" INTEGER NOT NULL DEFAULT 0,
    "scrapCreditPiasters" INTEGER NOT NULL DEFAULT 0,
    "discountPiasters" INTEGER NOT NULL DEFAULT 0,
    "netDuePiasters" INTEGER NOT NULL DEFAULT 0,
    "reversalOfId" TEXT,
    "sellerIdMasked" TEXT,
    "scrapPhotoRef" TEXT,
    "clientUuid" TEXT,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Invoice_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Invoice_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "Invoice_boardId_fkey" FOREIGN KEY ("boardId") REFERENCES "PriceBoard" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "InvoiceLine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "pieceId" TEXT,
    "description" TEXT NOT NULL,
    "karat" INTEGER NOT NULL,
    "grossMg" INTEGER NOT NULL,
    "stoneMg" INTEGER NOT NULL DEFAULT 0,
    "otherDeductionMg" INTEGER NOT NULL DEFAULT 0,
    "netMg" INTEGER NOT NULL,
    "pricePiastersPerGram" INTEGER NOT NULL,
    "metalPiasters" INTEGER NOT NULL DEFAULT 0,
    "makingPiasters" INTEGER NOT NULL DEFAULT 0,
    "makingPiastersPerGram" INTEGER NOT NULL DEFAULT 0,
    "vatBasePiasters" INTEGER NOT NULL DEFAULT 0,
    "vatPiasters" INTEGER NOT NULL DEFAULT 0,
    "damghaPiasters" INTEGER NOT NULL DEFAULT 0,
    "deductionBps" INTEGER NOT NULL DEFAULT 0,
    "assayKarat" INTEGER,
    "lineTotalPiasters" INTEGER NOT NULL,
    CONSTRAINT "InvoiceLine_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "InvoiceLine_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "Piece" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoiceId" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "amountPiasters" INTEGER NOT NULL,
    CONSTRAINT "Payment_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "GramPosting" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "branchId" TEXT NOT NULL DEFAULT 'main',
    "account" TEXT NOT NULL,
    "karat" INTEGER NOT NULL,
    "deltaMg" INTEGER NOT NULL,
    "fineDeltaMg" INTEGER NOT NULL,
    "memo" TEXT NOT NULL,
    "invoiceId" TEXT,
    "counterpartyId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "GramPosting_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "GramPosting_counterpartyId_fkey" FOREIGN KEY ("counterpartyId") REFERENCES "Counterparty" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "MoneyPosting" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "branchId" TEXT NOT NULL DEFAULT 'main',
    "account" TEXT NOT NULL,
    "deltaPiasters" INTEGER NOT NULL,
    "memo" TEXT NOT NULL,
    "invoiceId" TEXT,
    "counterpartyId" TEXT,
    "customerId" TEXT,
    "expenseId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "MoneyPosting_invoiceId_fkey" FOREIGN KEY ("invoiceId") REFERENCES "Invoice" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MoneyPosting_counterpartyId_fkey" FOREIGN KEY ("counterpartyId") REFERENCES "Counterparty" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "MoneyPosting_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CounterpartyMovement" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "counterpartyId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "karat" INTEGER NOT NULL DEFAULT 21,
    "gramsMg" INTEGER NOT NULL DEFAULT 0,
    "makingPiasters" INTEGER NOT NULL DEFAULT 0,
    "wastageMg" INTEGER NOT NULL DEFAULT 0,
    "actorId" TEXT NOT NULL,
    "note" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CounterpartyMovement_counterpartyId_fkey" FOREIGN KEY ("counterpartyId") REFERENCES "Counterparty" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CounterpartyMovement_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CustodyItem" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "customerId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "karat" INTEGER NOT NULL DEFAULT 21,
    "grossMg" INTEGER NOT NULL,
    "netMg" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'HELD',
    "pieceId" TEXT,
    "depositPiasters" INTEGER NOT NULL DEFAULT 0,
    "promisedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveredAt" DATETIME,
    CONSTRAINT "CustodyItem_customerId_fkey" FOREIGN KEY ("customerId") REFERENCES "Customer" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "CustodyItem_pieceId_fkey" FOREIGN KEY ("pieceId") REFERENCES "Piece" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DailyClosing" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "branchId" TEXT NOT NULL DEFAULT 'main',
    "dayKey" TEXT NOT NULL,
    "actorId" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'LOCKED',
    "openingCashPiasters" INTEGER NOT NULL,
    "openingSource" TEXT NOT NULL DEFAULT 'SETTINGS',
    "openingDayKey" TEXT,
    "movementsPiasters" INTEGER NOT NULL DEFAULT 0,
    "expensesPiasters" INTEGER NOT NULL DEFAULT 0,
    "expectedCashPiasters" INTEGER NOT NULL,
    "countedCashPiasters" INTEGER NOT NULL,
    "variancePiasters" INTEGER NOT NULL,
    "denominationsJson" TEXT NOT NULL DEFAULT '{}',
    "gramsOutMg" INTEGER NOT NULL,
    "gramsInMg" INTEGER NOT NULL,
    "note" TEXT,
    "lockedAt" DATETIME,
    "unlockedAt" DATETIME,
    "unlockedById" TEXT,
    "unlockReason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DailyClosing_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "DailyClosing_unlockedById_fkey" FOREIGN KEY ("unlockedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "branchId" TEXT NOT NULL DEFAULT 'main',
    "dayKey" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "amountPiasters" INTEGER NOT NULL,
    "note" TEXT,
    "actorId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Expense_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Stocktake" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "actorId" TEXT NOT NULL,
    "expectedPieces" INTEGER NOT NULL,
    "countedPieces" INTEGER NOT NULL,
    "expectedMg" INTEGER NOT NULL,
    "countedMg" INTEGER NOT NULL,
    "missingTagsJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Stocktake_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT NOT NULL,
    "prevHash" TEXT NOT NULL,
    "hash" TEXT NOT NULL,
    "hashVersion" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditEvent_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "QuoteLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "branchId" TEXT NOT NULL DEFAULT 'main',
    "actorId" TEXT NOT NULL,
    "boardId" TEXT,
    "karat" INTEGER NOT NULL DEFAULT 21,
    "gramsMg" INTEGER NOT NULL DEFAULT 0,
    "quotedMakingPiastersPerGram" INTEGER NOT NULL DEFAULT 0,
    "bought" BOOLEAN NOT NULL DEFAULT false,
    "reason" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "SessionDevice" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "userId" TEXT NOT NULL,
    "userAgent" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revokedAt" DATETIME
);

-- CreateTable
CREATE TABLE "SequenceCounter" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "value" INTEGER NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "ApprovalRequest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenantId" TEXT NOT NULL DEFAULT 'demo-shop',
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "entity" TEXT NOT NULL,
    "entityId" TEXT,
    "summary" TEXT NOT NULL,
    "amountPiasters" INTEGER,
    "requestedById" TEXT NOT NULL,
    "decidedById" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "decidedAt" DATETIME,
    CONSTRAINT "ApprovalRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ApprovalRequest_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "PriceBoard_tenantId_version_key" ON "PriceBoard"("tenantId", "version");

-- CreateIndex
CREATE UNIQUE INDEX "PriceLine_boardId_karat_key" ON "PriceLine"("boardId", "karat");

-- CreateIndex
CREATE UNIQUE INDEX "Piece_tag_key" ON "Piece"("tag");

-- CreateIndex
CREATE INDEX "Piece_tenantId_status_karat_idx" ON "Piece"("tenantId", "status", "karat");

-- CreateIndex
CREATE INDEX "Piece_supplierId_idx" ON "Piece"("supplierId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_clientUuid_key" ON "Invoice"("clientUuid");

-- CreateIndex
CREATE INDEX "Invoice_tenantId_status_createdAt_idx" ON "Invoice"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "Invoice_customerId_idx" ON "Invoice"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "Invoice_tenantId_number_key" ON "Invoice"("tenantId", "number");

-- CreateIndex
CREATE INDEX "InvoiceLine_invoiceId_idx" ON "InvoiceLine"("invoiceId");

-- CreateIndex
CREATE INDEX "InvoiceLine_pieceId_idx" ON "InvoiceLine"("pieceId");

-- CreateIndex
CREATE INDEX "Payment_invoiceId_idx" ON "Payment"("invoiceId");

-- CreateIndex
CREATE INDEX "GramPosting_tenantId_account_karat_createdAt_idx" ON "GramPosting"("tenantId", "account", "karat", "createdAt");

-- CreateIndex
CREATE INDEX "GramPosting_invoiceId_idx" ON "GramPosting"("invoiceId");

-- CreateIndex
CREATE INDEX "GramPosting_counterpartyId_idx" ON "GramPosting"("counterpartyId");

-- CreateIndex
CREATE INDEX "MoneyPosting_tenantId_account_createdAt_idx" ON "MoneyPosting"("tenantId", "account", "createdAt");

-- CreateIndex
CREATE INDEX "MoneyPosting_invoiceId_idx" ON "MoneyPosting"("invoiceId");

-- CreateIndex
CREATE INDEX "MoneyPosting_counterpartyId_idx" ON "MoneyPosting"("counterpartyId");

-- CreateIndex
CREATE INDEX "MoneyPosting_expenseId_idx" ON "MoneyPosting"("expenseId");

-- CreateIndex
CREATE INDEX "CounterpartyMovement_counterpartyId_createdAt_idx" ON "CounterpartyMovement"("counterpartyId", "createdAt");

-- CreateIndex
CREATE INDEX "CustodyItem_tenantId_status_idx" ON "CustodyItem"("tenantId", "status");

-- CreateIndex
CREATE INDEX "CustodyItem_customerId_idx" ON "CustodyItem"("customerId");

-- CreateIndex
CREATE UNIQUE INDEX "DailyClosing_tenantId_branchId_dayKey_key" ON "DailyClosing"("tenantId", "branchId", "dayKey");

-- CreateIndex
CREATE INDEX "Expense_tenantId_dayKey_idx" ON "Expense"("tenantId", "dayKey");

-- CreateIndex
CREATE INDEX "Expense_tenantId_category_idx" ON "Expense"("tenantId", "category");

-- CreateIndex
CREATE UNIQUE INDEX "AuditEvent_hash_key" ON "AuditEvent"("hash");

-- CreateIndex
CREATE INDEX "AuditEvent_tenantId_createdAt_idx" ON "AuditEvent"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "QuoteLog_tenantId_createdAt_idx" ON "QuoteLog"("tenantId", "createdAt");

-- CreateIndex
CREATE INDEX "SessionDevice_userId_revokedAt_idx" ON "SessionDevice"("userId", "revokedAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_status_createdAt_idx" ON "ApprovalRequest"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "ApprovalRequest_tenantId_kind_entityId_status_idx" ON "ApprovalRequest"("tenantId", "kind", "entityId", "status");


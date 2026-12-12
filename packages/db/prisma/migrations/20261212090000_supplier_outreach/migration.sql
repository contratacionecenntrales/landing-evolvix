-- CreateTable
CREATE TABLE "SupplierThread" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "factoryId" TEXT NOT NULL,
    "platform" TEXT NOT NULL,
    "supplier" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "url" TEXT,
    "imageUrl" TEXT,
    "channel" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "unitCostUsd" DOUBLE PRECISION NOT NULL,
    "moq" INTEGER NOT NULL,
    "lotUnits" INTEGER NOT NULL,
    "rank" DOUBLE PRECISION NOT NULL,
    "followUps" INTEGER NOT NULL DEFAULT 0,
    "lastSentAt" TIMESTAMP(3),
    "repliedAt" TIMESTAMP(3),
    "messages" JSONB NOT NULL DEFAULT '[]',
    "quote" JSONB,
    "policyVersion" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SupplierThread_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SupplierThread_productId_factoryId_key" ON "SupplierThread"("productId", "factoryId");
CREATE INDEX "SupplierThread_status_idx" ON "SupplierThread"("status");
CREATE INDEX "SupplierThread_lastSentAt_idx" ON "SupplierThread"("lastSentAt");

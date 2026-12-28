-- CreateTable
CREATE TABLE "CatalogScan" (
    "id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'RUNNING',
    "mode" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "keywords" TEXT[],
    "marketplaces" TEXT[],
    "policyVersion" TEXT NOT NULL,
    "inputHash" TEXT,
    "done" INTEGER NOT NULL DEFAULT 0,
    "total" INTEGER NOT NULL DEFAULT 0,
    "sweeps" JSONB NOT NULL DEFAULT '[]',
    "summary" JSONB,
    "error" TEXT,
    "createdBy" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),

    CONSTRAINT "CatalogScan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CatalogProduct" (
    "id" TEXT NOT NULL,
    "scanId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "verdict" TEXT NOT NULL,
    "score" DOUBLE PRECISION NOT NULL,
    "margin" DOUBLE PRECISION,
    "marketplaces" TEXT[],
    "imageUrl" TEXT,
    "data" JSONB NOT NULL,
    "rank" INTEGER NOT NULL,

    CONSTRAINT "CatalogProduct_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CatalogScan_createdAt_idx" ON "CatalogScan"("createdAt");

-- CreateIndex
CREATE INDEX "CatalogProduct_scanId_rank_idx" ON "CatalogProduct"("scanId", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "CatalogProduct_scanId_key_key" ON "CatalogProduct"("scanId", "key");

-- AddForeignKey
ALTER TABLE "CatalogProduct" ADD CONSTRAINT "CatalogProduct_scanId_fkey" FOREIGN KEY ("scanId") REFERENCES "CatalogScan"("id") ON DELETE CASCADE ON UPDATE CASCADE;


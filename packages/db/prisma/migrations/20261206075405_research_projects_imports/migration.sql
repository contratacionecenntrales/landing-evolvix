-- AlterTable
ALTER TABLE "DataImport" ADD COLUMN     "assignedAgent" "AgentKind",
ADD COLUMN     "format" TEXT,
ADD COLUMN     "headerMap" JSONB,
ADD COLUMN     "numberLocale" TEXT,
ADD COLUMN     "projectId" TEXT,
ADD COLUMN     "supersededAt" TIMESTAMP(3),
ADD COLUMN     "warnings" TEXT[];

-- AlterTable
ALTER TABLE "Product" ADD COLUMN     "projectId" TEXT;

-- CreateTable
CREATE TABLE "ImportRow" (
    "id" TEXT NOT NULL,
    "importId" TEXT NOT NULL,
    "line" INTEGER NOT NULL,
    "valid" BOOLEAN NOT NULL,
    "raw" JSONB NOT NULL,
    "data" JSONB,
    "asinRanks" JSONB,
    "errors" TEXT[],

    CONSTRAINT "ImportRow_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ResearchProject" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "marketplace" "Marketplace" NOT NULL,
    "establishedBrands" TEXT[],
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ResearchProject_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ImportRow_importId_valid_idx" ON "ImportRow"("importId", "valid");

-- CreateIndex
CREATE INDEX "DataImport_projectId_source_supersededAt_idx" ON "DataImport"("projectId", "source", "supersededAt");

-- CreateIndex
CREATE INDEX "Product_projectId_idx" ON "Product"("projectId");

-- AddForeignKey
ALTER TABLE "Product" ADD CONSTRAINT "Product_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ResearchProject"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DataImport" ADD CONSTRAINT "DataImport_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "ResearchProject"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ImportRow" ADD CONSTRAINT "ImportRow_importId_fkey" FOREIGN KEY ("importId") REFERENCES "DataImport"("id") ON DELETE CASCADE ON UPDATE CASCADE;

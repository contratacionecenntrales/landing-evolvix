-- CreateEnum
CREATE TYPE "DatasetKind" AS ENUM ('COMPETITOR_REVIEWS', 'SUPPLIER_QUOTES');

-- AlterTable
ALTER TABLE "AgentRun" ADD COLUMN     "conversationId" TEXT;

-- AlterTable
ALTER TABLE "Decision" ADD COLUMN     "jarvisRunId" TEXT,
ADD COLUMN     "stageAfter" "PipelineStage",
ADD COLUMN     "stageBefore" "PipelineStage";

-- AlterTable
ALTER TABLE "MemoryEntry" ADD COLUMN     "embeddingModel" TEXT,
ADD COLUMN     "sourceKey" TEXT;

-- CreateTable
CREATE TABLE "ProductDataset" (
    "id" TEXT NOT NULL,
    "productId" TEXT NOT NULL,
    "kind" "DatasetKind" NOT NULL,
    "rows" JSONB NOT NULL,
    "rowCount" INTEGER NOT NULL,
    "contentHash" CHAR(64) NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductDataset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ProductDataset_productId_kind_createdAt_idx" ON "ProductDataset"("productId", "kind", "createdAt");

-- CreateIndex
CREATE INDEX "AgentRun_conversationId_startedAt_idx" ON "AgentRun"("conversationId", "startedAt");

-- CreateIndex
CREATE UNIQUE INDEX "MemoryEntry_sourceKey_key" ON "MemoryEntry"("sourceKey");

-- CreateIndex
CREATE INDEX "MemoryEntry_embeddingModel_kind_idx" ON "MemoryEntry"("embeddingModel", "kind");

-- AddForeignKey
ALTER TABLE "ProductDataset" ADD CONSTRAINT "ProductDataset_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Embedding dimension 1536 → 1024 (JARVIS_POLICY.memory.dimensions). Vectors of another size can
-- not be converted: they are cleared (none were stored before JarvisCore) and must be re-embedded.
ALTER TABLE "MemoryEntry" ALTER COLUMN "embedding" TYPE vector(1024) USING NULL;

-- Approximate nearest-neighbour index for cosine similarity (manual: Prisma cannot declare it).
CREATE INDEX "MemoryEntry_embedding_hnsw" ON "MemoryEntry" USING hnsw ("embedding" vector_cosine_ops);

import { randomUUID } from "node:crypto";
import { Prisma, type PrismaClient } from "@prisma/client";
import type { MemoryHit, MemoryKind, MemoryRecord, MemorySearch, MemoryStore, NewMemory } from "@evolvix/jarvis";

const vectorLiteral = (v: number[]) => {
  if (v.some((x) => !Number.isFinite(x))) throw new Error("embedding con valores no finitos");
  return `[${v.join(",")}]`;
};

interface Row { id: string; kind: string; productId: string | null; content: string; metadata: unknown; createdAt: Date }

const toRecord = (r: Row): MemoryRecord => ({
  id: r.id, kind: r.kind as MemoryKind, content: r.content, productId: r.productId,
  metadata: (r.metadata ?? null) as Record<string, unknown> | null, createdAt: r.createdAt.toISOString(),
});

/** pgvector-backed executive memory (cosine distance, HNSW index). */
export class MemoryRepo implements MemoryStore {
  constructor(private readonly db: PrismaClient) {}

  async upsert(e: NewMemory & { embedding: number[]; embeddingModel: string }): Promise<{ id: string; created: boolean }> {
    const rows = await this.db.$queryRaw<Array<{ id: string; created: boolean }>>`
      INSERT INTO "MemoryEntry" ("id", "kind", "productId", "content", "metadata", "embedding", "embeddingModel", "sourceKey", "createdAt")
      VALUES (${`mem_${randomUUID()}`}, ${e.kind}::"MemoryKind", ${e.productId ?? null}, ${e.content},
              ${e.metadata ? JSON.stringify(e.metadata) : null}::jsonb, ${vectorLiteral(e.embedding)}::vector,
              ${e.embeddingModel}, ${e.sourceKey ?? null}, ${e.createdAt})
      ON CONFLICT ("sourceKey") DO UPDATE SET
        "kind" = EXCLUDED."kind", "productId" = EXCLUDED."productId", "content" = EXCLUDED."content",
        "metadata" = EXCLUDED."metadata", "embedding" = EXCLUDED."embedding", "embeddingModel" = EXCLUDED."embeddingModel"
      RETURNING "id", (xmax = 0) AS "created"`;
    return rows[0]!;
  }

  async search(vector: number[], o: MemorySearch): Promise<MemoryHit[]> {
    const v = vectorLiteral(vector);
    const kinds = o.kinds?.length ? Prisma.sql`AND "kind"::text IN (${Prisma.join(o.kinds)})` : Prisma.empty;
    const product = o.productId ? Prisma.sql`AND ("productId" IS NULL OR "productId" = ${o.productId})` : Prisma.empty;
    const rows = await this.db.$queryRaw<Array<Row & { score: number }>>`
      SELECT "id", "kind"::text AS "kind", "productId", "content", "metadata", "createdAt",
             1 - ("embedding" <=> ${v}::vector) AS "score"
      FROM "MemoryEntry"
      WHERE "embedding" IS NOT NULL AND "embeddingModel" = ${o.embeddingModel} ${kinds} ${product}
      ORDER BY "embedding" <=> ${v}::vector, "createdAt" DESC, "id"
      LIMIT ${o.limit}`;
    return rows.map((r) => ({ ...toRecord(r), score: Number(r.score) }));
  }

  async recent(o: { kinds?: MemoryKind[]; limit: number }): Promise<MemoryRecord[]> {
    const rows = await this.db.memoryEntry.findMany({
      where: o.kinds?.length ? { kind: { in: o.kinds } } : {},
      orderBy: [{ createdAt: "desc" }, { id: "asc" }],
      take: o.limit,
      select: { id: true, kind: true, productId: true, content: true, metadata: true, createdAt: true },
    });
    return rows.map(toRecord);
  }

  count() {
    return this.db.memoryEntry.count();
  }
}

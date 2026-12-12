import type { GatekeeperPolicy } from "@evolvix/gatekeeper";
import { cosine, type Embedder } from "./embedding.js";
import { JARVIS_POLICY, type JarvisPolicy } from "./policy.js";

/** Executive memory kinds (mirrors the Prisma enum MemoryKind). */
export const MEMORY_KINDS = ["DECISION", "RISK_CRITERIA", "PRODUCT_NOTE", "SUPPLIER_NOTE", "MARKET_INSIGHT", "CONVERSATION"] as const;
export type MemoryKind = (typeof MEMORY_KINDS)[number];

export const MEMORY_KIND_LABEL: Record<MemoryKind, string> = {
  DECISION: "Decisión del CEO",
  RISK_CRITERIA: "Criterio de riesgo",
  PRODUCT_NOTE: "Nota de producto",
  SUPPLIER_NOTE: "Nota de proveedor",
  MARKET_INSIGHT: "Insight de mercado",
  CONVERSATION: "Conversación",
};

export interface NewMemory {
  kind: MemoryKind;
  content: string;
  productId?: string | null;
  metadata?: Record<string, unknown>;
  /** Idempotency key: re-remembering the same source updates the entry instead of duplicating it. */
  sourceKey?: string | null;
  createdAt: Date;
}

export interface MemoryRecord {
  id: string;
  kind: MemoryKind;
  content: string;
  productId: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}
export interface MemoryHit extends MemoryRecord {
  /** Cosine similarity with the query. */
  score: number;
}

export interface MemorySearch {
  embeddingModel: string;
  kinds?: MemoryKind[];
  /** Entries of this product plus global (product-less) entries. */
  productId?: string;
  limit: number;
}

/** Persistence port for the vector memory (pgvector implementation lives in @evolvix/db). */
export interface MemoryStore {
  upsert(entry: NewMemory & { embedding: number[]; embeddingModel: string }): Promise<{ id: string; created: boolean }>;
  search(vector: number[], opts: MemorySearch): Promise<MemoryHit[]>;
  recent(opts: { kinds?: MemoryKind[]; limit: number }): Promise<MemoryRecord[]>;
}

interface StoredEntry extends MemoryRecord { embedding: number[]; embeddingModel: string; sourceKey: string | null }

/** In-memory vector store with deterministic ids and ordering (tests, demo). */
export class InMemoryMemoryStore implements MemoryStore {
  readonly entries: StoredEntry[] = [];
  private seq = 0;

  async upsert(e: NewMemory & { embedding: number[]; embeddingModel: string }) {
    const existing = e.sourceKey ? this.entries.find((x) => x.sourceKey === e.sourceKey) : undefined;
    const record = {
      kind: e.kind, content: e.content, productId: e.productId ?? null, metadata: e.metadata ?? null,
      embedding: e.embedding, embeddingModel: e.embeddingModel, sourceKey: e.sourceKey ?? null,
    };
    if (existing) {
      Object.assign(existing, record);
      return { id: existing.id, created: false };
    }
    const id = `mem_${String(++this.seq).padStart(4, "0")}`;
    this.entries.push({ ...record, id, createdAt: e.createdAt.toISOString() });
    return { id, created: true };
  }

  async search(vector: number[], o: MemorySearch): Promise<MemoryHit[]> {
    return this.entries
      .filter((e) => e.embeddingModel === o.embeddingModel)
      .filter((e) => !o.kinds?.length || o.kinds.includes(e.kind))
      .filter((e) => !o.productId || e.productId === null || e.productId === o.productId)
      .map(({ embedding, embeddingModel: _m, sourceKey: _s, ...r }) => ({ ...r, score: cosine(vector, embedding) }))
      .sort(byScore)
      .slice(0, o.limit);
  }

  async recent(o: { kinds?: MemoryKind[]; limit: number }): Promise<MemoryRecord[]> {
    return this.entries
      .filter((e) => !o.kinds?.length || o.kinds.includes(e.kind))
      .map(({ embedding: _e, embeddingModel: _m, sourceKey: _s, ...r }) => r)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id))
      .slice(0, o.limit);
  }
}

const byScore = (a: MemoryHit, b: MemoryHit) => b.score - a.score || b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id);

/** Jarvis executive memory: embed + store + recall (similarity threshold from policy). */
export class JarvisMemory {
  constructor(
    readonly embedder: Embedder,
    readonly store: MemoryStore,
    private readonly policy: JarvisPolicy = JARVIS_POLICY,
  ) {
    if (embedder.dimensions !== policy.memory.dimensions) {
      throw new Error(`embedder ${embedder.model}: ${embedder.dimensions} dimensiones, la memoria usa ${policy.memory.dimensions}`);
    }
  }

  async remember(m: NewMemory): Promise<{ id: string; created: boolean }> {
    const [embedding] = await this.embedder.embed([m.content], "document");
    return this.store.upsert({ ...m, embedding: embedding!, embeddingModel: this.embedder.model });
  }

  async recall(query: string, opts: { kinds?: MemoryKind[]; productId?: string; limit?: number } = {}): Promise<MemoryHit[]> {
    const [vector] = await this.embedder.embed([query], "query");
    const hits = await this.store.search(vector!, {
      embeddingModel: this.embedder.model,
      limit: opts.limit ?? this.policy.memory.recallLimit,
      ...(opts.kinds ? { kinds: opts.kinds } : {}),
      ...(opts.productId ? { productId: opts.productId } : {}),
    });
    return hits.filter((h) => h.score >= this.policy.memory.minScore).map((h) => ({ ...h, score: Math.round(h.score * 10_000) / 10_000 }));
  }
}

const pct = (x: number) => `${Math.round(x * 1000) / 10} %`;

/**
 * Evolvix risk criteria derived from the versioned policies (seeded into memory so Jarvis can
 * cite them; the source of truth stays the policy objects).
 */
export function policyMemories(gk: GatekeeperPolicy, at: Date): NewMemory[] {
  const key = (k: string) => `policy:${gk.version}:${k}`;
  const meta = { policyVersion: gk.version };
  const m = (k: string, content: string): NewMemory => ({ kind: "RISK_CRITERIA", content, sourceKey: key(k), metadata: meta, createdAt: at });
  return [
    m("unit-economics", `Margen neto objetivo de Evolvix: mínimo ${pct(gk.unitEconomics.minNetMargin)} sobre ingreso neto sin IVA, y ROI mínimo ${pct(gk.unitEconomics.minRoi)} sobre landed cost. Por debajo, el producto se rechaza (knockout M03).`),
    m("verdict", `Veredicto del Gatekeeper: PASS con ${gk.verdict.passMinScore} puntos o más sin knockouts ni alertas WARN; REVIEW entre ${gk.verdict.reviewMinScore} y ${gk.verdict.passMinScore}; REJECT por debajo de ${gk.verdict.reviewMinScore} o con cualquier knockout.`),
    m("lead-time", `Lead time de reposición ideal por debajo de ${gk.leadTime.idealMaxDays} días (fabricación + tránsito + recepción); más de ${gk.leadTime.knockoutDays} días es knockout.`),
    m("cross-market", `Escalabilidad cross-market: un marketplace cuenta como viable con margen neto ≥ ${pct(gk.crossMarket.minNetMargin)} y ROI ≥ ${pct(gk.crossMarket.minRoi)}.`),
    m("oversize", gk.logistics.allowOversize ? "La política admite productos oversize." : "La política no admite productos oversize (Large Bulky / Extra Large): knockout logístico."),
    m("legal", "Riesgo de patente HIGH o certificación inviable es knockout legal. Las certificaciones pendientes dejan el producto en revisión hasta tener evidencia."),
    m("seasonality", `Estacionalidad: se marca alerta cuando un solo mes concentra más del ${pct(gk.seasonality.spikePeakShare)} de las ventas anuales.`),
  ];
}

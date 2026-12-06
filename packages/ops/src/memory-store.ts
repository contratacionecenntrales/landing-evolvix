import type { CandidateInput, GatekeeperResult } from "@evolvix/gatekeeper";
import type { FeeQuote, ListingRef, MarketObservation } from "@evolvix/marketplaces";
import type { DetectedAlert } from "./alerts.js";
import type { LatestEvaluation, OpsJobKind, OpsRunStatus, OpsStore, StoredAlert, StudyTarget } from "./store.js";
import type { MarketStudyResult } from "./study.js";

interface MemAlert extends StoredAlert { status: "OPEN" | "RESOLVED"; lastSeenAt: string; body: string; occurrences: number; resolvedReason?: string }

/** In-memory OpsStore (tests, CLI demo). Same semantics as the Postgres repository. */
export class MemoryOpsStore implements OpsStore {
  readonly runs: Array<{ id: string; kind: OpsJobKind; trigger: string; status: OpsRunStatus; stats: Record<string, unknown>; error?: string }> = [];
  readonly observations: Array<{ listingId: string; obs: MarketObservation }> = [];
  readonly quotes: Array<{ listingId: string; quote: FeeQuote }> = [];
  readonly evaluations: Array<LatestEvaluation & { triggeredBy: string }> = [];
  readonly alerts: MemAlert[] = [];
  readonly studies: Array<{ id: string; runId: string; study: MarketStudyResult }> = [];
  readonly briefings: Array<Parameters<OpsStore["saveBriefing"]>[0] & { id: string }> = [];
  private seq = 0;

  constructor(private readonly listings: ListingRef[]) {}

  private id(p: string) { return `${p}_${String(++this.seq).padStart(4, "0")}`; }

  addEvaluation(productId: string, productName: string, input: CandidateInput, result: GatekeeperResult, triggeredBy = "seed") {
    const e = { evaluationId: this.id("eval"), productId, productName, input, result, triggeredBy };
    this.evaluations.push(e);
    return e;
  }

  async startRun(kind: OpsJobKind, trigger: string) {
    const r = { id: this.id("run"), kind, trigger, status: "RUNNING" as OpsRunStatus, stats: {} };
    this.runs.push(r);
    return { id: r.id };
  }
  async finishRun(id: string, status: OpsRunStatus, _at: Date, stats: Record<string, unknown>, error?: string) {
    const r = this.runs.find((x) => x.id === id)!;
    Object.assign(r, { status, stats, ...(error ? { error } : {}) });
  }
  async listingsToSync(productIds?: string[]) {
    return this.listings.filter((l) => !productIds || productIds.includes(l.productId));
  }
  async studyTargets(productIds?: string[]): Promise<StudyTarget[]> {
    const out: StudyTarget[] = [];
    const amazon = this.listings.filter((l) => l.marketplace.startsWith("AMAZON_") && (!productIds || productIds.includes(l.productId)));
    for (const l of [...amazon].sort((a, b) => Number(b.marketplace === "AMAZON_US") - Number(a.marketplace === "AMAZON_US"))) {
      if (!out.some((t) => t.productId === l.productId)) out.push({ productId: l.productId, productName: l.productName, asin: l.externalId });
    }
    return out;
  }
  async saveMarketStudy(runId: string, study: MarketStudyResult) {
    const id = this.id("study");
    this.studies.push({ id, runId, study });
    return { id };
  }
  async lastObservation(listingId: string) {
    return [...this.observations].reverse().find((o) => o.listingId === listingId)?.obs ?? null;
  }
  async saveObservation(listingId: string, obs: MarketObservation) { this.observations.push({ listingId, obs }); }
  async lastFeeQuote(listingId: string) {
    return [...this.quotes].reverse().find((o) => o.listingId === listingId)?.quote ?? null;
  }
  async saveFeeQuote(listingId: string, quote: FeeQuote) { this.quotes.push({ listingId, quote }); }
  async latestEvaluation(productId: string) {
    return [...this.evaluations].reverse().find((e) => e.productId === productId) ?? null;
  }
  async saveEvaluation(productId: string, input: CandidateInput, result: GatekeeperResult, triggeredBy: string) {
    const prev = await this.latestEvaluation(productId);
    return { id: this.addEvaluation(productId, prev?.productName ?? productId, input, result, triggeredBy).evaluationId };
  }
  async openAlerts() { return this.alerts.filter((a) => a.status === "OPEN"); }
  async upsertAlert(a: DetectedAlert, at: Date) {
    const open = this.alerts.find((x) => x.status === "OPEN" && x.key === a.key);
    if (open) {
      Object.assign(open, { severity: a.severity, title: a.title, body: a.body, lastSeenAt: at.toISOString(), occurrences: open.occurrences + 1 });
      return { id: open.id, created: false };
    }
    const id = this.id("alert");
    this.alerts.push({
      id, key: a.key, kind: a.kind, stateful: a.stateful, productId: a.productId, listingId: a.listingId, severity: a.severity,
      title: a.title, body: a.body, firstSeenAt: at.toISOString(), lastSeenAt: at.toISOString(), status: "OPEN", occurrences: 1,
    });
    return { id, created: true };
  }
  async resolveAlerts(ids: string[], _at: Date, reason: string) {
    let n = 0;
    for (const a of this.alerts) if (ids.includes(a.id) && a.status === "OPEN") { a.status = "RESOLVED"; a.resolvedReason = reason; n++; }
    return n;
  }
  async saveBriefing(record: Parameters<OpsStore["saveBriefing"]>[0]) {
    const id = this.id("brief");
    this.briefings.push({ ...record, id });
    return { id };
  }
}

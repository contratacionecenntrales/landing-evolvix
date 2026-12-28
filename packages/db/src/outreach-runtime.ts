import type { Prisma, PrismaClient } from "@prisma/client";
import { convert, deriveComplianceRequirements, type CandidateInput } from "@evolvix/gatekeeper";
import { factoryLeads, type FactoryOffer, type PresenceListing } from "@evolvix/intelligence";
import {
  OPS_POLICY, OUTREACH_POLICY, STUDIO_POLICY, parseSupplierReply, planOutreach,
  type OutreachAction, type OutreachFacts, type OutreachListing, type OutreachPlan, type OutreachProduct, type ThreadStatus,
} from "@evolvix/ops";
import { getPrisma } from "./client.js";
import { createDirectorRuntime } from "./director-runtime.js";
import { DatasetsRepo } from "./datasets.js";
import { startOfLocalDay } from "./spend-runtime.js";

type Env = Record<string, string | undefined>;
type Fetch = (url: string, init: { method: string; headers: Record<string, string>; body: string }) => Promise<{ ok: boolean; status: number }>;

export interface ThreadMessage {
  at: string;
  direction: "OUT" | "IN";
  kind: "RFQ" | "FOLLOW_UP" | "REPLY" | "CLOSE";
  subject?: string;
  body: string;
  delivery?: string;
}

export interface OutreachRunResult {
  plan: OutreachPlan;
  sent: number;
  ready: number;
  followUps: number;
  closed: number;
  delivery: { configured: boolean; detail: string };
}

/** How far back the radar's factories and AliExpress listings count. */
const RADAR_DAYS = 30;

/**
 * Agente de Contacto con Proveedores sobre la BD: the Director's product and today's Top 5 → factories of the radar →
 * `planOutreach` → one `SupplierThread` per product × factory. A message leaves only through the channel the CEO connects
 * (`EVOLVIX_OUTREACH_WEBHOOK_URL`, LIVE): Alibaba and AliExpress have no messaging API for buyers. Replies come back by
 * the inbound webhook or are pasted in the room; a reply with a price, MOQ and lead time becomes a supplier quote of the product.
 */
export function createOutreachRuntime(opts: { db?: PrismaClient; env?: Env; clock?: () => Date; fetch?: Fetch } = {}) {
  const db = opts.db ?? getPrisma();
  const env = opts.env ?? process.env;
  const clock = opts.clock ?? (() => new Date());
  const doFetch: Fetch = opts.fetch ?? ((url, init) => fetch(url, init));
  const mode: "LIVE" | "SANDBOX" = env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const director = createDirectorRuntime({ db, env, clock });

  function delivery(): { configured: boolean; detail: string } {
    if (mode !== "LIVE") return { configured: false, detail: "SANDBOX: no se envía nada; cada mensaje queda preparado en la bandeja de salida." };
    if (!env.EVOLVIX_OUTREACH_WEBHOOK_URL) return { configured: false, detail: "Falta el canal de envío (EVOLVIX_OUTREACH_WEBHOOK_URL): los mensajes esperan preparados." };
    return { configured: true, detail: "Canal de envío conectado (webhook)." };
  }

  async function products(): Promise<OutreachProduct[]> {
    const last = await director.latest().catch(() => null);
    const chosen = last?.plan.chosen ?? null;
    const today = await db.winnersReport.findFirst({ orderBy: { reportDate: "desc" }, select: { picks: true } });
    const picks = ((today?.picks as { picks?: Array<{ productId: string }> } | null)?.picks ?? []).map((p) => p.productId);
    const ids = [...new Set([...(chosen ? [chosen.productId] : []), ...picks])].slice(0, 3);
    const out: OutreachProduct[] = [];
    for (const id of ids) {
      const [ev, product] = await Promise.all([
        db.gatekeeperEvaluation.findFirst({ where: { productId: id }, orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], select: { input: true } }),
        db.product.findUnique({ where: { id }, select: { name: true } }),
      ]);
      const c = ev?.input as unknown as CandidateInput | undefined;
      if (!c || !product) continue;
      const fixes = (c.reviews?.defectClusters ?? []).filter((d) => d.solvable)
        .map((d) => (STUDIO_POLICY.defectGlossary as Record<string, { promise: string; proof: string }>)[d.theme.toLowerCase()])
        .filter((g): g is { promise: string; proof: string } => !!g).map((g) => `${g.promise} (${g.proof})`);
      const certificates = deriveComplianceRequirements(c.product.attributes, ["US"], c.legal).filter((r) => r.status !== "NOT_FEASIBLE").map((r) => r.title);
      const d = c.product.dimensions as unknown as { lengthCm: number; widthCm: number; heightCm: number; weightKg: number };
      out.push({
        productId: id, name: c.product.name,
        aliases: [...(c.signals.keywords ?? [])].sort((a, b) => b.searchVolume - a.searchVolume).slice(0, 3).map((k) => k.keyword), displayName: product.name, source: chosen?.productId === id ? "Director de Proyecto" : "Top 5 de hoy",
        lotUnits: chosen?.productId === id ? chosen.lot.units : c.sourcing.unitsPerShipment,
        targetUnitCostUsd: c.sourcing.currency === "USD" ? c.sourcing.unitCost : convert(c.sourcing.unitCost, c.sourcing.currency, "USD", c.fx),
        dimensionsCm: { length: d.lengthCm, width: d.widthCm, height: d.heightCm }, weightKg: d.weightKg, fixes, certificates,
      });
    }
    return out;
  }

  async function facts(now: Date): Promise<OutreachFacts> {
    const since = new Date(now.getTime() - RADAR_DAYS * 86_400_000);
    const [prods, reports, threads, sentToday] = await Promise.all([
      products(),
      db.intelligenceReport.findMany({ where: { kind: { in: ["FACTORY", "ARBITRAGE"] }, createdAt: { gte: since } }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], select: { kind: true, report: true } }),
      db.supplierThread.findMany({ select: { productId: true, factoryId: true, status: true, lastSentAt: true, followUps: true } }),
      db.supplierThread.count({ where: { lastSentAt: { gte: startOfLocalDay(now, OPS_POLICY.schedule.timezone) } } }),
    ]);
    const offers = new Map<string, FactoryOffer>();
    const listings = new Map<string, OutreachListing>();
    for (const r of reports) {
      const items = ((r.report as { items?: unknown[] }).items ?? []) as unknown[];
      if (r.kind === "FACTORY") for (const o of items as FactoryOffer[]) { if (!offers.has(o.id)) offers.set(o.id, o); }
      else for (const l of items as PresenceListing[]) {
        if (l.marketplace !== "ALIEXPRESS_US" || l.price === undefined || listings.has(l.id)) continue;
        listings.set(l.id, { id: l.id, title: l.title, url: l.url ?? null, imageUrl: l.imageUrl ?? null, priceUsd: l.price, rating: l.rating ?? null, reviews: l.reviews ?? null });
      }
    }
    return {
      now, products: prods, factories: factoryLeads([...offers.values()]), aliexpress: [...listings.values()], sentToday,
      threads: threads.map((t) => ({ productId: t.productId, factoryId: t.factoryId, status: t.status as ThreadStatus, lastSentAt: t.lastSentAt?.toISOString() ?? null, followUps: t.followUps })),
    };
  }

  async function deliver(thread: { id: string; platform: string; supplier: string; url: string | null; channel: string }, subject: string, body: string, kind: ThreadMessage["kind"]): Promise<{ sent: boolean; detail: string }> {
    const d = delivery();
    if (!d.configured) return { sent: false, detail: d.detail };
    const publicUrl = (env.EVOLVIX_PUBLIC_URL || env.RENDER_EXTERNAL_URL)?.replace(/\/$/, "");
    const res = await doFetch(env.EVOLVIX_OUTREACH_WEBHOOK_URL!, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({
        type: kind === "RFQ" ? "supplier.rfq" : "supplier.follow_up", threadId: thread.id, platform: thread.platform, channel: thread.channel,
        supplier: thread.supplier, listingUrl: thread.url, subject, body,
        replyTo: publicUrl ? `${publicUrl}/api/proveedores/respuesta` : null,
      }),
    }).catch((e: unknown) => ({ ok: false, status: 0, error: e }));
    return res.ok ? { sent: true, detail: "Enviado por el canal conectado." } : { sent: false, detail: `El canal de envío respondió ${res.status || "sin conexión"}: queda preparado.` };
  }

  /** One pass of the agent (the autopilot runs it every cycle). */
  async function run(trigger: string): Promise<OutreachRunResult> {
    const now = clock();
    const plan = planOutreach(await facts(now));
    const at = now.toISOString();
    // the shortlist is the outbox: every target has its thread (new ones wait READY until they leave)
    for (const p of plan.products) for (const t of p.shortlist) {
      await db.supplierThread.upsert({
        where: { productId_factoryId: { productId: p.productId, factoryId: t.factoryId } },
        create: {
          productId: p.productId, factoryId: t.factoryId, platform: t.platform, supplier: t.supplier, title: t.title, url: t.url, imageUrl: t.imageUrl,
          channel: t.channel, status: "READY", subject: t.message.subject, body: t.message.body, unitCostUsd: t.unitCostUsd, moq: t.moq,
          lotUnits: p.lotUnits, rank: t.rank, policyVersion: plan.version,
        },
        // a READY thread follows the plan (lot or specs may change); a sent one keeps what was sent
        update: { rank: t.rank, unitCostUsd: t.unitCostUsd, moq: t.moq },
      });
      await db.supplierThread.updateMany({ where: { productId: p.productId, factoryId: t.factoryId, status: "READY" }, data: { subject: t.message.subject, body: t.message.body, lotUnits: p.lotUnits } });
    }
    let sent = 0, followUps = 0, closed = 0;
    for (const a of plan.actions) {
      const th = await db.supplierThread.findUnique({ where: { productId_factoryId: { productId: a.productId, factoryId: a.factoryId } } });
      if (!th) continue;
      const log = (th.messages ?? []) as unknown as ThreadMessage[];
      if (a.kind === "CLOSE") {
        await db.supplierThread.update({ where: { id: th.id }, data: { status: "CLOSED", messages: [...log, { at, direction: "OUT", kind: "CLOSE", body: a.reason }] as unknown as Prisma.InputJsonValue } });
        closed += 1;
        continue;
      }
      const kind: ThreadMessage["kind"] = a.kind === "SEND" ? "RFQ" : "FOLLOW_UP";
      const r = await deliver(th, a.message.subject, a.message.body, kind);
      if (!r.sent) continue;
      const entry: ThreadMessage = { at, direction: "OUT", kind, subject: a.message.subject, body: a.message.body, delivery: `${r.detail} (${trigger})` };
      await db.supplierThread.update({
        where: { id: th.id },
        data: {
          status: a.kind === "SEND" ? "SENT" : "FOLLOWED_UP", lastSentAt: now, messages: [...log, entry] as unknown as Prisma.InputJsonValue,
          ...(a.kind === "FOLLOW_UP" ? { followUps: (a as Extract<OutreachAction, { kind: "FOLLOW_UP" }>).followUp } : {}),
        },
      });
      if (a.kind === "SEND") sent += 1; else followUps += 1;
    }
    const ready = await db.supplierThread.count({ where: { status: "READY" } });
    return { plan, sent, ready, followUps, closed, delivery: delivery() };
  }

  /** A supplier answered (inbound webhook or pasted in the room). Figures with their unit become a quote of the product. */
  async function recordReply(threadId: string, text: string, by: string) {
    const th = await db.supplierThread.findUnique({ where: { id: threadId } });
    if (!th) throw new Error("Conversación no encontrada.");
    const clean = text.trim().slice(0, 8000);
    if (!clean) throw new Error("La respuesta está vacía.");
    const now = clock();
    const quote = parseSupplierReply(clean);
    const quoted = quote.unitPriceUsd !== null && (quote.moq !== null || th.moq > 0);
    const log = (th.messages ?? []) as unknown as ThreadMessage[];
    await db.supplierThread.update({
      where: { id: th.id },
      data: {
        status: quoted ? "QUOTED" : "REPLIED", repliedAt: now, quote: quote as unknown as Prisma.InputJsonValue,
        messages: [...log, { at: now.toISOString(), direction: "IN", kind: "REPLY", body: clean, delivery: by }] as unknown as Prisma.InputJsonValue,
      },
    });
    if (quoted) {
      // the quote joins the product's supplier quotes (Sourcing, the agents and the Director's risk control read them)
      const repo = new DatasetsRepo(db);
      const active = (await repo.active(th.productId)).quotes.filter((q) => q.supplier !== th.supplier);
      const evaluation = await db.gatekeeperEvaluation.findFirst({ where: { productId: th.productId }, orderBy: [{ evaluatedAt: "desc" }, { id: "desc" }], select: { input: true } });
      const days = quote.leadDays ?? (evaluation?.input as unknown as CandidateInput | undefined)?.sourcing.manufacturingDays ?? 30;
      await repo.save(th.productId, "SUPPLIER_QUOTES", [...active, {
        supplier: th.supplier, unitCost: quote.unitPriceUsd!, incoterm: "FOB", moq: quote.moq ?? th.moq, manufacturingDays: days,
        notes: `${th.platform} · respuesta del proveedor leída por el Agente de Contacto${quote.leadDays === null ? " · plazo de la evaluación (no lo indicó)" : ""}${quote.moq === null ? " · MOQ del anuncio (no lo indicó)" : ""}`,
      }]);
    }
    return { status: quoted ? "QUOTED" : "REPLIED", quote };
  }

  async function overview() {
    const now = clock();
    const f = await facts(now);
    const plan = planOutreach(f);
    const threads = await db.supplierThread.findMany({ orderBy: [{ updatedAt: "desc" }, { id: "desc" }], take: 100 });
    const names = new Map((await db.product.findMany({ where: { id: { in: [...new Set(threads.map((t) => t.productId))] } }, select: { id: true, name: true } })).map((p) => [p.id, p.name]));
    const counts = Object.fromEntries((["READY", "SENT", "FOLLOWED_UP", "REPLIED", "QUOTED", "CLOSED"] as const).map((s) => [s, threads.filter((t) => t.status === s).length])) as Record<ThreadStatus, number>;
    return {
      mode, policy: OUTREACH_POLICY, delivery: delivery(), plan, counts, sentToday: f.sentToday,
      radar: { factories: f.factories.length, aliexpress: f.aliexpress.length },
      threads: threads.map((t) => ({
        id: t.id, productId: t.productId, productName: names.get(t.productId) ?? t.productId, factoryId: t.factoryId, platform: t.platform, supplier: t.supplier,
        title: t.title, url: t.url, imageUrl: t.imageUrl, channel: t.channel, status: t.status as ThreadStatus, subject: t.subject, body: t.body,
        unitCostUsd: t.unitCostUsd, moq: t.moq, lotUnits: t.lotUnits, rank: t.rank, followUps: t.followUps,
        lastSentAt: t.lastSentAt?.toISOString() ?? null, repliedAt: t.repliedAt?.toISOString() ?? null,
        messages: (t.messages ?? []) as unknown as ThreadMessage[], quote: t.quote as ReturnType<typeof parseSupplierReply> | null,
        updatedAt: t.updatedAt.toISOString(),
      })),
    };
  }

  return { run, recordReply, overview, facts, delivery };
}
export type OutreachRuntime = ReturnType<typeof createOutreachRuntime>;

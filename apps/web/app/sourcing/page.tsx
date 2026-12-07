import Link from "next/link";
import { ImageOff, ShieldAlert, ShieldCheck, ShieldX } from "lucide-react";
import type { QuoteRow, SourcingBoard } from "@evolvix/intelligence";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import { dateTime, MARKETPLACE_LABEL, money, pct } from "@/lib/format";
import { sourcingView } from "@/lib/sourcing";

export const dynamic = "force-dynamic";

const REGION: Record<string, string> = { US: "Estados Unidos", EU: "Unión Europea", UK: "Reino Unido" };
const LEVEL = {
  CRITICAL: { Icon: ShieldX, tone: "border-critical text-critical", text: "inviable" },
  WARN: { Icon: ShieldAlert, tone: "border-warning", text: "pendiente" },
  OK: { Icon: ShieldCheck, tone: "border-good text-good-text", text: "cubierto" },
} as const;

export default async function SourcingPage({ searchParams }: { searchParams: Promise<{ p?: string; mission?: string }> }) {
  const sp = await searchParams;
  const { products, selected, board, factories } = await sourcingView(sp.p, sp.mission);
  return (
    <div className="mx-auto flex max-w-7xl flex-col gap-6">
      <header className="flex flex-col gap-1">
        <span className="text-xs uppercase tracking-wide text-ink-2">War Room · Pantalla 3</span>
        <h1 className="text-xl font-semibold">Sourcing &amp; Factory Intelligence</h1>
        <p className="max-w-3xl text-sm text-ink-2">
          Proveedores lado a lado con el landed cost, el margen y el ROI que calcula el Gatekeeper en cada marketplace (US sobre FOB con
          aranceles adicionales, MPF y HMF; UE y Reino Unido sobre CIF), los requisitos FDA y CE del producto con la evidencia que aporta
          cada proveedor y las fábricas que ha encontrado el radar de Alibaba/1688.
        </p>
      </header>

      <nav className="flex flex-wrap gap-2" aria-label="Producto">
        {products.map((p) => (
          <Link key={p.productId} href={`/sourcing?p=${p.productId}`} data-testid="sourcing-product"
            className={cn("rounded-full border border-line px-3 py-1 text-xs hover:bg-surface-2", selected?.productId === p.productId && "border-ink bg-surface-2 font-medium")}>
            {p.name} <span className="text-ink-2">· {p.quotes} cotización(es)</span>
          </Link>
        ))}
      </nav>

      {selected && board ? (
        <>
          <Compliance board={board} />
          <Quotes board={board} evaluationId={selected.evaluationId} />
          <UsVsEu board={board} />
        </>
      ) : <Card><CardContent className="p-6 text-sm text-ink-2">No hay productos evaluados todavía: evalúa uno en un nicho para comparar cotizaciones.</CardContent></Card>}

      <Factories factories={factories} />
    </div>
  );
}

function Compliance({ board }: { board: SourcingBoard }) {
  return (
    <Card data-testid="compliance-alerts">
      <CardHeader>
        <CardTitle>Alertas regulatorias · {board.productName}</CardTitle>
        <CardDescription>Requisitos que el Gatekeeper deriva de los atributos del producto para {board.regions.map((r) => REGION[r]).join(", ")}. Un requisito queda cubierto si está obtenido o si un proveedor aporta el certificado en su cotización.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-xs">
        <div className="flex flex-wrap gap-2">
          {board.families.map((f) => (
            <Badge key={f.key} data-testid="compliance-family" data-family={f.key} className={f.critical ? LEVEL.CRITICAL.tone : f.warn ? LEVEL.WARN.tone : LEVEL.OK.tone}>
              {f.label}: {f.critical ? `${f.critical} inviable(s)` : f.warn ? `${f.warn} pendiente(s)` : `${f.ok} cubierto(s)`}
            </Badge>
          ))}
        </div>
        <ul className="grid grid-cols-1 gap-2 md:grid-cols-2">
          {board.requirements.map((r) => {
            const l = LEVEL[r.level];
            return (
              <li key={`${r.region}-${r.code}`} className="flex gap-2 rounded-md border border-line p-2" data-testid="requirement" data-level={r.level}>
                <l.Icon className={cn("mt-0.5 size-4 shrink-0", r.level === "CRITICAL" ? "text-critical" : r.level === "WARN" ? "text-warning" : "text-good-text")} aria-hidden />
                <div className="flex flex-col gap-0.5">
                  <span className="font-medium">{r.title} <span className="text-ink-2">· {r.authority} · {r.region}</span></span>
                  <span className="text-ink-2">{r.note}</span>
                  <span>{r.coveredBy.length ? `Evidencia: ${r.coveredBy.join(", ")}` : r.status === "OBTAINED" ? "Obtenido" : `Estado: ${l.text} — pide el certificado o el informe de ensayo al proveedor.`}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </CardContent>
    </Card>
  );
}

function Quotes({ board, evaluationId }: { board: SourcingBoard; evaluationId: string }) {
  const best = new Map(board.bestByRegion.map((b) => [b.region, b.supplier]));
  const t = board.thresholds;
  const ok = (r: QuoteRow["regions"][number]) => r.landedCostUsd !== null;
  return (
    <Card data-testid="quotes-board">
      <CardHeader>
        <CardTitle>Proveedores lado a lado</CardTitle>
        <CardDescription>
          Cifras por región con el marketplace más exigente (margen y ROI mínimos, landed y plazo máximos). Mínimos de la política: margen {pct(t.minNetMargin, 0)},
          ROI {pct(t.minRoi, 0)}, plazo ≤ {t.knockoutDays} días. Añade cotizaciones en el <Link className="underline" href={`/evaluaciones/${evaluationId}#agentes`}>lanzador de agentes</Link> de la evaluación.
        </CardDescription>
      </CardHeader>
      <CardContent className="overflow-x-auto">
        <Table className="text-xs">
          <thead>
            <tr><Th className="w-44" />{board.rows.map((r) => (
              <Th key={r.id} data-testid="quote-column">
                <div className="font-medium text-ink">{r.supplier}</div>
                <div className="font-normal text-ink-2">{r.source === "CANDIDATE" ? "evaluada en el Gatekeeper" : "cotización pegada"}</div>
              </Th>
            ))}</tr>
          </thead>
          <tbody>
            <tr><Td className="text-ink-2">Precio</Td>{board.rows.map((r) => <Td key={r.id}>{money(r.unitCost)} {r.incoterm}</Td>)}</tr>
            <tr><Td className="text-ink-2">MOQ · caja del MOQ</Td>{board.rows.map((r) => <Td key={r.id}>{r.moq.toLocaleString("es-ES")} · {money(r.moqCashUsd)}</Td>)}</tr>
            <tr><Td className="text-ink-2">Fabricación</Td>{board.rows.map((r) => <Td key={r.id}>{r.manufacturingDays} días</Td>)}</tr>
            {board.regions.map((region) => (
              <tr key={region} data-testid="quote-region" data-region={region}>
                <Td className="align-top text-ink-2">{REGION[region]}</Td>
                {board.rows.map((r) => {
                  const g = r.regions.find((x) => x.region === region)!;
                  const err = r.cells.find((c) => c.region === region && c.error)?.error;
                  return (
                    <Td key={r.id} className={cn("align-top", best.get(region) === r.supplier && "bg-surface-2")} data-passes={g.passes ? "1" : "0"}>
                      {ok(g) ? (
                        <div className="flex flex-col gap-0.5">
                          <span>landed {money(g.landedCostUsd!)} · plazo {g.leadTimeDays} d</span>
                          <span className={g.netMargin! < t.minNetMargin || g.roi! < t.minRoi ? "text-critical" : ""}>margen {pct(g.netMargin!)} · ROI {pct(g.roi!, 0)}</span>
                          <span>{g.passes ? <Badge className="border-good text-good-text">cumple</Badge> : <Badge className="border-critical text-critical">no cumple</Badge>}
                            {best.get(region) === r.supplier ? <Badge className="ml-1">mejor ROI</Badge> : null}</span>
                        </div>
                      ) : <span className="text-ink-2">{err ?? "—"}</span>}
                    </Td>
                  );
                })}
              </tr>
            ))}
            <tr><Td className="align-top text-ink-2">Certificados citados</Td>{board.rows.map((r) => <Td key={r.id} className="align-top">{r.evidence.length ? r.evidence.join(", ") : "—"}</Td>)}</tr>
            <tr><Td className="align-top text-ink-2">Avisos</Td>{board.rows.map((r) => <Td key={r.id} className="align-top text-ink-2">{[...r.warnings, ...(r.notes ? [r.notes] : [])].join(" ") || "—"}</Td>)}</tr>
          </tbody>
        </Table>
        <details className="mt-3 text-xs">
          <summary className="cursor-pointer text-ink-2">Detalle por marketplace</summary>
          <Table className="mt-2 text-xs">
            <thead><tr><Th>Proveedor</Th>{board.marketplaces.map((m) => <Th key={m.marketplace}>{MARKETPLACE_LABEL[m.marketplace] ?? m.marketplace}</Th>)}</tr></thead>
            <tbody>
              {board.rows.map((r) => (
                <tr key={r.id}><Td>{r.supplier}</Td>{r.cells.map((c) => (
                  <Td key={c.marketplace}>{c.error ? <span className="text-ink-2">n/a</span> : `${money(c.landedCost!, c.currency)} · ${pct(c.netMargin!)}`}</Td>
                ))}</tr>
              ))}
            </tbody>
          </Table>
        </details>
      </CardContent>
    </Card>
  );
}

function UsVsEu({ board }: { board: SourcingBoard }) {
  if (!board.usVsEu.length) return null;
  const max = Math.max(...board.usVsEu.flatMap((x) => [x.us ?? 0, x.eu ?? 0]), 1);
  return (
    <Card data-testid="landed-us-eu">
      <CardHeader>
        <CardTitle>Landed cost Estados Unidos frente a Unión Europea</CardTitle>
        <CardDescription>Mismo proveedor, dos destinos (USD por unidad). En US pesan los aranceles adicionales sobre FOB; en la UE el arancel va sobre CIF y el IVA de importación se recupera.</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-3 text-xs">
        {board.usVsEu.map((x) => (
          <div key={x.supplier} className="grid grid-cols-[11rem_1fr_6rem] items-center gap-2">
            <span className="truncate">{x.supplier}</span>
            <div className="flex flex-col gap-1">
              {(["us", "eu"] as const).map((k) => (
                <div key={k} className="flex items-center gap-2">
                  <span className="w-6 text-ink-2">{k.toUpperCase()}</span>
                  {x[k] !== null ? <div className={cn("h-2.5 rounded-sm", k === "us" ? "bg-ink" : "bg-ink-2")} style={{ width: `${(x[k]! / max) * 100}%` }} /> : <span className="text-ink-2">no aplica</span>}
                  {x[k] !== null ? <span>{money(x[k]!)}</span> : null}
                </div>
              ))}
            </div>
            <span className="text-right">{x.gapPct !== null ? `UE ${x.gapPct < 0 ? "" : "+"}${pct(x.gapPct)}` : "—"}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  );
}

function Factories({ factories }: { factories: Awaited<ReturnType<typeof sourcingView>>["factories"] }) {
  return (
    <Card data-testid="factory-radar">
      <CardHeader>
        <CardTitle>Fábricas del radar Alibaba / 1688</CardTitle>
        <CardDescription>
          {factories ? <>Misión «{factories.mission.query}» · {dateTime(factories.mission.createdAt)} · {factories.mission.mode}. </> : null}
          Ordenadas por la puntuación de fábrica (MOQ, plazo, trayectoria, valoración, personalización y confianza). El landed por región es una
          <strong> estimación</strong> (FOB × factor de la política) para cribar: la cifra de decisión sale al pegar la cotización arriba.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {factories?.leads.length ? (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {factories.leads.map((f) => (
              <article key={f.id} className="flex flex-col gap-2 rounded-md border border-line p-3 text-xs" data-testid="factory-card">
                <div className="flex gap-3">
                  <div className="size-16 shrink-0 overflow-hidden rounded border border-line bg-white">
                    {f.imageUrl ? <img src={f.imageUrl} alt="" className="size-full object-contain" /> : <ImageOff className="m-auto mt-5 size-5 text-ink-2" aria-hidden />}
                  </div>
                  <div className="flex min-w-0 flex-col gap-0.5">
                    <span className="line-clamp-2 font-medium">{f.title}</span>
                    <span className="text-ink-2">{f.platform === "1688" ? "1688" : "Alibaba"} · {f.supplier} · {f.supplierYears} años</span>
                    <span className="flex flex-wrap gap-1">
                      {f.verified ? <Badge className="border-good text-good-text">verificado</Badge> : null}
                      {f.tradeAssurance ? <Badge className="border-good text-good-text">Trade Assurance</Badge> : null}
                      {f.customisation.map((c) => <Badge key={c}>{c}</Badge>)}
                    </span>
                  </div>
                </div>
                <span>MOQ {f.moq.toLocaleString("es-ES")} · {f.productionDays !== null ? `${f.productionDays} días de fabricación` : "plazo sin indicar"}{f.orders30d !== null ? ` · ${f.orders30d} pedidos/30 d` : ""}{f.rating !== null ? ` · ★ ${f.rating}` : ""}</span>
                <span className="text-ink-2">Tramos {f.incoterm}: {f.tiers.map((t) => `${t.minQty.toLocaleString("es-ES")}+ → ${money(t.priceUsd)}`).join(" · ")}</span>
                <div className="grid grid-cols-3 gap-1 rounded bg-surface-2 p-2 text-center" data-testid="factory-landed">
                  {(["US", "EU", "UK"] as const).map((r) => <div key={r}><div className="text-ink-2">{r} est.</div><div className="font-medium">{money(f.estimatedLandedUsd[r])}</div></div>)}
                </div>
                <span className="text-ink-2">Puntuación {Math.round(f.score * 100)}/100{f.notes.length ? ` · ${f.notes.join(" · ")}` : ""}</span>
              </article>
            ))}
          </div>
        ) : <p className="text-sm text-ink-2">Sin fábricas todavía: despliega una misión del enjambre en la Sala de Juntas o pídesela a Jarvis.</p>}
      </CardContent>
    </Card>
  );
}

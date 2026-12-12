import Link from "next/link";
import type { GrowthBrief, ManagerBrief, SupplyBrief } from "@evolvix/intelligence";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { pct } from "@/lib/format";

interface Props {
  managers: {
    market: {
      mission: { id: string; query: string; status: string; createdAt: string };
      headline: string; opportunities: number; conflicts: number; noise: number; sources: ManagerBrief["sources"];
    } | null;
    supply: Array<SupplyBrief & { runId: string }>;
    growth: Array<GrowthBrief & { runId: string }>;
  };
}

const SOURCE_SHORT: Record<string, string> = { SCOUT_TIKTOK: "TikTok", SCOUT_META: "Meta", SCOUT_FACTORY: "Fábrica", SCOUT_ARBITRAGE: "Arbitraje", HUNTER: "Helium 10" };
const SUPPLY_TEXT = { GO: "adelante", NO_GO: "no seguir", REVIEW: "revisar" } as const;
const SUPPLY_TONE = { GO: "border-good text-good-text", NO_GO: "border-critical text-critical", REVIEW: "border-warning" } as const;
const GROWTH_TEXT = { GO: "listo", NO_GO: "no lanzar", REVIEW: "con condiciones" } as const;

/** Level 2 at a glance: what each Manager last handed to Jarvis. */
export function Managers({ managers }: Props) {
  const { market, supply, growth } = managers;
  return (
    <>
      <Card data-testid="manager-market">
        <CardHeader>
          <CardTitle>Head of Market Intelligence</CardTitle>
          <CardDescription>{market ? `Misión «${market.mission.query}»` : "Sin misiones todavía."}</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-xs">
          {market ? (
            <>
              <p>{market.headline}</p>
              <div className="flex flex-wrap gap-1">
                <Badge>{market.opportunities} oportunidades</Badge><Badge>{market.conflicts} conflictos</Badge><Badge>{market.noise} descartes por ruido</Badge>
              </div>
              <div className="flex flex-wrap gap-1">
                {market.sources.map((s) => (
                  <Badge key={s.agentKey} className={s.status === "OK" ? "border-good text-good-text" : s.status === "FAILED" ? "border-critical text-critical" : "text-ink-2"} title={s.detail}>
                    {SOURCE_SHORT[s.agentKey] ?? s.agentKey} {s.status === "OK" ? `· ${s.items}` : s.status === "FAILED" ? "· falló" : "· omitido"}
                  </Badge>
                ))}
              </div>
              <Link className="text-ink-2 hover:underline" href={`/radar?mission=${market.mission.id}`}>Abrir en el Radar →</Link>
            </>
          ) : <p className="text-ink-2">Pídele a Jarvis «Investiga el nicho de…» o lanza una misión en la Sala de Juntas.</p>}
        </CardContent>
      </Card>

      <Card data-testid="manager-supply">
        <CardHeader>
          <CardTitle>Head of Product &amp; Supply Chain</CardTitle>
          <CardDescription>Consolida Sourcing, CFO y Compliance cuando Jarvis les delega un producto.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-xs">
          {supply.length ? supply.slice(0, 3).map((b) => (
            <div key={b.evaluationId} className="flex flex-col gap-0.5 border-b border-line pb-2 last:border-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <Link href={`/evaluaciones/${b.evaluationId}`} className="truncate font-medium hover:underline">{b.productName}</Link>
                <Badge className={SUPPLY_TONE[b.recommendation]}>{SUPPLY_TEXT[b.recommendation]}</Badge>
              </div>
              <span className="text-ink-2">
                {b.sources.length}/3 analistas{b.keyFigures.netMargin !== null ? ` · margen conservador ${pct(b.keyFigures.netMargin)}` : ""}
                {b.conflicts.filter((c) => c.effect !== "NOTED").length ? ` · ${b.conflicts.filter((c) => c.effect !== "NOTED").length} punto(s) de debate` : ""}
              </span>
            </div>
          )) : <p className="text-ink-2">Aún sin briefs: pide a Jarvis el escandallo, el sourcing o el compliance de un producto.</p>}
        </CardContent>
      </Card>

      <Card data-testid="manager-growth">
        <CardHeader>
          <CardTitle>Head of Growth &amp; Launch</CardTitle>
          <CardDescription>Consolida Listing/CRO y Media Buyer cuando Jarvis les delega un lanzamiento.</CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-xs">
          {growth.length ? growth.slice(0, 3).map((b) => (
            <div key={b.evaluationId} className="flex flex-col gap-0.5 border-b border-line pb-2 last:border-0 last:pb-0">
              <div className="flex items-center justify-between gap-2">
                <Link href={`/evaluaciones/${b.evaluationId}`} className="truncate font-medium hover:underline">{b.productName}</Link>
                <Badge className={SUPPLY_TONE[b.recommendation]}>{GROWTH_TEXT[b.recommendation]}</Badge>
              </div>
              <span className="text-ink-2">
                {b.sources.length}/2 analistas
                {b.keyFigures.expectedAcos !== null && b.keyFigures.breakEvenAcos !== null ? ` · ACOS ${pct(b.keyFigures.expectedAcos)} / equilibrio ${pct(b.keyFigures.breakEvenAcos)}` : ""}
                {b.keyFigures.keywordCoverage !== null ? ` · keywords ${pct(b.keyFigures.keywordCoverage)}` : ""}
                {b.conflicts.filter((c) => c.effect !== "NOTED").length ? ` · ${b.conflicts.filter((c) => c.effect !== "NOTED").length} punto(s) de debate` : ""}
              </span>
            </div>
          )) : <p className="text-ink-2">Aún sin briefs: pide a Jarvis «prepara el lanzamiento de…» (listing y PPC).</p>}
        </CardContent>
      </Card>
    </>
  );
}

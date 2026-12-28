import Link from "next/link";
import { MARKETPLACES } from "@evolvix/gatekeeper";
import { AGENTS, REPORT_SPECS } from "@evolvix/connectors";
import { reportOfSource } from "@evolvix/db";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { VerdictBadge } from "@/components/verdict-badge";
import { MARKETPLACE_LABEL } from "@/lib/format";
import { getRepos, SLOTS } from "@/lib/niche";
import { CreateNicheForm } from "./create-form";
import { currentMarket, inMarket } from "@/lib/market";
import { MarketScope } from "@/components/market-scope";

export const dynamic = "force-dynamic";

export default async function NichesPage() {
  const [all, market] = await Promise.all([getRepos().projects.list(), currentMarket()]);
  const niches = all.filter((n) => inMarket(market.space, n.marketplace));
  const offered = market.global ? MARKETPLACES : MARKETPLACES.filter((id) => market.space.marketplaces.includes(id));
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6">
      <header>
        <h1 className="text-xl font-semibold">Nichos e importaciones</h1>
        <p className="text-sm text-ink-2">
          Cada nicho tiene una casilla por informe de Helium 10. Cada archivo va a su agente responsable:{" "}
          {SLOTS.map((r) => `${REPORT_SPECS[r].label} → ${AGENTS[REPORT_SPECS[r].owner].name}`).join(" · ")}.
        </p>
        <div className="mt-2"><MarketScope market={market} hidden={all.length - niches.length} /></div>
      </header>

      <Card>
        <CardHeader><CardTitle>Nuevo nicho</CardTitle></CardHeader>
        <CardContent>
          <CreateNicheForm marketplaces={offered.map((id) => ({ id, label: MARKETPLACE_LABEL[id] ?? id }))} />
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        {niches.map((n) => {
          const loaded = new Set(n.imports.map((i) => reportOfSource(i.source)));
          return (
            <Link key={n.id} href={`/nichos/${n.id}`} className="block">
              <Card className="h-full transition-colors hover:bg-surface-2">
                <CardHeader>
                  <CardTitle>{n.name}</CardTitle>
                  <CardDescription>{MARKETPLACE_LABEL[n.marketplace]} · {n.products.length} producto(s) evaluado(s)</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-3">
                  <div className="flex flex-wrap gap-2">
                    {SLOTS.map((r) => (
                      <Badge key={r} className={loaded.has(r) ? "" : "text-ink-2"}>
                        <span aria-hidden>{loaded.has(r) ? "●" : "○"}</span> {REPORT_SPECS[r].label}
                        <span className="sr-only">{loaded.has(r) ? "cargado" : "pendiente"}</span>
                      </Badge>
                    ))}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {n.products.flatMap((p) => p.evaluations.map((e) => <VerdictBadge key={e.id} verdict={e.verdict} />))}
                  </div>
                </CardContent>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}

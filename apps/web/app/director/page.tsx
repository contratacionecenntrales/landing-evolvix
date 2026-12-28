import Link from "next/link";
import { PageHeader, linkButton } from "@/components/page-header";
import { CalendarDays, FileText, CheckCircle2, CircleAlert, Megaphone, Package, RefreshCw, Target, Users, XCircle , Palette, Store} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, Td, Th } from "@/components/ui/table";
import { StatTile } from "@/components/stat-tile";
import { CashCurve } from "@/components/charts/cash-curve";
import { getDirector } from "@/lib/director";
import { currentMarket } from "@/lib/market";
import { MarketScope } from "@/components/market-scope";
import { replanDirectorAction, teamNowAction } from "./actions";
import { BudgetForm } from "./budget-form";
import { DeskCard } from "./desk-card";
import { RigorCard } from "./rigor-card";
import { PrudenceCard } from "./prudence-card";
import { ExpansionCard } from "./expansion-card";
import { getExpansion } from "@/lib/expansion";

export const dynamic = "force-dynamic";

const eur = (x: number) => x.toLocaleString("es-ES", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });
const money = (x: number, c: string) => x.toLocaleString("es-ES", { style: "currency", currency: c, maximumFractionDigits: 2 });
const pct = (x: number) => `${(x * 100).toFixed(1).replace(".", ",")} %`;
const date = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString("es-ES", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }) : "—");

const TEAM_STATUS = {
  HECHO: { label: "Hecho", cls: "border-l-good" },
  EN_CURSO: { label: "En curso", cls: "border-accent" },
  ENCARGADO: { label: "Encargado", cls: "border-warning" },
  VETA: { label: "Veta", cls: "border-critical text-critical" },
  FALLO: { label: "Falló", cls: "border-critical text-critical" },
  VIGILA: { label: "Vigila 24/7", cls: "" },
  EN_ESPERA: { label: "En espera", cls: "text-ink-2" },
} as const;
const DEPARTMENT: Record<string, string> = { EXECUTIVE: "Dirección", MARKET_INTELLIGENCE: "Inteligencia de mercado", PRODUCT_SUPPLY: "Producto y suministro", GROWTH: "Crecimiento y lanzamiento", PLATFORM: "Plataforma y resultados", IMPORT: "Importación y aduanas", LOGISTICS: "Logística", QUALITY: "Calidad", LEGAL: "Marca y legal", TAX: "Fiscal", SECTORS: "Sectores" };

function agentName(desk: { departments: Array<{ agents: Array<{ key: string; name: string }> }> } | undefined, key: string): string {
  return desk?.departments.flatMap((d) => d.agents).find((a) => a.key === key)?.name ?? key;
}

const STATUS = {
  LISTO: { label: "Listo para invertir", cls: "border-l-good" },
  CONDICIONAL: { label: "Invertir con condiciones", cls: "border-l-warning" },
  ESPERAR: { label: "Esperar", cls: "border-l-warning" },
  SIN_CANDIDATOS: { label: "Sin producto validado", cls: "border-l-line-strong" },
} as const;

export default async function DirectorPage() {
  const d = getDirector();
  const market = await currentMarket();
  const mk = market.space.key;
  let latest = await d.latest(mk);
  // first visit (of this market): plan once with the default budget so the room is never empty
  if (!latest) { await d.run("web:primera-visita", undefined, undefined, mk); latest = await d.latest(mk); }
  const budget = await d.currentBudget(mk);
  const history = await d.history(8, mk);
  const team = await d.team(mk);
  const orders = market.global ? await d.orders() : { review: null, mission: null, notes: [] as string[] };
  const expansion = market.global ? [] : await getExpansion().options(mk);
  const plan = latest!.plan;
  const c = plan.chosen;
  const st = STATUS[plan.status];
  const base = c?.scenarios.find((s) => s.key === "BASE") ?? null;

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Director de Proyecto"
        summary={market.global ? "Plan de la primera inversión: producto, lote, costes, calendario, PPC y caja en tres escenarios."
          : market.space.key === "PT"
            ? "Plan de la primera inversión en Portugal: se vende en amazon.es con el IVA portugués (23 %) y el stock de España; la demanda es la de amazon.es, y Portugal será una parte."
            : `Plan de la primera inversión en ${market.space.name}: solo productos evaluados en su Amazon, con su aduana, su IVA y su oficina de marcas.`}
        meta={<MarketScope market={market} />}
        info={<>{plan.mission} Recalcula el plan cada día después del Top 5 (piloto automático) o cuando cambias el presupuesto. Nunca paga, ni compra, ni publica:
          esos pasos están marcados como <span className="font-medium text-ink">CEO</span> en el plan de acción. Nadie puede garantizar las ventas; el plan dice qué
          tiene que pasar para ganar y dónde parar si no pasa.</>}
        actions={<>
          {c ? <Link href="/director/informe" data-testid="director-dossier-link" className={linkButton}><FileText aria-hidden />Informe del nicho</Link> : null}
          <Link href="/director/tienda" data-testid="director-store-link" className={linkButton}><Store aria-hidden />Tienda y sub-nichos</Link>
          {c ? <Link href="/director/estudio" data-testid="director-studio-link" className={linkButton}><Palette aria-hidden />Estudio creativo</Link> : null}
          <form action={replanDirectorAction}>
            <Button type="submit" variant="outline" data-testid="director-replan"><RefreshCw aria-hidden className="size-4" />Recalcular</Button>
          </form>
          <form action={teamNowAction}>
            <Button type="submit" data-testid="director-team-now"><Users aria-hidden className="size-4" />Poner al equipo a trabajar</Button>
          </form>
        </>}
      />

      <Card>
        <CardContent className="flex flex-col gap-3 pt-5">
          <BudgetForm productEur={budget.productEur} ppcCapEur={budget.ppcCapEur} includeLaunchExtras={budget.includeLaunchExtras} maxLossEur={budget.maxLossEur ?? null} />
          <p className="text-xs text-ink-2">
            El presupuesto de producto paga muestras, inspección, mercancía, flete, aduanas y deja una reserva del {Math.round(d.policy.budget.reserveShare * 100)} %. El PPC va aparte:
            el Director calcula el que hace falta (o lo compara con tu tope). Solo el propietario cambia el presupuesto.
          </p>
        </CardContent>
      </Card>

      <div className={`rounded-[10px] border border-line border-l-[3px] bg-surface p-4 shadow-[var(--shadow)] ${st.cls}`} data-testid="director-status">
        <div className="flex flex-wrap items-center gap-2">
          <Badge className={st.cls}>{st.label}</Badge>
          <span className="text-xs text-ink-2">Plan del {date(latest!.planDate)} · {latest!.policyVersion} · Gatekeeper {latest!.gatekeeperPolicyVersion} · {latest!.trigger}{latest!.createdBy ? ` · ${latest!.createdBy}` : ""}</span>
        </div>
        <p className="mt-2 text-sm font-medium" data-testid="director-headline">{plan.headline}</p>
        {c?.conditions.length ? (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{c.conditions.map((x) => <li key={x}>{x}</li>)}</ul>
        ) : null}
      </div>

      {!market.global ? <ExpansionCard country={market.space.name} products={expansion} /> : null}

      <Card data-testid="director-team">
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><Users aria-hidden className="size-4" />Equipo del Director · 24/7 ({team.working} de {team.members.length} trabajan en el proyecto)</CardTitle>
          <CardDescription>
            El Director no decide solo: encarga al piloto automático (cada 30 min, día y noche) la revisión completa de su producto por Jarvis, los 2 Heads y
            los 6 agentes en cada evaluación nueva y al menos cada {d.policy.team.reviewEveryDays} días, y una misión de los scouts sobre su mercado cada {d.policy.team.missionEveryHours} h.
            Si alguien del equipo lo veta, planifica el siguiente candidato.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          <p className="text-sm font-medium" data-testid="director-team-summary">{team.summary}</p>
          {orders.review || orders.mission ? (
            <ul className="list-disc space-y-1 pl-5 text-sm" data-testid="director-orders">
              {orders.review ? <li>Encargo para el próximo ciclo: {orders.review.reason}</li> : null}
              {orders.mission ? <li>Encargo para el próximo ciclo: {orders.mission.reason}</li> : null}
            </ul>
          ) : null}
          {orders.notes.length ? <p className="text-xs text-ink-2">{orders.notes.join(" ")}</p> : null}
          <Table>
            <thead><tr><Th>Miembro</Th><Th>Estado</Th><Th>Dice</Th><Th>Qué hace por el proyecto</Th><Th>Cuándo</Th></tr></thead>
            <tbody>{team.members.map((m) => (
              <tr key={m.key} data-testid="team-member">
                <Td><div className="font-medium">{m.href ? <Link className="underline-offset-2 hover:underline" href={m.href}>{m.name}</Link> : m.name}</div><div className="text-xs text-ink-2">Nivel {m.level} · {DEPARTMENT[m.department] ?? m.department}</div></Td>
                <Td><Badge className={TEAM_STATUS[m.status].cls}>{TEAM_STATUS[m.status].label}</Badge></Td>
                <Td>{m.verdict ?? "—"}</Td>
                <Td className="max-w-md text-xs">{m.note}</Td>
                <Td className="whitespace-nowrap text-xs">{m.at ? new Date(m.at).toLocaleString("es-ES", { timeZone: "Europe/Madrid", dateStyle: "short", timeStyle: "short" }) : "—"}</Td>
              </tr>
            ))}</tbody>
          </Table>
        </CardContent>
      </Card>

      {!c ? (
        <Card>
          <CardHeader><CardTitle>Por qué no hay plan</CardTitle></CardHeader>
          <CardContent className="text-sm">
            {plan.skipped.length ? <ul className="list-disc space-y-1 pl-5">{plan.skipped.slice(0, 12).map((s) => <li key={s.productId}>{s.name}: {s.reason}</li>)}</ul>
              : market.global ? <p>El pipeline está vacío. Lanza una misión en la <Link className="underline" href="/sala-de-juntas">Sala de Juntas</Link> o sube un Xray a un nicho.</p>
              : <p>Ningún producto está evaluado en el Amazon de {market.space.name}. Llévalos aquí con la tarjeta «Llevar productos a {market.space.name}» o evalúa un
                  nicho de este país en <Link className="underline" href="/nichos">Nichos</Link>.</p>}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <StatTile label="Inversión total (base)" value={eur(c.investment.totalEur)} hint={`${eur(c.investment.productEur)} producto + ${eur(c.investment.ppcEur)} PPC + ${eur(c.investment.launchExtrasEur)} lanzamiento`} />
            <StatTile label="Beneficio tras PPC (base)" value={eur(base!.eur.profit)} hint={`ROI ${pct(base!.roi)} sobre todo lo invertido`} />
            <StatTile label="Lanzamiento" value={date(c.timeline.find((t) => t.key === "LAUNCH")!.date)} hint={`lote agotado ${date(base!.soldOutDate)}`} />
            <StatTile label="Caja recuperada (base)" value={date(base!.paybackDate)} hint={`caja máxima necesaria ${eur(base!.eur.peakCashNeed)}`} />
          </div>

          <Card data-testid="director-product">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Target aria-hidden className="size-4" />Producto elegido: {c.name}</CardTitle>
              <CardDescription>{c.marketplace} · {c.category} · <Link className="underline" href={`/productos/${c.productId}`}>ficha del producto</Link></CardDescription>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <ul className="list-disc space-y-1 pl-5 text-sm">{c.why.map((w) => <li key={w}>{w}</li>)}</ul>
              <dl className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
                <dt className="text-ink-2">Precio de venta</dt><dd>{money(c.unit.price, c.currency)}</dd>
                <dt className="text-ink-2">Beneficio por unidad antes de PPC</dt><dd>{money(c.unit.netProfit, c.currency)}</dd>
                <dt className="text-ink-2">Margen neto · ROI por unidad</dt><dd>{pct(c.unit.netMargin)} · {pct(c.unit.roi)}</dd>
                <dt className="text-ink-2">ACOS de equilibrio</dt><dd>{pct(c.unit.breakEvenAcos)}</dd>
                <dt className="text-ink-2">Unidades para recuperar todo</dt><dd>{c.breakEven.units.toLocaleString("es-ES")} ({pct(c.breakEven.shareOfLot)} del lote)</dd>
              </dl>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card data-testid="director-lot">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Package aria-hidden className="size-4" />Lote desde China: {c.lot.units.toLocaleString("es-ES")} uds</CardTitle>
                <CardDescription>MOQ del proveedor {c.lot.moq.toLocaleString("es-ES")} {c.lot.moqOk ? "· cumple" : "· no llega: negociar"} · coste aterrizado {money(c.lot.landedPerUnit, c.currency)}/ud</CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <thead><tr><Th>Concepto</Th><Th className="text-right">{c.currency}</Th><Th className="text-right">€</Th></tr></thead>
                  <tbody>
                    {c.lot.breakdown.map((b) => (
                      <tr key={b.concept}><Td>{b.concept}</Td><Td className="text-right">{money(b.local, c.currency)}</Td><Td className="text-right">{eur(b.eur)}</Td></tr>
                    ))}
                    {c.lot.oneOffs.map((o) => (
                      <tr key={o.concept}><Td>{o.concept} <span className="text-xs text-ink-2">(referencia)</span></Td><Td /><Td className="text-right">{eur(o.eur)}</Td></tr>
                    ))}
                    <tr><Td className="font-medium">Gastado del presupuesto</Td><Td /><Td className="text-right font-medium">{eur(c.lot.spentEur)}</Td></tr>
                    <tr><Td>Reserva para imprevistos</Td><Td /><Td className="text-right">{eur(c.lot.leftoverEur)}</Td></tr>
                  </tbody>
                </Table>
                {c.lot.importVatRecoverableEur > 0 ? <p className="mt-2 text-xs text-ink-2">El IVA de importación ({eur(c.lot.importVatRecoverableEur)}) se paga en aduana y se recupera en la declaración: es caja, no coste.</p> : null}
              </CardContent>
            </Card>

            <Card data-testid="director-ppc">
              <CardHeader>
                <CardTitle className="flex items-center gap-2"><Megaphone aria-hidden className="size-4" />PPC aparte: {eur(c.ppc.totalBaseEur)} hasta agotar el lote (base)</CardTitle>
                <CardDescription>
                  Lanzamiento {money(c.ppc.launchDailyBudget, c.currency)}/día × {c.ppc.launchDays} días = {eur(c.ppc.launchBudgetEur)}; después un TACoS del {pct(c.ppc.steadyTacos)} sobre las ventas.
                  {c.ppc.capEur !== null ? ` Tu tope: ${eur(c.ppc.capEur)}${c.ppc.overCap ? " (se supera)" : ""}.` : ""}
                </CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-3 text-sm">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-1">
                  <dt className="text-ink-2">CPC mediano de las keywords</dt><dd>{money(c.ppc.cpc, c.currency)}</dd>
                  <dt className="text-ink-2">Conversión PPC prevista</dt><dd>{pct(c.ppc.conversionRate)}</dd>
                  <dt className="text-ink-2">Puja máxima al ACOS objetivo</dt><dd>{money(c.ppc.maxBid, c.currency)} (ACOS {pct(c.ppc.targetAcos)})</dd>
                  <dt className="text-ink-2">Coste por pedido PPC</dt><dd>{money(c.ppc.costPerOrder, c.currency)} (ACOS {pct(c.ppc.expectedAcos)})</dd>
                </dl>
                <Table>
                  <thead><tr><Th>Campaña</Th><Th className="text-right">Reparto</Th><Th className="text-right">Presupuesto diario</Th></tr></thead>
                  <tbody>{c.ppc.split.map((s) => (
                    <tr key={s.type}><Td>{s.type}</Td><Td className="text-right">{Math.round(s.share * 100)} %</Td><Td className="text-right">{money(s.dailyBudget, c.currency)}</Td></tr>
                  ))}</tbody>
                </Table>
                {c.launchExtras.length ? (
                  <p className="text-xs text-ink-2">Costes de lanzamiento fuera del presupuesto de producto: {c.launchExtras.map((x) => `${x.concept} ${eur(x.eur)}${x.reference ? " (referencia)" : ""}`).join(" · ")}.</p>
                ) : null}
              </CardContent>
            </Card>
          </div>

          <Card data-testid="director-scenarios">
            <CardHeader>
              <CardTitle>Dinero y tiempo en tres escenarios</CardTitle>
              <CardDescription>Caja acumulada del proyecto en euros desde hoy: baja con cada pago y sube con cada liquidación del marketplace. Cruzar el cero es recuperar la inversión.</CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <CashCurve startDate={plan.date} series={c.scenarios.map((s) => ({ key: s.key, label: s.label, curve: s.curve }))}
                ariaLabel={`Caja acumulada por escenario. Base: mínimo ${eur(-base!.eur.peakCashNeed)}, final ${eur(base!.eur.profit)}.`} />
              <Table>
                <thead><tr>
                  <Th>Escenario</Th><Th className="text-right">Ventas/día</Th><Th className="text-right">Lote agotado</Th>
                  <Th className="text-right">Ventas</Th><Th className="text-right">PPC</Th><Th className="text-right">Beneficio</Th>
                  <Th className="text-right">ROI</Th><Th className="text-right">Caja recuperada</Th><Th className="text-right">Caja máxima</Th>
                </tr></thead>
                <tbody>{c.scenarios.map((s) => (
                  <tr key={s.key} data-testid={`scenario-${s.key}`}>
                    <Td><div className="font-medium">{s.label}</div><div className="max-w-sm text-xs text-ink-2">{s.assumption}</div></Td>
                    <Td className="text-right">{s.dailyUnits.toLocaleString("es-ES")}</Td>
                    <Td className="text-right">{s.sellThroughDays === null ? "no se agota" : `${date(s.soldOutDate)} (${s.sellThroughDays} d)`}</Td>
                    <Td className="text-right">{eur(s.eur.revenueGross)}</Td>
                    <Td className="text-right">{eur(s.eur.ppcSpend)}</Td>
                    <Td className={`text-right font-medium ${s.profit < 0 ? "text-critical" : ""}`}>{eur(s.eur.profit)}</Td>
                    <Td className="text-right">{pct(s.roi)}</Td>
                    <Td className="text-right">{s.paybackDay === null ? "no" : `${date(s.paybackDate)} (día ${s.paybackDay})`}</Td>
                    <Td className="text-right">{eur(s.eur.peakCashNeed)}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            </CardContent>
          </Card>

          {c.prudence ? <PrudenceCard prudence={c.prudence} /> : null}
          {c.rigor ? <RigorCard rigor={c.rigor} /> : null}
          {c.desk ? <DeskCard desk={c.desk} currency={c.currency} /> : null}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card data-testid="director-timeline">
              <CardHeader><CardTitle className="flex items-center gap-2"><CalendarDays aria-hidden className="size-4" />Calendario</CardTitle></CardHeader>
              <CardContent>
                <Table>
                  <thead><tr><Th>Fase</Th><Th>Desde</Th><Th>Hasta</Th><Th className="text-right">Días</Th></tr></thead>
                  <tbody>{c.timeline.map((t) => (
                    <tr key={t.key}><Td>{t.label}</Td><Td>{date(t.date)}</Td><Td>{date(t.endDate)}</Td><Td className="text-right">{t.endDay - t.day}</Td></tr>
                  ))}</tbody>
                </Table>
                <p className="mt-2 text-xs text-ink-2">Reposición: {c.reorder.date ? `${date(c.reorder.date)}. ` : ""}{c.reorder.note}</p>
              </CardContent>
            </Card>

            <Card data-testid="director-success">
              <CardHeader>
                <CardTitle>Criterio de éxito</CardTitle>
                <CardDescription>{c.success.definition}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-col gap-2 text-sm">
                {c.success.checks.map((x) => (
                  <div key={x.label} className="flex items-start gap-2">
                    {x.ok ? <CheckCircle2 aria-label="cumple" className="mt-0.5 size-4 text-good-text" /> : <XCircle aria-label="no cumple" className="mt-0.5 size-4 text-critical" />}
                    <span>{x.label}: <span className="font-medium">{x.value}</span></span>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          <Card data-testid="director-actions">
            <CardHeader>
              <CardTitle>Plan de acción</CardTitle>
              <CardDescription>Lo marcado como CEO solo lo puede hacer una persona (pagar, publicar, registrar); el resto lo prepara el sistema.</CardDescription>
            </CardHeader>
            <CardContent>
              <Table>
                <thead><tr><Th>Fecha</Th><Th>Paso</Th><Th>Quién</Th><Th className="text-right">Coste</Th></tr></thead>
                <tbody>{c.actions.map((a, i) => (
                  <tr key={`${a.day}-${i}`}>
                    <Td className="whitespace-nowrap">{date(a.date)}<div className="text-xs text-ink-2">día {a.day}</div></Td>
                    <Td><div className="font-medium">{a.step}</div><div className="text-xs text-ink-2">{a.detail}</div>
                      {a.agent ? <div className="text-xs text-ink-2">Lo prepara: {agentName(c.desk, a.agent)}</div> : null}</Td>
                    <Td><Badge className={a.owner === "CEO" ? "border-warning" : ""}>{a.owner === "CEO" ? `CEO · ${a.kind.toLowerCase()}` : "Sistema"}</Badge></Td>
                    <Td className="text-right">{a.costEur === null ? "—" : eur(a.costEur)}</Td>
                  </tr>
                ))}</tbody>
              </Table>
            </CardContent>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <CardHeader><CardTitle>KPI y qué hacer si no se cumplen</CardTitle></CardHeader>
              <CardContent>
                <Table>
                  <thead><tr><Th>Cuándo</Th><Th>Indicador</Th><Th>Objetivo</Th><Th>Si no</Th></tr></thead>
                  <tbody>{c.kpis.map((k) => (
                    <tr key={`${k.when}-${k.metric}`}><Td>{k.when}</Td><Td>{k.metric}</Td><Td>{k.target}</Td><Td className="text-xs">{k.ifNot}</Td></tr>
                  ))}</tbody>
                </Table>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="flex items-center gap-2"><CircleAlert aria-hidden className="size-4" />Riesgos</CardTitle></CardHeader>
              <CardContent><ul className="list-disc space-y-1 pl-5 text-sm">{c.risks.map((r) => <li key={r}>{r}</li>)}</ul></CardContent>
            </Card>
          </div>
        </>
      )}

      {plan.alternatives.length ? (
        <Card data-testid="director-alternatives">
          <CardHeader><CardTitle>Alternativas que el Director descartó</CardTitle></CardHeader>
          <CardContent>
            <Table>
              <thead><tr><Th>Producto</Th><Th className="text-right">Lote</Th><Th className="text-right">ROI conservador</Th><Th className="text-right">ROI base</Th><Th>Caja recuperada</Th><Th>Motivo</Th></tr></thead>
              <tbody>{plan.alternatives.map((a) => (
                <tr key={a.productId}><Td>{a.name}</Td><Td className="text-right">{a.units} uds</Td><Td className="text-right">{pct(a.conservativeRoi)}</Td><Td className="text-right">{pct(a.baseRoi)}</Td><Td>{date(a.paybackDate)}</Td><Td className="text-xs">{a.reason}</Td></tr>
              ))}</tbody>
            </Table>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Planes anteriores</CardTitle></CardHeader>
        <CardContent>
          <Table>
            <thead><tr><Th>Fecha</Th><Th>Estado</Th><Th>Producto</Th><Th className="text-right">Presupuesto</Th><Th>Origen</Th></tr></thead>
            <tbody>{history.map((h) => (
              <tr key={h.id}><Td>{new Date(h.createdAt).toLocaleString("es-ES", { timeZone: "Europe/Madrid" })}</Td><Td>{STATUS[h.plan.status].label}</Td><Td>{h.plan.chosen?.name ?? "—"}</Td><Td className="text-right">{eur(h.plan.budget.productEur)}</Td><Td className="text-xs">{h.trigger}{h.createdBy ? ` · ${h.createdBy}` : ""}</Td></tr>
            ))}</tbody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}

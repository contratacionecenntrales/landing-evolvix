import { createAutopilotRuntime, createMarketsRuntime } from "@evolvix/db";
import { isFocusMarket, sortByFocus } from "@evolvix/ops";
import { MARKETPLACE_LABEL } from "@/lib/format";
import { currentMarket } from "@/lib/market";
import { PageHeader } from "@/components/page-header";
import { MarketBadge } from "@/components/shell/market-switcher";
import { OpenMarket } from "./open-market";

export const dynamic = "force-dynamic";

/** Mercados: one panel per country, like sub-accounts. Click one and every scoped room shows that market only. */
export default async function MarketsPage() {
  const ctx = await currentMarket();
  const cards = sortByFocus(await createMarketsRuntime().cards(ctx.allowed));
  const restricted = !ctx.allowed.some((m) => m.key === "GLOBAL");
  const squads = await createAutopilotRuntime({ runner: "web" }).squads();
  const when = (d: string | null) => (d ? new Date(d).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" }) : "—");
  const STATUS: Record<string, string> = { SUCCEEDED: "Completada", PARTIAL: "Parcial", FAILED: "Falló", RUNNING: "En curso", QUEUED: "En cola" };
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        title="Mercados"
        summary={restricted ? `Tienes acceso a ${ctx.allowed.length === 1 ? "un mercado" : `${ctx.allowed.length} mercados`}. Entra en uno para trabajar solo con sus datos.` : "Un panel por país. Entra en uno y las salas muestran solo ese mercado; «Todos los mercados» lo junta todo."}
        info={<>
          <p>Foco de la empresa: Estados Unidos y Portugal (mercado nuevo). Portugal no tiene Amazon propio: los portugueses compran en amazon.es, así que su marketplace es «Amazon.es · Portugal» (tarifas de amazon.es, IVA portugués del 23 %) y TikTok Shop aún no vende allí.</p>
          <p>Cada mercado agrupa sus marketplaces (por ejemplo, España = Amazon ES y TikTok Shop ES). Al cambiar de mercado en el menú, o con ⌘K, se filtran
            Nichos, Productos, Alertas y Top 5. El resto de salas (Director, Cerebro, enjambre…) trabajan para toda la empresa y lo indican.</p>
          <p>Las cifras son recuentos exactos de la base de datos. Un producto cuenta en un mercado si su marketplace principal o uno de sus listings está allí.
            El propietario decide en «Usuarios» qué países ve cada persona; quien no tiene ninguno asignado los ve todos.</p>
        </>}
      />
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3" data-testid="market-cards">
        {cards.map((c) => {
          const on = c.key === ctx.space.key;
          return (
            <OpenMarket key={c.key} market={c.key}
              className={`group flex flex-col gap-4 rounded-xl border bg-surface p-4 text-left transition-colors hover:border-line-strong ${on ? "border-accent shadow-[0_0_0_1px_var(--accent)]" : "border-line"}`}>
              <div className="flex items-center gap-3">
                <MarketBadge m={c} size={36} />
                <div className="min-w-0">
                  <div className="truncate text-[15px] font-semibold">{c.name}</div>
                  <div className="text-[12px] text-ink-2">{c.key === "GLOBAL" ? "Vista de toda la empresa" : `${c.currency} · ${c.marketplaces.map((m) => MARKETPLACE_LABEL[m] ?? m).join(", ")}`}</div>
                </div>
                {isFocusMarket(c.key) && !on ? <span className="ml-auto rounded-md border border-line-strong px-1.5 py-0.5 text-[11px] font-medium text-ink" data-testid="market-focus">Foco</span> : null}
                {on ? <span className="ml-auto rounded-md border border-accent/40 px-1.5 py-0.5 text-[11px] font-medium text-accent-strong">Actual</span> : null}
              </div>
              <dl className="grid grid-cols-4 gap-2 text-center">
                {[["Nichos", c.niches], ["Productos", c.products], ["PASS", c.pass], ["Alertas", c.alerts]].map(([k, v]) => (
                  <div key={k as string} className="rounded-md bg-surface-2 py-2">
                    <dd className="font-mono text-[17px] font-semibold tabular-nums">{v}</dd>
                    <dt className="text-[11px] text-ink-2">{k}</dt>
                  </div>
                ))}
              </dl>
              <div className="flex items-center gap-2 text-[12px] text-ink-2">
                <span className={`size-1.5 rounded-full ${c.launched ? "bg-good" : c.pass ? "bg-accent" : c.products ? "bg-warning" : "bg-line-strong"}`} aria-hidden />
                <span className="truncate" data-testid="market-state">{c.state}</span>
                {c.critical ? <span className="ml-auto text-critical">{c.critical} crítica(s)</span> : null}
                {c.best !== null && !c.critical ? <span className="ml-auto font-mono">mejor {c.best.toFixed(1)}</span> : null}
              </div>
            </OpenMarket>
          );
        })}
      </div>

      <section className="flex flex-col gap-3 rounded-xl border border-line bg-surface p-4" data-testid="squads">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            <h2 className="text-[15px] font-semibold">Equipos de investigación por mercado · 24/7</h2>
            <p className="text-[12.5px] text-ink-2">
              Un equipo por país (su jefe y 4 scouts: TikTok Shop, Meta Ads, fábricas de Alibaba/1688 y arbitraje) sale con una misión del enjambre solo en su mercado.
              EE. UU. y Portugal cada {squads.squads.find((x) => x.focus)?.everyHours ?? 2} h, el resto cada {squads.squads.find((x) => !x.focus)?.everyHours ?? 8} h; uno por ciclo del piloto, dentro del tope diario de scrapers.
            </p>
          </div>
          <span className="text-[12px] text-ink-2">{squads.paused ? "Piloto en pausa: los equipos esperan" : `${squads.squads.length * 5} agentes · ${squads.squads.reduce((n, x) => n + x.missions, 0)} misiones en 7 días`}</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-[12.5px]">
            <thead className="text-left text-ink-2"><tr><th className="py-1.5 font-medium">Equipo</th><th className="font-medium">Cada</th><th className="font-medium">Última misión</th><th className="font-medium">Resultado</th><th className="font-medium">Próxima</th><th className="font-medium">Siguiente tema</th><th className="text-right font-medium">7 días</th></tr></thead>
            <tbody className="divide-y divide-line">
              {squads.squads.map((x) => (
                <tr key={x.market} data-testid="squad-row" data-market={x.market}>
                  <td className="py-2 pr-3"><span className="font-medium">{x.name}</span>{x.focus ? <span className="ml-1.5 rounded border border-line-strong px-1 text-[11px]">Foco</span> : null}{x.note ? <div className="text-[11.5px] text-ink-2">{x.note}</div> : null}</td>
                  <td className="pr-3 tabular-nums">{x.everyHours} h</td>
                  <td className="pr-3 tabular-nums">{x.lastMissionId ? <a className="underline" href={`/sala-de-juntas?mission=${x.lastMissionId}`}>{when(x.lastAt)}</a> : when(x.lastAt)}</td>
                  <td className="pr-3">{x.lastStatus ? STATUS[x.lastStatus] ?? x.lastStatus : "—"}</td>
                  <td className="pr-3 tabular-nums">{x.due ? "Le toca ya" : when(x.dueAt)}</td>
                  <td className="pr-3">{x.nextTheme ?? "—"}</td>
                  <td className="text-right font-mono tabular-nums">{x.missions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {squads.notes.length ? <p className="text-[12px] text-ink-2">{squads.notes.join(" ")}</p> : null}
      </section>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { Bell, Bot, Cable, LogOut, Rocket, Factory, FlaskConical, FolderSearch, Layers, LayoutDashboard, Network, Package, Radar, Sparkles, Workflow, GraduationCap, RefreshCw, Settings2, Trophy, Users, ScrollText, Compass } from "lucide-react";
import { alertCounts } from "@/lib/ops";
import { learningNotice } from "@/lib/learning";
import { improvementNotice } from "@/lib/improvement";
import { autopilotNotice } from "@/lib/autopilot";
import { accessConfig, readSession, SESSION_COOKIE } from "@/lib/session";
import { OPEN_ACCESS } from "@/lib/guard";
import { ROLE_NAME } from "@/lib/roles";
import { NavLink } from "@/components/nav-link";
import { LiveClock } from "@/components/live-clock";
import "./globals.css";

export const metadata: Metadata = {
  title: "Evolvix Commerce OS",
  description: "Inteligencia de producto y operación multi-agente — Evolvix Global",
};

const NAV: Array<{ href: string; label: string; Icon: typeof Bell; group?: string }> = [
  { href: "/", label: "Centro de mando en vivo", Icon: LayoutDashboard, group: "Mando" },
  { href: "/jarvis", label: "Jarvis · Command Center", Icon: Sparkles },
  { href: "/sala-de-juntas", label: "Sala de Juntas · enjambre", Icon: Network, group: "War Room" },
  { href: "/radar", label: "Radar Viral & Ad Spy", Icon: Radar },
  { href: "/sourcing", label: "Sourcing & Fábricas", Icon: Factory },
  { href: "/laboratorio", label: "Laboratorio H10 & Matriz", Icon: FlaskConical },
  { href: "/analisis-masivo", label: "Análisis masivo", Icon: Layers },
  { href: "/ganadores", label: "Top 5 y marcas", Icon: Trophy },
  { href: "/director", label: "Director de Proyecto", Icon: Compass },
  { href: "/productos", label: "Productos y mercados", Icon: Package, group: "Operación" },
  { href: "/nichos", label: "Nichos e importaciones", Icon: FolderSearch },
  { href: "/agentes", label: "Agentes", Icon: Bot },
  { href: "/alertas", label: "Alertas", Icon: Bell },
  { href: "/operaciones", label: "Operaciones", Icon: Workflow },
  { href: "/puesta-en-marcha", label: "Puesta en marcha", Icon: Rocket, group: "Sistema" },
  { href: "/conexiones", label: "Conexiones", Icon: Cable },
  { href: "/aprendizaje", label: "Aprendizaje", Icon: GraduationCap },
  { href: "/mejora-continua", label: "Mejora continua", Icon: RefreshCw },
  { href: "/configuracion", label: "Configuración", Icon: Settings2 },
];

export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const access = accessConfig(process.env);
  // Signed out (only the sign-in page reaches here): no navigation and no data at all.
  const who = access.enabled ? await readSession((await cookies()).get(SESSION_COOKIE)?.value, process.env, Date.now()) : OPEN_ACCESS;
  if (!who) {
    return (
      <html lang="es">
        <body className="min-h-screen"><main className="p-6">{children}</main></body>
      </html>
    );
  }
  const [counts, learning, improvements, inbox] = await Promise.all([alertCounts(), learningNotice(), improvementNotice(), autopilotNotice()]);
  const learningPending = (learning?.pendingCalibration ? 1 : 0) + (learning?.awaitingTacos.length ?? 0);
  const mode = process.env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  return (
    <html lang="es">
      <body className="min-h-screen">
        <div className="flex min-h-screen">
          <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col overflow-y-auto border-r border-line bg-[var(--sidebar)] p-4 backdrop-blur md:flex">
            <div className="mb-6 flex items-center gap-3 px-1">
              <div aria-hidden className="grid size-10 place-items-center rounded-xl bg-gradient-to-br from-[#2ee6d6] to-[#12b0a4] text-lg font-black text-[#04201e] shadow-[0_0_24px_-4px_var(--glow)]">E</div>
              <div>
                <div className="text-sm font-bold tracking-tight">Evolvix Commerce OS</div>
                <div className="text-[11px] text-ink-2">Evolvix Global · modo {mode}</div>
              </div>
            </div>
            <nav className="flex flex-col gap-0.5">
              {NAV.map(({ href, label, Icon, group }) => (
                <div key={href}>
                  {group ? <div className="mt-4 mb-1.5 px-3 text-[10px] font-semibold tracking-[0.14em] text-ink-2/70 uppercase">{group}</div> : null}
                <NavLink href={href}>
                  <Icon aria-hidden className="size-4 shrink-0 text-ink-2" />
                  <span className="truncate">{label}</span>
                  {href === "/alertas" && counts.open + counts.acknowledged > 0 ? (
                    <span
                      data-testid="alerts-badge"
                      className={`ml-auto rounded-full px-1.5 text-xs font-semibold ${counts.critical ? "bg-critical text-white" : "bg-surface-3 text-ink"}`}
                      title={`${counts.open} nuevas · ${counts.critical} críticas`}
                    >
                      {counts.open + counts.acknowledged}
                    </span>
                  ) : null}
                  {href === "/aprendizaje" && learningPending > 0 ? (
                    <span
                      data-testid="learning-badge"
                      className={`ml-auto rounded-full px-1.5 text-xs font-semibold ${learning?.pendingCalibration ? "bg-warning text-[#1a1200]" : "bg-surface-3 text-ink"}`}
                      title={[learning?.pendingCalibration ? `calibración ${learning.pendingCalibration.version} pendiente de tu decisión` : "", learning?.awaitingTacos.length ? `${learning.awaitingTacos.length} lanzamiento(s) esperan tu TACoS` : ""].filter(Boolean).join(" · ")}
                    >
                      {learningPending}
                    </span>
                  ) : null}
                  {href === "/mejora-continua" && improvements > 0 ? (
                    <span data-testid="improvement-badge" className="ml-auto rounded-full bg-surface-3 px-1.5 text-xs font-semibold text-ink" title={`${improvements} mejora(s) de prioridad alta abiertas`}>
                      {improvements}
                    </span>
                  ) : null}
                  {href === "/configuracion" && inbox > 0 ? (
                    <span data-testid="inbox-badge" className="ml-auto rounded-full bg-surface-3 px-1.5 text-xs font-semibold text-ink" title={`${inbox} decisión(es) te esperan en la bandeja del CEO`}>
                      {inbox}
                    </span>
                  ) : null}
                </NavLink>
                </div>
              ))}
              {who.role === "OWNER" && [
                { href: "/usuarios", label: "Usuarios y roles", Icon: Users },
                { href: "/auditoria", label: "Registro de auditoría", Icon: ScrollText },
              ].map(({ href, label, Icon }) => (
                <NavLink key={href} href={href}>
                  <Icon aria-hidden className="size-4 shrink-0 text-ink-2" />{label}
                </NavLink>
              ))}
            </nav>
            <div className="mt-auto pt-6">
              <div className="panel flex items-center gap-3 rounded-xl px-3 py-2.5">
                <div aria-hidden className="grid size-8 place-items-center rounded-full bg-surface-3 text-xs font-bold text-accent">{who.name.slice(0, 1).toUpperCase()}</div>
                <div className="min-w-0 text-xs" data-testid="who" data-role={who.role}><div className="truncate font-semibold">{who.name}</div><div className="text-ink-2">{ROLE_NAME[who.role]}</div></div>
                {access.enabled ? (
                  <form action="/salir" method="post" className="ml-auto">
                    <button type="submit" data-testid="logout" title="Salir" className="grid size-8 place-items-center rounded-lg text-ink-2 hover:bg-surface-3 hover:text-ink">
                      <LogOut aria-hidden className="size-4" /><span className="sr-only">Salir</span>
                    </button>
                  </form>
                ) : null}
              </div>
            </div>
          </aside>
          <div className="min-w-0 flex-1">
            <div data-testid="topbar" className="sticky top-0 z-10 flex h-14 items-center gap-4 border-b border-line bg-[var(--topbar)] px-6 text-xs backdrop-blur md:px-8">
              <span className="flex items-center gap-2 rounded-full border border-accent/30 bg-accent/10 px-3 py-1 font-semibold text-accent"><span className="live-dot" aria-hidden />Operativo · {mode}</span>
              <LiveClock />
              <span className="ml-auto hidden text-ink-2 sm:inline">Europe/Madrid</span>
            </div>
            <main className="p-6 md:p-8">{children}</main>
          </div>
        </div>
      </body>
    </html>
  );
}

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
import "./globals.css";

export const metadata: Metadata = {
  title: "Evolvix Commerce OS",
  description: "Inteligencia de producto y operación multi-agente — Evolvix Global",
};

const NAV = [
  { href: "/jarvis", label: "Jarvis · Command Center", Icon: Sparkles },
  { href: "/sala-de-juntas", label: "Sala de Juntas · enjambre", Icon: Network },
  { href: "/radar", label: "Radar Viral & Ad Spy", Icon: Radar },
  { href: "/sourcing", label: "Sourcing & Fábricas", Icon: Factory },
  { href: "/laboratorio", label: "Laboratorio H10 & Matriz", Icon: FlaskConical },
  { href: "/analisis-masivo", label: "Análisis masivo", Icon: Layers },
  { href: "/ganadores", label: "Top 5 y marcas", Icon: Trophy },
  { href: "/director", label: "Director de Proyecto", Icon: Compass },
  { href: "/", label: "Panel", Icon: LayoutDashboard },
  { href: "/productos", label: "Productos y mercados", Icon: Package },
  { href: "/nichos", label: "Nichos e importaciones", Icon: FolderSearch },
  { href: "/agentes", label: "Agentes", Icon: Bot },
  { href: "/alertas", label: "Alertas", Icon: Bell },
  { href: "/operaciones", label: "Operaciones", Icon: Workflow },
  { href: "/puesta-en-marcha", label: "Puesta en marcha", Icon: Rocket },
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
          <aside className="hidden w-60 shrink-0 border-r border-line bg-surface p-4 md:block">
            <div className="mb-6">
              <div className="text-sm font-semibold">Evolvix Commerce OS</div>
              <div className="text-xs text-ink-2">Evolvix Global · modo {mode}</div>
            </div>
            <nav className="flex flex-col gap-1">
              {NAV.map(({ href, label, Icon }) => (
                <Link key={href} href={href} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2">
                  <Icon aria-hidden className="size-4 text-ink-2" />
                  {label}
                  {href === "/alertas" && counts.open + counts.acknowledged > 0 ? (
                    <span
                      data-testid="alerts-badge"
                      className={`ml-auto rounded-full px-1.5 text-xs font-semibold ${counts.critical ? "bg-critical text-white" : "bg-surface-2 text-ink"}`}
                      title={`${counts.open} nuevas · ${counts.critical} críticas`}
                    >
                      {counts.open + counts.acknowledged}
                    </span>
                  ) : null}
                  {href === "/aprendizaje" && learningPending > 0 ? (
                    <span
                      data-testid="learning-badge"
                      className={`ml-auto rounded-full px-1.5 text-xs font-semibold ${learning?.pendingCalibration ? "bg-warning text-ink" : "bg-surface-2 text-ink"}`}
                      title={[learning?.pendingCalibration ? `calibración ${learning.pendingCalibration.version} pendiente de tu decisión` : "", learning?.awaitingTacos.length ? `${learning.awaitingTacos.length} lanzamiento(s) esperan tu TACoS` : ""].filter(Boolean).join(" · ")}
                    >
                      {learningPending}
                    </span>
                  ) : null}
                  {href === "/mejora-continua" && improvements > 0 ? (
                    <span data-testid="improvement-badge" className="ml-auto rounded-full bg-surface-2 px-1.5 text-xs font-semibold text-ink" title={`${improvements} mejora(s) de prioridad alta abiertas`}>
                      {improvements}
                    </span>
                  ) : null}
                  {href === "/configuracion" && inbox > 0 ? (
                    <span data-testid="inbox-badge" className="ml-auto rounded-full bg-surface-2 px-1.5 text-xs font-semibold text-ink" title={`${inbox} decisión(es) te esperan en la bandeja del CEO`}>
                      {inbox}
                    </span>
                  ) : null}
                </Link>
              ))}
              {who.role === "OWNER" && [
                { href: "/usuarios", label: "Usuarios y roles", Icon: Users },
                { href: "/auditoria", label: "Registro de auditoría", Icon: ScrollText },
              ].map(({ href, label, Icon }) => (
                <Link key={href} href={href} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-surface-2">
                  <Icon aria-hidden className="size-4 text-ink-2" />{label}
                </Link>
              ))}
            </nav>
            <div className="mt-6 text-xs text-ink-2" data-testid="who" data-role={who.role}>{who.name} · {ROLE_NAME[who.role]}</div>
            {access.enabled ? (
              <form action="/salir" method="post" className="mt-2">
                <button type="submit" data-testid="logout" className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm text-ink-2 hover:bg-surface-2">
                  <LogOut aria-hidden className="size-4" />Salir
                </button>
              </form>
            ) : null}
          </aside>
          <main className="min-w-0 flex-1 p-6 md:p-8">{children}</main>
        </div>
      </body>
    </html>
  );
}

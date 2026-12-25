import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import Link from "next/link";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { alertCounts } from "@/lib/ops";
import { learningNotice } from "@/lib/learning";
import { improvementNotice } from "@/lib/improvement";
import { autopilotNotice } from "@/lib/autopilot";
import { accessConfig, readSession, SESSION_COOKIE } from "@/lib/session";
import { OPEN_ACCESS, sessionUser } from "@/lib/guard";
import { ROLE_NAME } from "@/lib/roles";
import { Sidebar, type SidebarBadge } from "@/components/shell/sidebar";
import { Topbar } from "@/components/shell/topbar";
import { THEME_COOKIE } from "@/lib/theme";
import { CommandPalette } from "@/components/shell/command-palette";
import { areaAllowed, areaOf, NAV, type NavBadgeKey } from "@/lib/nav";
import { currentMarket } from "@/lib/market";
import type { SwitcherMarket } from "@/components/shell/market-switcher";
import { isFocusMarket, sortByFocus, type MarketSpace } from "@evolvix/ops";
import "./globals.css";

export const metadata: Metadata = {
  title: "Evolvix Commerce OS",
  description: "Inteligencia de producto y operación multi-agente — Evolvix Global",
};

export const dynamic = "force-dynamic";

const fonts = `${GeistSans.variable} ${GeistMono.variable}`;

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const access = accessConfig(process.env);
  const jar = await cookies();
  const theme = jar.get(THEME_COOKIE)?.value === "dark" ? "dark" : "light";
  // Signed out (only the sign-in page reaches here): no navigation and no data at all.
  const who = access.enabled ? await readSession(jar.get(SESSION_COOKIE)?.value, process.env, Date.now()) : OPEN_ACCESS;
  if (!who) {
    return (
      <html lang="es" data-theme={theme} className={fonts}>
        <body className="min-h-screen"><main className="p-6">{children}</main></body>
      </html>
    );
  }
  // Permisos por área: a named user is re-read from the table (role, areas, still active)
  const live = who.id ? await sessionUser() : who;
  if (!live) {
    return (
      <html lang="es" data-theme={theme} className={fonts}>
        <body className="min-h-screen"><main className="p-6"><p>Tu usuario está desactivado o la sesión no es válida. <a className="underline" href="/acceso">Volver a entrar</a></p></main></body>
      </html>
    );
  }
  const path = (await headers()).get("x-evx-path") ?? "/";
  const areas = live.role === "OWNER" ? [] : (live.areas ?? []);
  const allowedHere = areaAllowed(path, live.role, areas);
  const firstAllowed = NAV.find((g) => !areas.length || areas.includes(g.label))?.items[0]?.href ?? "/";
  const market = await currentMarket();
  const [counts, learning, improvements, inbox] = await Promise.all([alertCounts(market.filter), learningNotice(), improvementNotice(), autopilotNotice()]);
  const sw = (m: MarketSpace): SwitcherMarket => ({ key: m.key, name: m.name, code: m.code, currency: m.currency, stripes: m.stripes, marketplaces: m.marketplaces.length, focus: isFocusMarket(m.key) });
  const learningPending = (learning?.pendingCalibration ? 1 : 0) + (learning?.awaitingTacos.length ?? 0);
  const mode = process.env.EVOLVIX_MODE === "LIVE" ? "LIVE" : "SANDBOX";
  const badges: Partial<Record<NavBadgeKey, SidebarBadge>> = {
    alerts: { count: counts.open + counts.acknowledged, tone: counts.critical ? "critical" : "neutral", title: `${counts.open} nuevas · ${counts.critical} críticas${market.global ? "" : ` · ${market.space.name}`}`, testId: "alerts-badge" },
    learning: {
      count: learningPending, tone: learning?.pendingCalibration ? "warning" : "neutral", testId: "learning-badge",
      title: [learning?.pendingCalibration ? `calibración ${learning.pendingCalibration.version} pendiente de tu decisión` : "", learning?.awaitingTacos.length ? `${learning.awaitingTacos.length} lanzamiento(s) esperan tu TACoS` : ""].filter(Boolean).join(" · "),
    },
    improvements: { count: improvements, tone: "neutral", title: `${improvements} mejora(s) de prioridad alta abiertas`, testId: "improvement-badge" },
    inbox: { count: inbox, tone: "neutral", title: `${inbox} decisión(es) te esperan en la bandeja del CEO`, testId: "inbox-badge" },
  };
  return (
    <html lang="es" data-theme={theme} className={fonts}>
      <body className="min-h-screen">
        <div className="flex min-h-screen">
          <Sidebar mode={mode} who={{ name: live.name, role: live.role, roleName: ROLE_NAME[live.role] }} areas={areas} badges={badges} canLogout={access.enabled}
            market={sw(market.space)} markets={sortByFocus(market.allowed).map(sw)} />
          <div className="min-w-0 flex-1">
            <Topbar mode={mode} theme={theme} />
            <main className="mx-auto max-w-[1440px] px-5 py-7 md:px-8">
              {allowedHere ? children : (
                <div className="panel max-w-xl p-6" data-testid="area-denied">
                  <h1 className="text-lg font-semibold">Sin permiso para «{areaOf(path)}»</h1>
                  <p className="mt-2 text-sm text-ink-2">Tu usuario solo puede abrir: {areas.join(", ")}. Si necesitas esta sala, pídeselo a un propietario en Usuarios.</p>
                  <Link className="mt-4 inline-block text-sm underline" href={firstAllowed}>Ir a mi primera sala</Link>
                </div>
              )}
            </main>
          </div>
        </div>
        <CommandPalette role={live.role} areas={areas} markets={market.allowed.map((m) => ({ key: m.key, name: m.name }))} current={market.space.key} />
      </body>
    </html>
  );
}

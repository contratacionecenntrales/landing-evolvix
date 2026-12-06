import type { Metadata } from "next";
import Link from "next/link";
import { Bot, FolderSearch, LayoutDashboard, Sparkles } from "lucide-react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Evolvix Commerce OS",
  description: "Inteligencia de producto y operación multi-agente — Evolvix Global",
};

const NAV = [
  { href: "/jarvis", label: "Jarvis · Command Center", Icon: Sparkles },
  { href: "/", label: "Panel", Icon: LayoutDashboard },
  { href: "/nichos", label: "Nichos e importaciones", Icon: FolderSearch },
  { href: "/agentes", label: "Agentes", Icon: Bot },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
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
                </Link>
              ))}
            </nav>
          </aside>
          <main className="min-w-0 flex-1 p-6 md:p-8">{children}</main>
        </div>
      </body>
    </html>
  );
}

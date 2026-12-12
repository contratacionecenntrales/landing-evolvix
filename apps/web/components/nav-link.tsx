"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

/** Sidebar link: the active section is a glowing pill (exact match for "/", prefix for the rest). */
export function NavLink({ href, children }: { href: string; children: ReactNode }) {
  const path = usePathname();
  const active = href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`group flex items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] transition-all ${active
        ? "bg-gradient-to-r from-[#19c9bb] to-[#2ee6d6] font-semibold text-[#04201e] shadow-[0_0_22px_-6px_var(--glow)] [&_svg]:text-[#04201e]"
        : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}
    >
      {children}
    </Link>
  );
}

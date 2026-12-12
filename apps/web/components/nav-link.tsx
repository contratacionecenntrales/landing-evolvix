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
      className={`group relative flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] transition-colors ${active
        ? "bg-accent-soft font-semibold text-accent-strong before:absolute before:top-1.5 before:bottom-1.5 before:-left-4 before:w-[3px] before:rounded-r-full before:bg-accent [&_svg]:text-accent-strong"
        : "text-ink-2 hover:bg-surface-2 hover:text-ink"}`}
    >
      {children}
    </Link>
  );
}

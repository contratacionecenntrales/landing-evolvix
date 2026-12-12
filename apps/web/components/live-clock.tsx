"use client";

import { useEffect, useState } from "react";

/** Madrid clock that starts in the browser only (no server/client mismatch). */
export function LiveClock({ compact = false }: { compact?: boolean }) {
  const [now, setNow] = useState<Date | null>(null);
  useEffect(() => {
    setNow(new Date());
    const t = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!now) return <span className="tabular text-ink-2">--:--:--</span>;
  const date = new Intl.DateTimeFormat("es-ES", compact ? { timeZone: "Europe/Madrid", weekday: "short", day: "numeric", month: "short" } : { timeZone: "Europe/Madrid", weekday: "long", day: "numeric", month: "long", year: "numeric" }).format(now);
  const time = new Intl.DateTimeFormat("es-ES", { timeZone: "Europe/Madrid", hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: false }).format(now);
  return <span className="tabular" data-testid="live-clock"><span className="text-ink-2">{date} · </span><span className={compact ? "text-ink" : "font-semibold"}>{time}</span></span>;
}

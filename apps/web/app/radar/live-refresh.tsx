"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import type { SwarmEvent } from "@evolvix/intelligence";

/** While the mission runs, follows its stream and re-renders the page (server data) when reports land. */
export function LiveRefresh({ missionId, after }: { missionId: string; after: number }) {
  const router = useRouter();
  const [last, setLast] = useState<string | null>(null);
  useEffect(() => {
    const es = new EventSource(`/api/swarm/stream?mission=${missionId}&after=${after}`);
    es.addEventListener("swarm", (msg) => {
      const e = JSON.parse((msg as MessageEvent<string>).data) as SwarmEvent;
      if (e.type === "task.progress" || e.type === "task.log") { setLast(String(e.data.message ?? "")); return; }
      if (e.type === "report.delivered" || e.type === "brief.ready" || e.type === "mission.completed") router.refresh();
      if (e.type === "mission.completed") es.close();
    });
    return () => es.close();
  }, [missionId, after, router]);
  return (
    <span className="inline-flex items-center gap-2 rounded-full border border-accent px-2 py-0.5 text-xs text-accent-strong">
      <span className="size-2 animate-pulse rounded-full bg-accent" /> enjambre trabajando{last ? ` · ${last.slice(0, 60)}` : ""}
    </span>
  );
}

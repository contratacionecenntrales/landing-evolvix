"use client";

import Link from "next/link";
import { useEffect, useReducer, useState } from "react";
import type { MissionStatus, SwarmEvent, TaskStatus } from "@evolvix/intelligence";
import { applyEvent, emptyMission, replay, type MissionLive } from "@/lib/swarm-state";
import { cn } from "@/lib/utils";

const ROWS: Array<[string, string]> = [
  ["SCOUT_TIKTOK", "TikTok Shop"], ["SCOUT_META", "Meta Ads"], ["SCOUT_FACTORY", "Alibaba/1688"], ["SCOUT_ARBITRAGE", "Arbitraje"],
  ["HUNTER", "Hunter · H10"], ["HEAD_MARKET_INTEL", "Head of Market Intel"], ["JARVIS", "JARVIS"],
];
const DOT: Record<TaskStatus, string> = {
  QUEUED: "bg-ink-2/40", RUNNING: "bg-accent animate-pulse", SUCCEEDED: "bg-good", FAILED: "bg-critical", SKIPPED: "bg-ink-2/30",
};
const MISSION_LABEL: Record<MissionStatus, string> = { QUEUED: "en cola", RUNNING: "trabajando", SUCCEEDED: "completada", PARTIAL: "parcial", FAILED: "fallida" };
const FINISHED: MissionStatus[] = ["SUCCEEDED", "PARTIAL", "FAILED"];

type Action = SwarmEvent | { reset: MissionLive };
const reducer = (s: MissionLive, a: Action) => ("reset" in a ? a.reset : applyEvent(s, a));

/**
 * Compact live view of a swarm mission. `follow` tracks whichever mission runs next (Command Center);
 * otherwise it streams one mission (chat card) until it completes.
 */
export function SwarmLive({ missionId, query, status, events, follow = false }: {
  missionId: string | null; query: string | null; status?: MissionStatus; events?: SwarmEvent[]; follow?: boolean;
}) {
  const [state, dispatch] = useReducer(reducer, null, () => {
    const s = replay(events ?? [], missionId);
    return events?.length ? s : { ...s, status: status ?? s.status };
  });
  const [title, setTitle] = useState(query);
  const [live, setLive] = useState(false);

  useEffect(() => {
    if (!follow && (!missionId || FINISHED.includes(state.status))) return;
    const after = state.lastEventId;
    const url = follow ? `/api/swarm/stream${after ? `?after=${after}` : ""}` : `/api/swarm/stream?mission=${missionId}&after=${after}`;
    const es = new EventSource(url);
    es.onopen = () => setLive(true);
    es.onerror = () => setLive(false);
    es.addEventListener("swarm", (msg) => {
      const e = JSON.parse((msg as MessageEvent<string>).data) as SwarmEvent;
      if (follow && e.type === "mission.started") {
        setTitle(String((e.data.plan as { query?: string } | undefined)?.query ?? ""));
        dispatch({ reset: applyEvent(emptyMission(e.missionId), e) });
        return;
      }
      dispatch(e);
      if (!follow && e.type === "mission.completed") { es.close(); setLive(false); }
    });
    return () => { es.close(); setLive(false); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [missionId, follow]);

  if (!state.missionId) return <p className="text-sm text-ink-2">Sin misiones todavía. Pídele a Jarvis «Investiga el nicho de…».</p>;
  return (
    <div className="flex flex-col gap-2 text-xs" data-testid="swarm-live" data-status={state.status}>
      <div className="flex items-start justify-between gap-2">
        <span className="line-clamp-2 font-medium">«{title}»</span>
        <span className={cn("shrink-0 rounded-full border px-2 py-0.5", FINISHED.includes(state.status) ? "border-line text-ink-2" : "border-accent text-accent-strong")}>
          {MISSION_LABEL[state.status]}{live && !FINISHED.includes(state.status) ? " · en directo" : ""}
        </span>
      </div>
      <ul className="flex flex-col gap-1">
        {ROWS.map(([key, label]) => {
          const a = state.agents[key];
          const st: TaskStatus = a?.status ?? "QUEUED";
          return (
            <li key={key} className="grid grid-cols-[10px_110px_1fr] items-center gap-2" data-agent={key} data-status={st}>
              <span className={cn("size-2 rounded-full", DOT[st])} />
              <span className="truncate">{label}</span>
              <span className="h-1 overflow-hidden rounded bg-line">
                <span className={cn("block h-full transition-all", st === "FAILED" ? "bg-critical" : st === "SUCCEEDED" ? "bg-good" : "bg-accent")} style={{ width: `${Math.round((a?.progress ?? 0) * 100)}%` }} />
              </span>
            </li>
          );
        })}
      </ul>
      {state.headline ? <p className="text-ink-2">{state.headline}</p> : null}
      <Link href={`/sala-de-juntas?mission=${state.missionId}`} className="text-ink-2 hover:underline">Ver en la Sala de Juntas →</Link>
    </div>
  );
}

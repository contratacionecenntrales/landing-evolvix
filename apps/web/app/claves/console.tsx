"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  Check, ChevronDown, CircleCheck, CircleDashed, CircleX, Copy, ExternalLink, Eye, EyeOff, Hand, Loader2, PlayCircle, Plug, Search, Trash2,
} from "lucide-react";
import { removeKeyAction, revealKeyAction, saveKeyAction, testConnectionAction, type TestResult } from "./actions";

export type KeyVar = {
  name: string; secret: boolean; required: boolean; hint: string | null;
  source: "PANEL" | "SERVIDOR" | "NINGUNA"; preview: string | null; updatedAt: string | null; updatedBy: string | null; unreadable: boolean;
};
export type ConnCard = {
  key: string | null; name: string; category: string; unlocks: string | null; signup: string | null; guide: string[];
  testable: boolean; manual: boolean; noProbeReason: string | null;
  state: string; detail: string | null; lastCheckAt: string | null; vars: KeyVar[];
};

type Phase = "idle" | "saving" | "testing";
const when = (d: string | null) => (d ? new Date(d).toLocaleString("es-ES", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Madrid" }) : "—");

const STATUS: Record<string, { label: string; cls: string; Icon: typeof CircleCheck }> = {
  OK: { label: "Conectada", cls: "text-[var(--good-text)] bg-[color-mix(in_oklab,var(--good)_14%,transparent)] border-[color-mix(in_oklab,var(--good)_40%,transparent)]", Icon: CircleCheck },
  FALLA: { label: "Falla", cls: "text-[var(--critical)] bg-[color-mix(in_oklab,var(--critical)_10%,transparent)] border-[color-mix(in_oklab,var(--critical)_40%,transparent)]", Icon: CircleX },
  DIFIERE: { label: "Formato distinto", cls: "text-[var(--warning)] border-[color-mix(in_oklab,var(--warning)_45%,transparent)]", Icon: CircleX },
  CAMBIADA: { label: "Comprobando", cls: "text-[var(--accent-strong)] border-[var(--accent)]", Icon: Loader2 },
  SIN_COMPROBAR: { label: "Sin comprobar", cls: "text-ink-2 border-line-strong", Icon: CircleDashed },
  SIN_CONFIGURAR: { label: "Sin claves", cls: "text-ink-2 border-line", Icon: CircleDashed },
  MANUAL: { label: "Manual", cls: "text-ink-2 border-line-strong", Icon: Hand },
  SIN_PRUEBA: { label: "Sin prueba automática", cls: "text-ink-2 border-line-strong", Icon: CircleDashed },
};
const fromTest = (t: TestResult): string => (t.ok === true ? "OK" : t.ok === false ? "FALLA" : "SIN_CONFIGURAR");

function Pill({ state, busy }: { state: string; busy?: boolean }) {
  const s = busy ? { label: "Probando…", cls: "text-[var(--accent-strong)] border-[var(--accent)]", Icon: Loader2 } : (STATUS[state] ?? STATUS.SIN_COMPROBAR!);
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[12px] font-medium ${s.cls}`} data-testid="conn-state" data-state={busy ? "TESTING" : state}>
      <s.Icon className={`size-3.5 ${busy || state === "CAMBIADA" ? "animate-spin" : ""}`} />{s.label}
    </span>
  );
}

function VarRow({ v, owner, onSaved }: { v: KeyVar; owner: boolean; onSaved: (name: string) => Promise<void> }) {
  const [value, setValue] = useState("");
  const [shown, setShown] = useState<string | null>(null);
  const [visible, setVisible] = useState(false);
  const [phase, setPhase] = useState<Phase>("idle");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const configured = v.source !== "NINGUNA";

  async function toggleView() {
    if (visible) { setVisible(false); return; }
    if (shown === null) {
      const r = await revealKeyAction(v.name);
      if (r.error) { setMsg({ ok: false, text: r.error }); return; }
      setShown(r.value ?? "");
    }
    setVisible(true);
  }
  async function copy() {
    let val = shown;
    if (val === null) { const r = await revealKeyAction(v.name); val = r.value ?? ""; setShown(val); }
    await navigator.clipboard.writeText(val);
    setCopied(true); setTimeout(() => setCopied(false), 1500);
  }
  async function save() {
    if (!value.trim()) return;
    setPhase("saving"); setMsg(null);
    const r = await saveKeyAction(v.name, value);
    if (!r.ok) { setPhase("idle"); setMsg({ ok: false, text: r.message }); return; }
    setShown(value.trim()); setValue(""); setVisible(false);
    setPhase("testing");
    await onSaved(v.name);
    setPhase("idle"); setMsg({ ok: true, text: "Guardada y cifrada" });
  }
  async function remove() {
    setPhase("saving");
    const r = await removeKeyAction(v.name);
    setShown(null); setVisible(false); setPhase("idle"); setMsg({ ok: r.ok, text: r.message });
    await onSaved(v.name);
  }

  const current = visible ? (shown ?? "") : configured ? "•".repeat(Math.min(24, Math.max(10, (shown ?? "").length || 18))) : "";
  return (
    <div className="grid gap-2 py-3 md:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] md:items-start" data-testid="key-row" data-name={v.name} data-source={v.source}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-1.5">
          <code className="font-mono text-[12.5px] font-medium break-all">{v.name}</code>
          {v.required && <span className="rounded border border-line-strong px-1.5 text-[10.5px] uppercase tracking-wide text-ink-2">Obligatoria</span>}
        </div>
        <div className="mt-0.5 text-[11.5px] text-ink-2">
          {v.source === "PANEL" ? "En el panel" : v.source === "SERVIDOR" ? "En el servidor" : "Sin valor"}
          {v.updatedAt ? ` · ${when(v.updatedAt)}${v.updatedBy ? ` · ${v.updatedBy}` : ""}` : ""}
          {v.hint ? <span className="block">{v.hint}</span> : null}
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        {configured && (
          <div className="flex min-w-0 items-center gap-1.5 rounded-md border border-line bg-surface-2 px-2.5 py-1.5" data-testid="key-current">
            <span className={`min-w-0 grow truncate font-mono text-[12.5px] ${visible ? "text-ink" : "tracking-wider text-ink-2"}`} data-testid="key-value">{v.secret || visible ? current : (v.preview ?? current)}</span>
            {owner && (v.secret || !v.preview) && (
              <button type="button" onClick={toggleView} className="rounded p-1 text-ink-2 hover:bg-[var(--hover)] hover:text-ink" aria-label={visible ? "Ocultar" : "Ver"} title={visible ? "Ocultar" : "Ver la clave"} data-testid="key-reveal">
                {visible ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            )}
            {owner && (
              <button type="button" onClick={copy} className="rounded p-1 text-ink-2 hover:bg-[var(--hover)] hover:text-ink" aria-label="Copiar" title="Copiar">
                {copied ? <Check className="size-4 text-[var(--good-text)]" /> : <Copy className="size-4" />}
              </button>
            )}
            {owner && v.source === "PANEL" && (
              <button type="button" onClick={remove} disabled={phase !== "idle"} className="rounded p-1 text-ink-2 hover:bg-[var(--hover)] hover:text-[var(--critical)]" aria-label="Quitar" title="Quitar del panel">
                <Trash2 className="size-4" />
              </button>
            )}
          </div>
        )}
        {owner && (
          <form className="flex min-w-0 items-center gap-2" onSubmit={(e) => { e.preventDefault(); void save(); }}>
            <input value={value} onChange={(e) => setValue(e.target.value)} type={v.secret ? "password" : "text"} autoComplete="off" spellCheck={false} maxLength={4096}
              placeholder={configured ? "Pegar un valor nuevo para cambiarla" : "Pegar valor"} aria-label={`Valor de ${v.name}`} data-testid="key-input"
              className="h-9 min-w-0 grow rounded-md border border-line-strong bg-surface px-2.5 font-mono text-[12.5px] outline-none placeholder:font-sans placeholder:text-ink-2 focus:border-[var(--accent)] focus:ring-2 focus:ring-[color-mix(in_oklab,var(--accent)_25%,transparent)]" />
            <button type="submit" disabled={!value.trim() || phase !== "idle"} data-testid="key-save"
              className="inline-flex h-9 min-w-[7.5rem] items-center justify-center gap-1.5 rounded-md bg-[var(--primary)] px-3 text-[12.5px] font-medium text-[var(--primary-ink)] disabled:opacity-45">
              {phase === "saving" ? <><Loader2 className="size-4 animate-spin" />Guardando…</> : phase === "testing" ? <><Loader2 className="size-4 animate-spin" />Probando…</> : "Guardar"}
            </button>
          </form>
        )}
        {msg && <span className={`text-[11.5px] ${msg.ok ? "text-[var(--good-text)]" : "text-[var(--critical)]"}`} data-testid="key-msg">{msg.text}</span>}
        {v.unreadable && <span className="text-[11.5px] text-[var(--critical)]">No se puede leer: la clave maestra cambió. Vuelve a ponerla.</span>}
      </div>
    </div>
  );
}

function Card({ c, owner, busy, result, onTest }: { c: ConnCard; owner: boolean; busy: boolean; result?: TestResult; onTest: () => Promise<void> }) {
  const [open, setOpen] = useState(c.state !== "OK");
  const [guide, setGuide] = useState(false);
  const state = result ? fromTest(result) : c.state;
  const detail = result ? result.detail : c.detail;
  const set = c.vars.filter((v) => v.source !== "NINGUNA").length;
  const bar = state === "OK" ? "bg-[var(--good)]" : state === "FALLA" || state === "DIFIERE" ? "bg-[var(--critical)]" : state === "MANUAL" ? "bg-ink-2/40" : "bg-line-strong";
  return (
    <article className="relative overflow-hidden rounded-lg border border-line bg-surface shadow-[0_1px_2px_rgba(16,24,40,0.04)]" data-testid="conn-card" data-key={c.key ?? c.name}>
      <span className={`absolute inset-y-0 left-0 w-1 ${busy ? "animate-pulse bg-[var(--accent)]" : bar}`} aria-hidden />
      <header className="flex flex-wrap items-start gap-3 px-5 pt-4 pb-3">
        <div className="grid size-9 shrink-0 place-items-center rounded-md border border-line bg-surface-2"><Plug className="size-4 text-ink-2" /></div>
        <div className="min-w-0 grow">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-[14.5px] font-semibold">{c.name}</h3>
            <Pill state={state} busy={busy} />
          </div>
          <div className="mt-0.5 text-[12px] text-ink-2">{c.category}{c.vars.length ? ` · ${set}/${c.vars.length} variables` : ""}{(result?.latencyMs ?? null) !== null ? ` · ${result!.latencyMs} ms` : ""} · última prueba {when(result?.at ?? c.lastCheckAt)}</div>
        </div>
        <div className="flex items-center gap-1.5">
          {c.testable && (
            <button type="button" onClick={() => void onTest()} disabled={busy} data-testid="conn-test"
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-line-strong bg-surface px-3 text-[12.5px] font-medium hover:bg-surface-2 disabled:opacity-50">
              {busy ? <Loader2 className="size-4 animate-spin" /> : <PlayCircle className="size-4" />}{busy ? "Probando…" : "Probar"}
            </button>
          )}
          {c.vars.length > 0 && (
            <button type="button" onClick={() => setOpen(!open)} className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-[12.5px] text-ink-2 hover:bg-[var(--hover)]" aria-expanded={open} data-testid="conn-toggle">
              Claves<ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
          )}
        </div>
      </header>
      {busy && <div className="mx-5 mb-3 h-1 overflow-hidden rounded-full bg-surface-2"><div className="h-full w-1/3 animate-[evx-load_1.1s_ease-in-out_infinite] rounded-full bg-[var(--accent)]" /></div>}
      <div className="px-5 pb-3 text-[12.5px]">
        {c.unlocks && <p className="text-ink-2">{c.unlocks}</p>}
        {detail && <p className={`mt-1.5 rounded-md px-2.5 py-1.5 ${state === "FALLA" ? "bg-[color-mix(in_oklab,var(--critical)_8%,transparent)] text-[var(--critical)]" : state === "OK" ? "bg-[color-mix(in_oklab,var(--good)_10%,transparent)] text-[var(--good-text)]" : "bg-surface-2 text-ink-2"}`} data-testid="conn-detail">{detail}</p>}
        {!c.testable && c.noProbeReason && c.noProbeReason !== detail && !detail?.startsWith("Sin API") && <p className="mt-1.5 text-ink-2">{c.noProbeReason}</p>}
      </div>
      {open && c.vars.length > 0 && (
        <div className="divide-y divide-line border-t border-line px-5">
          {c.vars.map((v) => <VarRow key={v.name} v={v} owner={owner} onSaved={async () => { if (c.testable) await onTest(); }} />)}
        </div>
      )}
      {(c.guide.length > 0 || c.signup) && (
        <footer className="border-t border-line px-5 py-2.5 text-[12.5px]">
          <button type="button" onClick={() => setGuide(!guide)} className="inline-flex items-center gap-1 text-ink-2 hover:text-ink">
            <ChevronDown className={`size-3.5 transition-transform ${guide ? "rotate-180" : ""}`} />Cómo conseguir las claves
          </button>
          {guide && (
            <div className="mt-2 flex flex-col gap-1.5 text-ink-2">
              <ol className="list-decimal space-y-1 pl-5">{c.guide.map((g) => <li key={g}>{g}</li>)}</ol>
              {c.signup && <a href={c.signup} target="_blank" rel="noreferrer" className="inline-flex w-fit items-center gap-1 text-[var(--accent-strong)] underline">Abrir la web del proveedor<ExternalLink className="size-3.5" /></a>}
            </div>
          )}
        </footer>
      )}
    </article>
  );
}

const FILTERS = [
  { key: "all", label: "Todas" }, { key: "ok", label: "Conectadas" }, { key: "bad", label: "Con problemas" }, { key: "none", label: "Sin claves" },
] as const;

export function KeysConsole({ cards, settings, owner }: { cards: ConnCard[]; settings: ConnCard[]; owner: boolean }) {
  const router = useRouter();
  const [results, setResults] = useState<Record<string, TestResult>>({});
  const [busy, setBusy] = useState<Set<string>>(new Set());
  const [queue, setQueue] = useState<{ done: number; total: number } | null>(null);
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["key"]>("all");
  const [q, setQ] = useState("");
  const [, startTransition] = useTransition();

  const stateOf = (c: ConnCard) => (c.key && results[c.key] ? fromTest(results[c.key]!) : c.state);
  const counts = useMemo(() => {
    const s = cards.map(stateOf);
    return { ok: s.filter((x) => x === "OK").length, bad: s.filter((x) => x === "FALLA" || x === "DIFIERE").length, none: s.filter((x) => x === "SIN_CONFIGURAR").length, total: cards.length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards, results]);

  async function test(key: string) {
    setBusy((b) => new Set(b).add(key));
    const r = await testConnectionAction(key);
    setResults((x) => ({ ...x, [key]: r }));
    setBusy((b) => { const n = new Set(b); n.delete(key); return n; });
    startTransition(() => router.refresh());
  }
  async function testAll() {
    const list = cards.filter((c) => c.testable && c.key && c.vars.some((v) => v.source !== "NINGUNA"));
    setQueue({ done: 0, total: list.length });
    for (const [i, c] of list.entries()) { await test(c.key!); setQueue({ done: i + 1, total: list.length }); }
    setTimeout(() => setQueue(null), 2500);
  }

  const shown = cards.filter((c) => {
    const s = stateOf(c);
    if (filter === "ok" && s !== "OK") return false;
    if (filter === "bad" && s !== "FALLA" && s !== "DIFIERE") return false;
    if (filter === "none" && s !== "SIN_CONFIGURAR") return false;
    const t = q.trim().toLowerCase();
    return !t || c.name.toLowerCase().includes(t) || c.vars.some((v) => v.name.toLowerCase().includes(t));
  });

  return (
    <div className="flex flex-col gap-4" data-testid="keys-panel">
      <div className="grid gap-3 sm:grid-cols-4" data-testid="keys-summary">
        {[
          { label: "Conectadas", n: counts.ok, cls: "text-[var(--good-text)]" },
          { label: "Con problemas", n: counts.bad, cls: counts.bad ? "text-[var(--critical)]" : "" },
          { label: "Sin claves", n: counts.none, cls: "text-ink-2" },
          { label: "Fuentes", n: counts.total, cls: "" },
        ].map((k) => (
          <div key={k.label} className="rounded-lg border border-line bg-surface px-4 py-3">
            <div className="text-[11.5px] uppercase tracking-wide text-ink-2">{k.label}</div>
            <div className={`mt-1 font-mono text-[26px] leading-none font-semibold tabular-nums ${k.cls}`}>{k.n}</div>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface p-2">
        <div className="flex rounded-md bg-surface-2 p-0.5">
          {FILTERS.map((f) => (
            <button key={f.key} type="button" onClick={() => setFilter(f.key)} className={`rounded px-3 py-1.5 text-[12.5px] font-medium ${filter === f.key ? "bg-surface text-ink shadow-sm" : "text-ink-2 hover:text-ink"}`}>{f.label}</button>
          ))}
        </div>
        <label className="relative min-w-[12rem] grow">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-ink-2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar API o variable…" className="h-9 w-full rounded-md border border-line bg-surface pr-3 pl-8 text-[13px] outline-none focus:border-[var(--accent)]" />
        </label>
        <button type="button" onClick={() => void testAll()} disabled={queue !== null && queue.done < queue.total} data-testid="keys-test-all"
          className="inline-flex h-9 items-center gap-1.5 rounded-md bg-[var(--primary)] px-3.5 text-[13px] font-medium text-[var(--primary-ink)] disabled:opacity-60">
          {queue && queue.done < queue.total ? <><Loader2 className="size-4 animate-spin" />Probando {queue.done + 1} de {queue.total}…</> : <><PlayCircle className="size-4" />Probar todas, una a una</>}
        </button>
      </div>
      {queue && (
        <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" data-testid="keys-progress">
          <div className="h-full rounded-full bg-[var(--accent)] transition-all duration-500" style={{ width: `${queue.total ? (queue.done / queue.total) * 100 : 100}%` }} />
        </div>
      )}

      <div className="grid gap-3">
        {shown.map((c) => <Card key={c.key ?? c.name} c={c} owner={owner} busy={Boolean(c.key && busy.has(c.key))} result={c.key ? results[c.key] : undefined} onTest={() => test(c.key!)} />)}
        {shown.length === 0 && <p className="text-[13px] text-ink-2">Ninguna fuente coincide.</p>}
      </div>

      {settings.length > 0 && (
        <section className="flex flex-col gap-3" data-testid="keys-settings">
          <h2 className="mt-2 text-[13px] font-semibold uppercase tracking-wide text-ink-2">Ajustes</h2>
          <div className="grid gap-3">
            {settings.map((c) => <Card key={c.name} c={c} owner={owner} busy={false} onTest={async () => undefined} />)}
          </div>
        </section>
      )}
    </div>
  );
}

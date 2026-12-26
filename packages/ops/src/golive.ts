/**
 * F12 · Puesta en marcha. Two pure assessors over facts the runtime gathers (no I/O here):
 *
 * - `assessPreflight`: can this server run for real? Database reachable and migrated, pgvector, Redis, access
 *   protection, LLM. In LIVE an unprotected web or a missing model blocks; in SANDBOX they are warnings.
 * - `goLivePlan`: the route from an empty server to the first real niche decided, launched and learned from.
 *   Each step is DONE / NEXT / PENDING / BLOCKED with what is missing and where to do it.
 *
 * Only variable NAMES are ever reported, never values.
 */

export const GOLIVE_POLICY = {
  version: "evolvix-golive-2026.12",
  /** Minimum length of the session-signing secret. */
  minSessionSecret: 32,
  /** Minimum length of the access password. */
  minPassword: 12,
  /** Sources that must be READY (with keys) before the first real niche: the minimum to find and price a winner. */
  coreConnections: ["AMAZON_NA", "OPENAI"] as const,
  /** Project names that do not count as real (demo data). */
  demoProject: /sandbox|demo|e2e|prueba/i,
} as const;

export type CheckLevel = "OK" | "WARN" | "BLOCK";
export interface PreflightCheck { key: string; label: string; level: CheckLevel; detail: string; fix?: string }
export interface PreflightResult { mode: "LIVE" | "SANDBOX"; ok: boolean; blocking: number; warnings: number; checks: PreflightCheck[] }

export interface PreflightFacts {
  mode: "LIVE" | "SANDBOX";
  database: { reachable: boolean; error?: string; pendingMigrations: string[]; failedMigrations: string[]; vector: boolean };
  redis: { configured: boolean; reachable: boolean; error?: string };
  access: { passwordLength: number; secretLength: number };
  llm: { model: boolean; credentials: boolean; vendor?: "openai" | "anthropic" };
  embeddings: { configured: boolean };
  publicUrl: string | null;
  /** Demo data in the database (seed): harmless in SANDBOX, it would mix into the calibration in LIVE. */
  demoData: { launches: number };
}

export function assessPreflight(f: PreflightFacts): PreflightResult {
  const live = f.mode === "LIVE";
  const checks: PreflightCheck[] = [];
  const add = (c: PreflightCheck) => checks.push(c);

  if (!f.database.reachable) {
    add({ key: "database", label: "Base de datos", level: "BLOCK", detail: `No responde${f.database.error ? `: ${f.database.error.replace(/\.+$/, "")}` : ""}.`, fix: "Revisa DATABASE_URL y que Postgres esté arrancado." });
  } else {
    add({ key: "database", label: "Base de datos", level: "OK", detail: "Responde." });
    if (f.database.failedMigrations.length) {
      add({ key: "migrations", label: "Migraciones", level: "BLOCK", detail: `Migraciones fallidas: ${f.database.failedMigrations.join(", ")}.`, fix: "Revisa el error en _prisma_migrations y vuelve a aplicar con pnpm db:migrate." });
    } else if (f.database.pendingMigrations.length) {
      add({ key: "migrations", label: "Migraciones", level: "BLOCK", detail: `${f.database.pendingMigrations.length} pendientes (${f.database.pendingMigrations.at(-1)}…).`, fix: "pnpm db:migrate" });
    } else add({ key: "migrations", label: "Migraciones", level: "OK", detail: "Todas aplicadas." });
    add(f.database.vector
      ? { key: "pgvector", label: "pgvector", level: "OK", detail: "Extensión vector instalada." }
      : { key: "pgvector", label: "pgvector", level: "BLOCK", detail: "Falta la extensión vector (memoria de Jarvis).", fix: "Usa la imagen pgvector/pgvector:pg16 o instala la extensión y aplica las migraciones." });
  }

  if (!f.redis.configured) {
    add({ key: "redis", label: "Redis (colas)", level: "WARN", detail: "Sin REDIS_URL: los trabajos corren dentro de la web y no hay tareas programadas (briefing, sincronización, ventas).", fix: "Define REDIS_URL y arranca pnpm worker." });
  } else if (!f.redis.reachable) {
    add({ key: "redis", label: "Redis (colas)", level: "BLOCK", detail: `REDIS_URL definida pero no responde${f.redis.error ? `: ${f.redis.error}` : ""}.`, fix: "Arranca Redis o corrige REDIS_URL." });
  } else add({ key: "redis", label: "Redis (colas)", level: "OK", detail: "Responde: trabajos y tareas programadas en pnpm worker." });

  const passOk = f.access.passwordLength >= GOLIVE_POLICY.minPassword;
  const secretOk = f.access.secretLength >= GOLIVE_POLICY.minSessionSecret;
  if (passOk && secretOk) add({ key: "access", label: "Acceso protegido", level: "OK", detail: "La web pide contraseña (sesión firmada, 12 h)." });
  else {
    const missing = [
      ...(passOk ? [] : [`EVOLVIX_ACCESS_PASSWORD (≥ ${GOLIVE_POLICY.minPassword} caracteres)`]),
      ...(secretOk ? [] : [`EVOLVIX_SESSION_SECRET (≥ ${GOLIVE_POLICY.minSessionSecret} caracteres)`]),
    ];
    add({
      key: "access", label: "Acceso protegido", level: live ? "BLOCK" : "WARN",
      detail: live ? "En LIVE la web no se sirve sin contraseña: tendría datos y acciones de tus cuentas." : "La web está abierta (aceptable solo en local con datos SANDBOX).",
      fix: `Define ${missing.join(" y ")}.`,
    });
  }

  if (live) {
    const claude = f.llm.vendor === "anthropic";
    const llmLabel = `Agentes y Jarvis (${claude ? "Claude" : "OpenAI"})`;
    const llmMissing = [...(f.llm.model ? [] : ["EVOLVIX_LLM_MODEL"]), ...(f.llm.credentials ? [] : [claude ? "ANTHROPIC_API_KEY" : "OPENAI_API_KEY"])];
    add(llmMissing.length
      ? { key: "llm", label: llmLabel, level: "BLOCK", detail: "LIVE sin modelo o sin credenciales: los agentes no pueden trabajar.", fix: `Define ${llmMissing.join(" y ")}.` }
      : { key: "llm", label: llmLabel, level: "OK", detail: "Modelo y credenciales definidos." });
    if (f.demoData.launches > 0) add({ key: "demo-data", label: "Datos de demostración", level: "WARN", detail: `La base de datos tiene ${f.demoData.launches} lanzamientos de demostración: la calibración los mezclaría con los tuyos.`, fix: "Usa una base de datos nueva para LIVE (pnpm db:migrate y pnpm db:seed, que en LIVE solo carga lo esencial)." });
    add(f.embeddings.configured
      ? { key: "embeddings", label: "Memoria semántica (embeddings)", level: "OK", detail: "Embeddings LIVE." }
      : { key: "embeddings", label: "Memoria semántica (embeddings)", level: "WARN", detail: "Sin modelo de embeddings, la memoria de Jarvis usa similitud léxica.", fix: "Define EVOLVIX_EMBEDDING_MODEL (modelo de embeddings de OpenAI, 1024 dimensiones) con la misma OPENAI_API_KEY; después, pnpm db:seed --essentials para re-embeber los criterios." });
    const https = Boolean(f.publicUrl && /^https:\/\//i.test(f.publicUrl));
    add(https
      ? { key: "public-url", label: "URL pública", level: "OK", detail: "HTTPS: la cookie de sesión viaja solo cifrada." }
      : { key: "public-url", label: "URL pública", level: "WARN", detail: f.publicUrl ? "La URL pública no es HTTPS: la contraseña viajaría sin cifrar." : "Sin EVOLVIX_PUBLIC_URL: los avisos no llevan enlaces y la cookie no se marca como segura.", fix: "Sirve la web detrás de HTTPS y define EVOLVIX_PUBLIC_URL=https://…" });
  } else {
    add({ key: "mode", label: "Modo", level: "WARN", detail: "SANDBOX: todo funciona sobre grabaciones, nada es de tus cuentas.", fix: "Cuando tengas las claves, EVOLVIX_MODE=LIVE." });
  }

  const blocking = checks.filter((c) => c.level === "BLOCK").length;
  return { mode: f.mode, ok: blocking === 0, blocking, warnings: checks.filter((c) => c.level === "WARN").length, checks };
}

export type StepState = "DONE" | "NEXT" | "PENDING" | "BLOCKED";
export interface GoLiveStep { key: string; title: string; state: StepState; detail: string; action?: { label: string; href?: string; command?: string } }

export interface GoLiveFacts {
  preflight: PreflightResult;
  connections: { ready: string[]; live: string[] };
  readiness: { verified: number; total: number; mismatches: string[]; checked: number };
  /** First real niche (not demo) with an active Xray, and what happened to it. */
  niche: { id: string; name: string; hasXray: boolean } | null;
  evaluation: { id: string; productName: string; verdict: string } | null;
  agentsRun: number;
  decision: { decision: string } | null;
  launch: { productName: string; marketplace: string; readings: number } | null;
  outcomes: number;
}

/** Route to the first real niche, end to end. The first non-DONE step is NEXT; a step whose prerequisite is not DONE is PENDING. */
export function goLivePlan(f: GoLiveFacts): { steps: GoLiveStep[]; done: number; total: number; next: GoLiveStep | null } {
  const core = GOLIVE_POLICY.coreConnections;
  const coreMissing = core.filter((k) => !f.connections.live.includes(k));
  const raw: Array<Omit<GoLiveStep, "state"> & { done: boolean; blocked?: boolean }> = [
    {
      key: "server", title: "Servidor listo", done: f.preflight.ok, blocked: !f.preflight.ok,
      detail: f.preflight.ok
        ? `Base de datos migrada, ${f.preflight.warnings} aviso(s).`
        : `${f.preflight.blocking} bloqueo(s): ${f.preflight.checks.filter((c) => c.level === "BLOCK").map((c) => c.label).join(", ")}.`,
      action: { label: "Comprobar el servidor", command: "pnpm ops:preflight" },
    },
    {
      key: "live", title: "Modo LIVE con las claves básicas", done: f.preflight.mode === "LIVE" && coreMissing.length === 0,
      detail: f.preflight.mode !== "LIVE" ? "Estás en SANDBOX." : coreMissing.length ? `Faltan claves de: ${coreMissing.join(", ")}.` : `${f.connections.live.length} fuentes con claves en LIVE.`,
      action: { label: "Ver qué falta en Conexiones", href: "/conexiones" },
    },
    {
      key: "readiness", title: "Datos verificados en producción", done: f.readiness.verified > 0 && f.readiness.mismatches.length === 0,
      blocked: f.readiness.mismatches.length > 0,
      detail: f.readiness.mismatches.length
        ? `Difieren: ${f.readiness.mismatches.join(", ")}. Graba una captura y compártela para ajustar el mapeo.`
        : f.readiness.checked ? `${f.readiness.verified}/${f.readiness.total} fuentes verificadas en producción.` : "Aún no se ha comprobado ninguna fuente.",
      action: f.readiness.mismatches.length ? { label: "Grabar captura anonimizada", command: "pnpm ops:readiness --record" } : { label: "Comprobar arranque", href: "/conexiones" },
    },
    {
      key: "niche", title: "Primer nicho real con su Xray", done: Boolean(f.niche?.hasXray),
      detail: f.niche ? (f.niche.hasXray ? `«${f.niche.name}».` : `«${f.niche.name}» aún no tiene Xray activo.`) : "Crea un nicho (sin «demo», «sandbox» ni «prueba» en el nombre) y sube su Xray de Helium 10.",
      action: f.niche ? { label: "Abrir el nicho", href: `/nichos/${f.niche.id}` } : { label: "Nuevo nicho", href: "/nichos" },
    },
    {
      key: "evaluation", title: "Primera evaluación de 12 puntos", done: Boolean(f.evaluation),
      detail: f.evaluation ? `${f.evaluation.productName}: ${f.evaluation.verdict}.` : "Completa el formulario del nicho y evalúa con el Gatekeeper.",
      action: f.evaluation ? { label: "Ver la evaluación", href: `/evaluaciones/${f.evaluation.id}` } : f.niche ? { label: "Evaluar", href: `/nichos/${f.niche.id}` } : undefined,
    },
    {
      key: "agents", title: "Análisis de los agentes o de Jarvis", done: f.agentsRun > 0,
      detail: f.agentsRun ? `${f.agentsRun} ejecución(es) completadas sobre el nicho.` : "Envía la evaluación a los agentes o pídeselo a Jarvis («analiza … y prepárame el escandallo»).",
      action: { label: "Hablar con Jarvis", href: "/jarvis" },
    },
    {
      key: "decision", title: "Tu decisión", done: Boolean(f.decision),
      detail: f.decision ? `Decidido: ${f.decision.decision}.` : "Aprueba, deja en espera o rechaza desde el Command Center.",
      action: { label: "Command Center", href: "/jarvis" },
    },
    {
      key: "launch", title: "Lanzamiento en seguimiento", done: Boolean(f.launch && f.launch.readings > 0),
      detail: f.launch ? (f.launch.readings ? `${f.launch.productName} · ${f.launch.marketplace}: ${f.launch.readings} lectura(s) de ventas.` : `${f.launch.productName} · ${f.launch.marketplace}: aún sin lectura de ventas.`) : "Cuando lances, síguelo en Aprendizaje (Amazon o TikTok Shop).",
      action: { label: "Aprendizaje", href: "/aprendizaje" },
    },
    {
      key: "learning", title: "Primer resultado real registrado", done: f.outcomes > 0,
      detail: f.outcomes ? `${f.outcomes} resultado(s): el sistema ya aprende de tus lanzamientos.` : "Confirma la lectura con tu TACoS: el resultado alimenta la calibración.",
      action: { label: "Aprendizaje", href: "/aprendizaje" },
    },
  ];
  let reachedOpen = false;
  const steps: GoLiveStep[] = raw.map(({ done, blocked, ...s }) => {
    let state: StepState;
    if (done) state = "DONE";
    else if (blocked) state = "BLOCKED";
    else if (!reachedOpen) state = "NEXT";
    else state = "PENDING";
    // A blocked step does not hold the route: the next actionable step stays NEXT (e.g. a TikTok mismatch does not stop the first niche).
    if (!done && !blocked) reachedOpen = true;
    return { ...s, state };
  });
  return { steps, done: steps.filter((s) => s.state === "DONE").length, total: steps.length, next: steps.find((s) => s.state !== "DONE") ?? null };
}

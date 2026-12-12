/**
 * Director de Proyecto · el equipo trabaja para el proyecto 24/7 (policy `evolvix-director-2026.12.1`).
 *
 * The Director never chooses alone:
 * - `teamVerdict` reads what the team said about a product's latest evaluation: Jarvis's proposal, the briefs of the two
 *   Heads (Product & Supply, Growth & Launch) and the six department agents. A REJECT, a NO_GO brief or a NO_GO agent is a
 *   veto: the Director plans the next candidate instead.
 * - `directorOrders` is what the Director commissions each autopilot cycle for its chosen product: a review by Jarvis with
 *   the six agents (every new evaluation and at least every few days) and a swarm mission on its market (the scouts).
 * - `directorTeam` is the roster: every node of the org chart with what it is doing for the project right now.
 *
 * Pure: facts and clock are injected; same facts, same answer.
 */
import { DIRECTOR_POLICY, type DirectorPolicy } from "./director.js";
import type { DeskReport, DeskStatus } from "./launch-desk.js";

export type TeamProposal = "APPROVE" | "REJECT" | "HOLD";
const AGENTS = ["HUNTER", "SOURCING", "CFO", "COMPLIANCE", "LISTING", "MEDIA_BUYER"] as const;
const SCOUTS = ["SCOUT_TIKTOK", "SCOUT_META", "SCOUT_FACTORY", "SCOUT_ARBITRAGE"] as const;
const REVIEW_TEAM = new Set<string>(["JARVIS", "HEAD_PRODUCT_SUPPLY", "HEAD_GROWTH", ...AGENTS]);
const MISSION_TEAM = new Set<string>(["HEAD_MARKET_INTEL", ...SCOUTS]);
const REC_TEXT: Record<string, string> = { GO: "adelante", NO_GO: "no seguir", REVIEW: "revisar", INFO: "informativo" };
const PROPOSAL_TEXT: Record<TeamProposal, string> = { APPROVE: "aprobar", REJECT: "descartar", HOLD: "pedir más datos" };

export interface TeamOpinion {
  /** Jarvis's proposal on this evaluation (null = the team has not reviewed it yet). */
  proposal: { type: TeamProposal; rationale: string | null; at: string } | null;
  briefs: Array<{ managerKey: string; recommendation: string; headline: string }>;
  /** The department agents' latest report on this evaluation. */
  agents: Array<{ agent: string; recommendation: string | null; summary: string | null }>;
}

export interface TeamVerdict { reviewed: boolean; vetoed: boolean; reasons: string[]; proposal: TeamProposal | null }

/** Did the team review this evaluation, and does anyone veto it? */
export function teamVerdict(o: TeamOpinion): TeamVerdict {
  const reasons: string[] = [];
  if (o.proposal?.type === "REJECT") reasons.push(`Jarvis propone descartar${o.proposal.rationale ? `: ${trim(o.proposal.rationale)}` : "."}`);
  for (const b of o.briefs) if (b.recommendation === "NO_GO") reasons.push(`${b.managerKey === "HEAD_GROWTH" ? "Head of Growth & Launch" : "Head of Product & Supply Chain"}: ${trim(b.headline)}`);
  for (const a of o.agents) if (a.recommendation === "NO_GO") reasons.push(`Agente ${a.agent}: ${trim(a.summary ?? "no seguir")}`);
  return { reviewed: o.proposal !== null, vetoed: reasons.length > 0, reasons, proposal: o.proposal?.type ?? null };
}

export interface DirectorOrderFacts {
  now: string;
  mode: "LIVE" | "SANDBOX";
  /** The product of the Director's latest plan (null = nothing to work on). */
  chosen: { productId: string; evaluationId: string; name: string; category: string } | null;
  /** When the team last reviewed the chosen product's latest evaluation (Jarvis turn with a proposal); null = never. */
  lastReviewAt: string | null;
  /** When the scouts last ran a mission ordered by the Director (any product); null = never. */
  lastMissionAt: string | null;
}

export interface DirectorOrders {
  review: { productId: string; evaluationId: string; name: string; reason: string } | null;
  mission: { query: string; reason: string } | null;
  notes: string[];
}

const HOUR = 3_600_000;
const trim = (s: string, n = 160) => { const t = s.replace(/\s+/g, " ").trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

/** The research question the scouts get for the chosen product (LIVE: the product itself; SANDBOX: only recorded niches answer). */
export function directorMissionQuery(chosen: { name: string; category: string }, mode: "LIVE" | "SANDBOX", policy: DirectorPolicy = DIRECTOR_POLICY): string | null {
  if (mode === "LIVE") return `Investiga ${chosen.name} en USA y Europa`;
  const top = chosen.category.split(/[>›/]/)[0]!.trim();
  return policy.team.sandboxMissionByCategory[top] ?? null;
}

/** What the Director commissions this cycle for its product. Nothing is decided here: the autopilot runs the orders within its caps. */
export function directorOrders(f: DirectorOrderFacts, policy: DirectorPolicy = DIRECTOR_POLICY): DirectorOrders {
  const notes: string[] = [];
  if (!f.chosen) return { review: null, mission: null, notes: ["Director: sin producto elegido, no encarga trabajo."] };
  const now = new Date(f.now).getTime();
  const c = f.chosen;
  let review: DirectorOrders["review"] = null;
  if (!f.lastReviewAt) review = { productId: c.productId, evaluationId: c.evaluationId, name: c.name, reason: "Encargo del Director: el equipo completo (Jarvis, los 2 Heads y los 6 agentes) aún no ha revisado su última evaluación." };
  else if (now - new Date(f.lastReviewAt).getTime() >= policy.team.reviewEveryDays * 24 * HOUR) review = { productId: c.productId, evaluationId: c.evaluationId, name: c.name, reason: `Encargo del Director: última revisión del equipo hace más de ${policy.team.reviewEveryDays} días.` };
  else notes.push(`Director: el equipo revisó «${c.name}» el ${f.lastReviewAt.slice(0, 10)}; la próxima, en ${policy.team.reviewEveryDays} días o con una evaluación nueva.`);

  let mission: DirectorOrders["mission"] = null;
  const query = directorMissionQuery(c, f.mode, policy);
  const due = !f.lastMissionAt || now - new Date(f.lastMissionAt).getTime() >= policy.team.missionEveryHours * HOUR;
  if (!query) notes.push(`Director: sin misión de los scouts para la categoría «${c.category}» en SANDBOX (solo responden los nichos grabados).`);
  else if (!due) notes.push(`Director: los scouts vigilan el mercado de su producto cada ${policy.team.missionEveryHours} h (la última, ${f.lastMissionAt}).`);
  else mission = { query, reason: `Encargo del Director: los scouts vigilan el mercado de «${c.name}» (TikTok, Meta, fábricas y arbitraje) cada ${policy.team.missionEveryHours} h.` };
  return { review, mission, notes };
}

// ─────────────────────────────── the roster ───────────────────────────────

export type TeamStatus = "HECHO" | "EN_CURSO" | "ENCARGADO" | "VETA" | "FALLO" | "VIGILA" | "EN_ESPERA";

export interface TeamMember {
  key: string;
  name: string;
  level: number;
  department: string;
  reportsTo: string | null;
  status: TeamStatus;
  /** What it says about the project (recommendation, proposal, gate…). */
  verdict: string | null;
  note: string;
  at: string | null;
  href: string | null;
}

export interface TeamFacts {
  now: string;
  org: Array<{ key: string; name: string; level: number; department: string; reportsTo: string | null }>;
  product: { productId: string; name: string; evaluationId: string } | null;
  /** Latest run of each department agent on the chosen product's latest evaluation. */
  agentRuns: Array<{ agent: string; runId: string; status: string; recommendation: string | null; summary: string | null; at: string }>;
  /** The latest Jarvis turn with a proposal on that evaluation (and the Heads' briefs in it). */
  jarvis: { runId: string; at: string; proposal: TeamProposal; rationale: string | null; briefs: Array<{ managerKey: string; recommendation: string; headline: string }> } | null;
  /** The latest mission the Director ordered (its scouts' tasks and how many opportunities the Head found). */
  mission: { missionId: string; at: string; status: string; tasks: Array<{ agentKey: string; status: string; message: string | null }>; opportunities: number } | null;
  /** Today's Top 5 on the product: picked, or the first gate it fails (null = clears all); null = not computed today. */
  top5: { date: string; picked: boolean; gate: string | null } | null;
  brand: { codename: string; status: string } | null;
  openImprovements: number;
  /** Active market and competitor alerts of the product. */
  productAlerts: number;
  /** The Director's latest plan. */
  plan: { status: string; at: string } | null;
  orders: DirectorOrders;
  /** The launch desk of the Director's latest plan (import & customs, brand & legal, tax, sectors); null = no plan yet. */
  desk?: Pick<DeskReport, "departments" | "specialists"> | null;
  /** The creative studio (Head of Marketing + Head of Design) on the chosen product. */
  /** Agente de Contacto con Proveedores on the chosen product (threads by status). */
  outreach?: { shortlisted: number; sent: number; replied: number; quoted: number; at: string | null } | null;
  studio?: { departments: Array<{ headKey: string; name: string; status: "OK" | "ATENCION"; agents: Array<{ key: string; status: "OK" | "ATENCION"; summary: string }> }> } | null;
}

export interface TeamRoster { members: TeamMember[]; verdict: TeamVerdict; summary: string; working: number }

/** Every node of the org chart with its contribution to the project, as of `now`. */
export function directorTeam(f: TeamFacts): TeamRoster {
  const verdict = teamVerdict({
    proposal: f.jarvis ? { type: f.jarvis.proposal, rationale: f.jarvis.rationale, at: f.jarvis.at } : null,
    briefs: f.jarvis?.briefs ?? [],
    agents: f.agentRuns.filter((r) => r.status === "SUCCEEDED").map((r) => ({ agent: r.agent, recommendation: r.recommendation, summary: r.summary })),
  });
  const reviewOrdered = Boolean(f.orders.review);
  const missionOrdered = Boolean(f.orders.mission);
  const evalHref = f.product ? `/evaluaciones/${f.product.evaluationId}` : null;
  const runOf = new Map(f.agentRuns.map((r) => [r.agent, r]));
  const taskOf = new Map((f.mission?.tasks ?? []).map((t) => [t.agentKey, t]));
  const missionHref = f.mission ? `/sala-de-juntas?mission=${f.mission.missionId}` : null;

  const deskAgents = new Map((f.desk?.departments ?? []).flatMap((d) => d.agents.map((a) => [a.key, a] as const)));
  const deskHeads = new Map((f.desk?.departments ?? []).map((d) => [d.headKey, d] as const));
  const DESK_STATUS: Record<DeskStatus, TeamStatus> = { OK: "HECHO", ATENCION: "HECHO", BLOQUEA: "VETA" };
  const DESK_VERDICT: Record<DeskStatus, string> = { OK: "en orden", ATENCION: "a vigilar", BLOQUEA: "bloquea" };
  const deskMember = (base: Omit<TeamMember, "status" | "verdict" | "note" | "at" | "href">, a: { status: DeskStatus; summary: string }): TeamMember =>
    ({ ...base, status: DESK_STATUS[a.status], verdict: DESK_VERDICT[a.status], note: trim(a.summary, 200), at: f.plan?.at ?? null, href: "/director#mesa" });

  const studioAgents = new Map((f.studio?.departments ?? []).flatMap((d) => d.agents.map((a) => [a.key, a] as const)));
  const studioHeads = new Map((f.studio?.departments ?? []).map((d) => [d.headKey, d] as const));
  const studioMember = (base: Omit<TeamMember, "status" | "verdict" | "note" | "at" | "href">, a: { status: "OK" | "ATENCION"; summary: string }): TeamMember =>
    ({ ...base, status: "HECHO", verdict: DESK_VERDICT[a.status], note: trim(a.summary, 200), at: f.plan?.at ?? null, href: "/director/estudio" });

  const orgMembers = f.org.map((n): TeamMember => {
    const base = { key: n.key, name: n.name, level: n.level, department: n.department, reportsTo: n.reportsTo };
    const idle = (note: string): TeamMember => ({ ...base, status: REVIEW_TEAM.has(n.key) && reviewOrdered ? "ENCARGADO" : MISSION_TEAM.has(n.key) && missionOrdered ? "ENCARGADO" : "EN_ESPERA", verdict: null, note: REVIEW_TEAM.has(n.key) && reviewOrdered ? "Revisión encargada por el Director para este ciclo." : MISSION_TEAM.has(n.key) && missionOrdered ? "Misión encargada por el Director para este ciclo." : note, at: null, href: null });
    if (!f.product) return { ...base, status: "EN_ESPERA", verdict: null, note: "Sin producto elegido: sigue con su trabajo habitual del piloto automático.", at: null, href: null };

    const studioAgent = studioAgents.get(n.key);
    if (studioAgent) return studioMember(base, studioAgent);
    const studioHead = studioHeads.get(n.key);
    if (studioHead) return studioMember(base, { status: studioHead.status, summary: `${studioHead.name}: ${studioHead.agents.length} agente(s) preparan el lanzamiento${studioHead.status === "ATENCION" ? " (con puntos a vigilar)" : ""}.` });
    if (["HEAD_MARKETING", "HEAD_DESIGN", "BRAND_STRATEGIST", "COPYWRITER", "CREATOR_MANAGER", "BRAND_DESIGNER", "LISTING_DESIGNER", "PACKAGING_DESIGNER"].includes(n.key)) {
      return { ...base, status: "EN_ESPERA", verdict: null, note: "Prepara la marca y el lanzamiento sobre el plan del Director: aún no hay un plan calculado.", at: null, href: "/director/estudio" };
    }
    if (n.key === "SUPPLIER_OUTREACH") {
      const o = f.outreach;
      if (!o || !o.shortlisted) return { ...base, status: "EN_ESPERA", verdict: null, note: "Escribe cada ciclo a las fábricas del radar que fabrican el producto del Director: aún no hay ninguna seleccionada.", at: null, href: "/proveedores" };
      return { ...base, status: "HECHO", verdict: o.quoted ? `${o.quoted} cotización(es)` : null, at: o.at, href: "/proveedores",
        note: `${o.shortlisted} fábrica(s) seleccionada(s) · ${o.sent} contactada(s) · ${o.replied} respuesta(s) · ${o.quoted} cotización(es).` };
    }
    const deskAgent = deskAgents.get(n.key);
    if (deskAgent) return deskMember(base, deskAgent);
    const deskHead = deskHeads.get(n.key);
    if (deskHead) {
      const att = deskHead.agents.filter((a) => a.status !== "OK").length;
      return deskMember(base, { status: deskHead.status, summary: `${deskHead.name}: ${deskHead.agents.length} agente(s) en el plan${att ? `, ${att} con puntos a vigilar o bloqueos` : ", todo en orden"}.` });
    }
    if (["HEAD_IMPORT", "HEAD_LEGAL", "HEAD_TAX", "HEAD_SECTORS", "TARIFF_AGENT", "CUSTOMS_AGENT", "PURCHASING_AGENT", "TRADEMARK_AGENT", "TAX_AGENT"].includes(n.key)) {
      return { ...base, status: "EN_ESPERA", verdict: null, note: "Trabaja sobre el plan del Director: aún no hay un plan calculado.", at: null, href: "/director" };
    }
    if (n.key === "PROJECT_DIRECTOR") {
      return { ...base, status: "EN_CURSO", verdict: f.plan?.status ?? null, at: f.plan?.at ?? null, href: "/director",
        note: `Coordina al equipo para «${f.product.name}»${reviewOrdered ? " · encarga la revisión completa" : ""}${missionOrdered ? " · encarga una misión a los scouts" : ""}.` };
    }
    if (n.key === "JARVIS") {
      if (!f.jarvis) return idle("Aún no ha revisado la última evaluación.");
      return { ...base, status: f.jarvis.proposal === "REJECT" ? "VETA" : "HECHO", verdict: PROPOSAL_TEXT[f.jarvis.proposal], at: f.jarvis.at, href: `/jarvis?run=${f.jarvis.runId}`,
        note: trim(f.jarvis.rationale ?? `Propone ${PROPOSAL_TEXT[f.jarvis.proposal]}.`) };
    }
    if (n.key === "HEAD_PRODUCT_SUPPLY" || n.key === "HEAD_GROWTH") {
      const b = f.jarvis?.briefs.find((x) => x.managerKey === n.key);
      if (!b) return idle("Sin brief de la última evaluación.");
      return { ...base, status: b.recommendation === "NO_GO" ? "VETA" : "HECHO", verdict: REC_TEXT[b.recommendation] ?? b.recommendation, at: f.jarvis!.at, href: evalHref, note: trim(b.headline) };
    }
    if ((AGENTS as readonly string[]).includes(n.key)) {
      const r = runOf.get(n.key);
      if (!r) return idle("Sin informe de la última evaluación.");
      const status: TeamStatus = r.status === "SUCCEEDED" ? (r.recommendation === "NO_GO" ? "VETA" : "HECHO") : r.status === "FAILED" ? "FALLO" : "EN_CURSO";
      return { ...base, status, verdict: r.recommendation ? REC_TEXT[r.recommendation] ?? r.recommendation : null, at: r.at, href: `/agentes/${r.runId}`,
        note: trim(r.summary ?? (status === "FALLO" ? "La ejecución falló: se repite en la próxima revisión." : "Trabajando.")) };
    }
    if ((SCOUTS as readonly string[]).includes(n.key)) {
      const t = taskOf.get(n.key);
      if (!t) return idle("Sin misión sobre el mercado del producto todavía.");
      const status: TeamStatus = t.status === "SUCCEEDED" ? "HECHO" : t.status === "FAILED" ? "FALLO" : t.status === "SKIPPED" ? "EN_ESPERA" : "EN_CURSO";
      return { ...base, status, verdict: null, at: f.mission!.at, href: missionHref, note: trim(t.message ?? "Investigando el mercado.") };
    }
    if (n.key === "HEAD_MARKET_INTEL") {
      if (!f.mission) return idle("Sin misión sobre el mercado del producto todavía.");
      const done = ["SUCCEEDED", "PARTIAL"].includes(f.mission.status);
      return { ...base, status: done ? "HECHO" : f.mission.status === "FAILED" ? "FALLO" : "EN_CURSO", verdict: done ? `${f.mission.opportunities} oportunidad(es)` : null, at: f.mission.at, href: missionHref,
        note: done ? `Consolidó lo que trajeron los scouts: ${f.mission.opportunities} oportunidad(es) en el mercado del producto.` : "Esperando a los scouts." };
    }
    if (n.key === "WINNERS_ANALYST") {
      if (!f.top5) return { ...base, status: "EN_ESPERA", verdict: null, at: null, href: "/ganadores", note: "El Top 5 de hoy aún no está calculado (primer ciclo desde las 06:00)." };
      return { ...base, status: f.top5.gate === null ? "HECHO" : "VIGILA", verdict: f.top5.picked ? "en el Top 5" : f.top5.gate === null ? "supera los filtros" : "no lo supera", at: null, href: "/ganadores",
        note: f.top5.gate === null ? `Supera todos los filtros del Top 5 (${f.top5.date}).` : `Primer filtro que falla hoy: «${f.top5.gate}».` };
    }
    if (n.key === "BRAND_ARCHITECT") {
      return { ...base, status: "VIGILA", verdict: f.brand ? f.brand.codename : null, at: null, href: "/ganadores",
        note: f.brand ? `En la marca ${f.brand.codename} (${f.brand.status === "PROPUESTA" ? "propuesta" : "en observación"}).` : "Aún sin marca: hace falta otro producto validado del mismo sub-nicho." };
    }
    if (n.key === "PLATFORM_AUDITOR") return { ...base, status: "VIGILA", verdict: null, at: null, href: "/mejora-continua", note: `Audita la plataforma cada 15 min: ${f.openImprovements} mejora(s) abierta(s).` };
    if (n.key === "COMPETITION_WATCH") return { ...base, status: "VIGILA", verdict: f.productAlerts ? `${f.productAlerts} alerta(s)` : null, at: null, href: "/alertas", note: f.productAlerts ? `${f.productAlerts} alerta(s) activas del producto (precio, Amazon Retail, competidores).` : "Sin alertas activas del producto: sincroniza cada 6 h y vigila la competencia." };
    if (n.key === "HEAD_PLATFORM") return { ...base, status: "VIGILA", verdict: null, at: null, href: "/ganadores", note: "Resultados y salud de la plataforma: Top 5, marcas, auditoría y competencia, día y noche." };
    return idle("Sin tarea para este proyecto.");
  });
  // the specialists the Head of Sectors created for this pipeline (one per sector)
  const specialists = f.product ? (f.desk?.specialists ?? []).map((sp): TeamMember => {
    const a = deskAgents.get(sp.key);
    const base = { key: sp.key, name: `Especialista de ${sp.sector}`, level: 1, department: "SECTORS", reportsTo: "HEAD_SECTORS" };
    return a ? deskMember(base, a) : { ...base, status: "VIGILA", verdict: null, note: `Vigila ${sp.products} producto(s) del sector.`, at: null, href: "/director#mesa" };
  }) : [];
  const members = [...orgMembers, ...specialists];

  const working = members.filter((m) => m.status !== "EN_ESPERA").length;
  const summary = !f.product ? "Sin producto elegido: el equipo sigue investigando con el piloto automático."
    : verdict.vetoed ? `El equipo veta «${f.product.name}»: ${verdict.reasons[0]}`
    : verdict.reviewed ? `El equipo revisó «${f.product.name}»: Jarvis propone ${PROPOSAL_TEXT[verdict.proposal!]}; ${working} de ${members.length} trabajan en el proyecto.`
    : `El equipo aún no ha revisado «${f.product.name}»${reviewOrdered ? ": revisión encargada" : ""}; ${working} de ${members.length} trabajan en el proyecto.`;
  return { members, verdict, summary, working };
}

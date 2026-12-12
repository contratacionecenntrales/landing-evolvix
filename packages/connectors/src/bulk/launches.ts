import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { launchOutcomeSchema, type LaunchOutcome } from "@evolvix/gatekeeper";
import { parseCsv } from "../csv.js";
import { detectNumberLocale, normalizeHeader, parseBoolean, parseNumber, type NumberLocale } from "../values.js";

/**
 * Launch results file (F10·E2 · aprendizaje): one row per launched product × marketplace with what really
 * happened. The product is named by its pipeline id (or exact name); the caller resolves it. Rates take a
 * fraction (0.18) or a percentage with % (18 %), US or EU numbers. Nothing is defaulted: the row is
 * validated by the Gatekeeper's `launchOutcomeSchema` and errors are reported per row.
 */
type Kind = "num" | "pct" | "int" | "text" | "bool";
interface Col { key: string; kind: Kind; aliases: string[]; label: string; required?: boolean }

export const LAUNCH_COLUMNS: readonly Col[] = [
  { key: "product", kind: "text", aliases: ["product_id", "producto", "producto_id", "id"], label: "Producto del pipeline (id o nombre exacto)", required: true },
  { key: "marketplace", kind: "text", aliases: [], label: "Marketplace (AMAZON_US, TIKTOK_UK…)", required: true },
  { key: "launched_at", kind: "text", aliases: ["fecha_lanzamiento", "lanzamiento"], label: "Fecha de lanzamiento (AAAA-MM-DD)", required: true },
  { key: "observed_days", kind: "int", aliases: ["dias_observados"], label: "Días de ventas que cubren las cifras", required: true },
  { key: "units_sold", kind: "num", aliases: ["unidades_vendidas"], label: "Unidades vendidas en esos días", required: true },
  { key: "avg_price", kind: "num", aliases: ["precio_medio"], label: "Precio medio real (IVA incl. en EU/UK)", required: true },
  { key: "net_margin", kind: "pct", aliases: ["margen_neto"], label: "Margen neto real antes de publicidad", required: true },
  { key: "tacos", kind: "pct", aliases: ["publicidad_sobre_ventas"], label: "TACoS: publicidad / ingresos sin IVA", required: true },
  { key: "roi", kind: "pct", aliases: [], label: "ROI real (beneficio / coste aterrizado)" },
  { key: "acos", kind: "pct", aliases: [], label: "ACOS real de las campañas" },
  { key: "rating", kind: "num", aliases: ["valoracion"], label: "Valoración media (1-5)" },
  { key: "return_rate", kind: "pct", aliases: ["tasa_devolucion", "devoluciones"], label: "Tasa de devolución real" },
  { key: "landed_cost", kind: "num", aliases: ["coste_aterrizado"], label: "Coste aterrizado real por unidad" },
  { key: "discontinued", kind: "bool", aliases: ["discontinuado"], label: "Discontinuado (sí/no)" },
];

export interface LaunchRow { row: number; product: string; outcome: LaunchOutcome }
export interface LaunchParseError { row: number; product: string | null; message: string }
export interface LaunchParseResult { rows: LaunchRow[]; errors: LaunchParseError[]; locale: NumberLocale; unknownColumns: string[]; missingColumns: string[] }

function rate(raw: string, locale: NumberLocale): number | null {
  const v = parseNumber(raw, locale);
  return v === null ? null : raw.includes("%") ? v / 100 : v;
}

export function parseLaunchOutcomes(text: string): LaunchParseResult {
  const table = parseCsv(text);
  const index = new Map<string, number>();
  const byHeader = new Map<string, Col>();
  for (const c of LAUNCH_COLUMNS) for (const h of [c.key, ...c.aliases]) byHeader.set(normalizeHeader(h), c);
  const unknownColumns: string[] = [];
  table.headers.forEach((h, i) => {
    const col = byHeader.get(normalizeHeader(h));
    if (col && !index.has(col.key)) index.set(col.key, i);
    else if (!col && h.trim()) unknownColumns.push(h);
  });
  const missingColumns = LAUNCH_COLUMNS.filter((c) => c.required && !index.has(c.key)).map((c) => c.key);
  const numeric = table.rows.flatMap((r) => LAUNCH_COLUMNS.filter((c) => c.kind !== "text" && c.kind !== "bool" && index.has(c.key)).map((c) => r[index.get(c.key)!] ?? ""));
  const locale = detectNumberLocale(numeric, table.delimiter);
  if (missingColumns.length) return { rows: [], errors: [{ row: 1, product: null, message: `Faltan columnas obligatorias: ${missingColumns.join(", ")}.` }], locale, unknownColumns, missingColumns };

  const rows: LaunchRow[] = [];
  const errors: LaunchParseError[] = [];
  const seen = new Map<string, number>();
  table.rows.forEach((r, i) => {
    const row = i + 2;
    if (r.every((c) => !c.trim())) return;
    const cells: Record<string, number | string | boolean | null> = {};
    const problems: string[] = [];
    for (const col of LAUNCH_COLUMNS) {
      const at = index.get(col.key);
      const raw = at === undefined ? "" : (r[at] ?? "").trim();
      try {
        cells[col.key] = col.kind === "text" ? (raw || null) : col.kind === "bool" ? (raw ? parseBoolean(raw) : null) : col.kind === "pct" ? rate(raw, locale) : parseNumber(raw, locale);
      } catch {
        problems.push(`«${col.key}» no es un valor válido (${raw})`);
        continue;
      }
      if (raw && cells[col.key] === null) problems.push(`«${col.key}» no es un valor válido (${raw})`);
      if (col.required && (cells[col.key] === null || cells[col.key] === undefined) && !problems.some((p) => p.includes(`«${col.key}»`))) problems.push(`falta «${col.key}»`);
    }
    const product = typeof cells.product === "string" ? cells.product : null;
    if (problems.length) { errors.push({ row, product, message: problems.join("; ") }); return; }
    const launched = String(cells.launched_at);
    if (!/^\d{4}-\d{2}-\d{2}/.test(launched) || Number.isNaN(Date.parse(launched))) { errors.push({ row, product, message: `«launched_at» debe ser AAAA-MM-DD (${launched})` }); return; }
    const candidate = {
      marketplace: String(cells.marketplace).toUpperCase(),
      launchedAt: new Date(launched).toISOString(),
      observedDays: cells.observed_days, unitsSold: cells.units_sold, avgSellingPrice: cells.avg_price,
      netMargin: cells.net_margin, tacos: cells.tacos,
      ...(cells.roi !== null ? { roi: cells.roi } : {}),
      ...(cells.acos !== null ? { acos: cells.acos } : {}),
      ...(cells.rating !== null ? { rating: cells.rating } : {}),
      ...(cells.return_rate !== null ? { returnRate: cells.return_rate } : {}),
      ...(cells.landed_cost !== null ? { landedCostPerUnit: cells.landed_cost } : {}),
      ...(cells.discontinued !== null ? { discontinued: cells.discontinued } : {}),
    };
    const parsed = launchOutcomeSchema.safeParse(candidate);
    if (!parsed.success) { errors.push({ row, product, message: parsed.error.issues.map((x) => `${x.path.join(".")}: ${x.message}`).join("; ") }); return; }
    const key = `${product}|${parsed.data.marketplace}`;
    if (seen.has(key)) { errors.push({ row, product, message: `Repetido: el mismo producto y marketplace ya está en la fila ${seen.get(key)}.` }); return; }
    seen.set(key, row);
    rows.push({ row, product: product!, outcome: parsed.data });
  });
  return { rows, errors, locale, unknownColumns, missingColumns };
}

/** CSV with the header and the given rows (template download and fixture builder). */
export function launchOutcomesToCsv(rows: ReadonlyArray<{ product: string; outcome: LaunchOutcome }>): string {
  const header = LAUNCH_COLUMNS.map((c) => c.key).join(",");
  const cell = (v: unknown) => (v === undefined || v === null ? "" : typeof v === "boolean" ? (v ? "true" : "false") : String(v));
  const lines = rows.map(({ product, outcome: o }) => [
    product, o.marketplace, o.launchedAt.slice(0, 10), o.observedDays, o.unitsSold, o.avgSellingPrice, o.netMargin, o.tacos,
    o.roi, o.acos, o.rating, o.returnRate, o.landedCostPerUnit, o.discontinued,
  ].map(cell).join(","));
  return [header, ...lines].join("\n") + "\n";
}

/** SANDBOX fixtures of the learning loop: the bulk batch and its demonstration launches (CLI/seed; the web reads them by path). */
export function readSandboxLaunchFixtures(): { bulk: string; launches: string } {
  const at = (p: string) => readFileSync(fileURLToPath(new URL(`../../fixtures/${p}`, import.meta.url)), "utf8");
  return { bulk: at("bulk/candidatos-sandbox.csv"), launches: at("launches/lanzamientos-sandbox.csv") };
}

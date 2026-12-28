import { createHash } from "node:crypto";
import { parseCsv } from "../csv.js";
import { detectNumberLocale, normalizeHeader, parseBoolean, parseNumber, parsePercent, type NumberLocale } from "../values.js";
import { ASIN_RE, REPORT_SPECS, type FieldSpec, type Helium10Report, type ReportSpec } from "./reports.js";

export type CellValue = string | number | boolean | null;

export interface ParsedRow {
  /** 1-based line in the source file (header = line 1). */
  line: number;
  raw: Record<string, string>;
  data: Record<string, CellValue>;
  /** Cerebro only: organic rank per competitor ASIN column. */
  asinRanks?: Record<string, number>;
}

export interface RejectedRow {
  line: number;
  raw: Record<string, string>;
  errors: string[];
}

export interface DetectionResult {
  report: Helium10Report | null;
  /** Score per report (sum of matched signature weights + required-field coverage). */
  scores: Record<Helium10Report, number>;
}

export interface ParseResult {
  report: Helium10Report;
  fileName: string;
  fileSha256: string;
  format: "CSV" | "JSON";
  numberLocale: NumberLocale;
  detection: DetectionResult;
  /** Source header → normalised field key. */
  headerMap: Record<string, string>;
  unmappedHeaders: string[];
  rows: ParsedRow[];
  rejected: RejectedRow[];
  warnings: string[];
}

export class Helium10ParseError extends Error {
  constructor(message: string, public readonly detection?: DetectionResult) {
    super(message);
    this.name = "Helium10ParseError";
  }
}

export interface ParseOptions {
  fileName: string;
  /** Slot the user dropped the file into. If detection disagrees, parsing fails loudly. */
  expected?: Helium10Report;
}

/** Score headers against every report signature. */
export function detectReport(headers: readonly string[]): DetectionResult {
  const normalized = new Set(headers.map(normalizeHeader));
  const asinColumns = headers.filter((h) => ASIN_RE.test(h.trim())).length;
  const scores = {} as Record<Helium10Report, number>;
  for (const spec of Object.values(REPORT_SPECS)) {
    let s = 0;
    for (const [h, w] of spec.signature) if (normalized.has(h)) s += w;
    const required = spec.fields.filter((fs) => fs.required);
    const covered = required.filter((fs) => fs.aliases.some((a) => normalized.has(a))).length;
    // Missing required fields make a report implausible.
    s = covered === required.length ? s + 1 : s * (covered / required.length) - 2;
    if (spec.asinRankColumns && asinColumns > 0) s += 3;
    scores[spec.report] = Math.round(s * 100) / 100;
  }
  const ranked = (Object.entries(scores) as Array<[Helium10Report, number]>).sort((a, b) => b[1] - a[1]);
  const [best, second] = ranked;
  const report = best && best[1] >= 2 && (!second || best[1] > second[1]) ? best[0] : null;
  return { report, scores };
}

/** Parse a Helium 10 export (CSV, or JSON array of objects). */
export function parseHelium10(content: string, options: ParseOptions): ParseResult {
  const fileSha256 = createHash("sha256").update(content).digest("hex");
  const { headers, records, format, delimiter } = readTable(content, options.fileName);
  if (headers.length === 0) throw new Helium10ParseError(`${options.fileName}: el archivo está vacío.`);

  const detection = detectReport(headers);
  const report = resolveReport(detection, options);
  const spec = REPORT_SPECS[report];

  const { headerMap, unmapped, missingRequired } = mapHeaders(headers, spec);
  if (missingRequired.length > 0) {
    throw new Helium10ParseError(
      `${options.fileName}: faltan columnas obligatorias de ${spec.label}: ${missingRequired.join(", ")}.`, detection,
    );
  }
  const asinHeaders = spec.asinRankColumns ? headers.filter((h) => ASIN_RE.test(h.trim())) : [];
  const unmappedHeaders = unmapped.filter((h) => !asinHeaders.includes(h));

  const numberLocale = format === "JSON" ? "US" : detectNumberLocale(records.flat(), delimiter);
  const rows: ParsedRow[] = [];
  const rejected: RejectedRow[] = [];
  const warnings: string[] = [];
  records.forEach((record, i) => {
    const line = i + 2;
    const raw: Record<string, string> = {};
    headers.forEach((h, j) => { raw[h] = record[j] ?? ""; });
    const data: Record<string, CellValue> = {};
    const errors: string[] = [];
    for (const field of spec.fields) {
      const header = Object.keys(headerMap).find((h) => headerMap[h] === field.key);
      const cell = header === undefined ? "" : raw[header]!;
      try {
        const value = convert(cell, field, numberLocale);
        if (value === null && field.required) errors.push(`${field.key} vacío`);
        data[field.key] = value;
      } catch (e) {
        errors.push(`${field.key}: ${(e as Error).message}`);
      }
    }
    if (typeof data.asin === "string") {
      data.asin = data.asin.toUpperCase();
      if (!ASIN_RE.test(data.asin) && !/^[0-9]{10}$/.test(data.asin)) errors.push(`asin inválido "${data.asin}"`);
    }
    if (errors.length > 0) { rejected.push({ line, raw, errors }); return; }

    const row: ParsedRow = { line, raw, data };
    if (asinHeaders.length > 0) {
      const ranks: Record<string, number> = {};
      for (const h of asinHeaders) {
        const n = safeNumber(raw[h]!, numberLocale);
        if (n !== null && n > 0) ranks[h.trim()] = n;
      }
      row.asinRanks = ranks;
    }
    rows.push(row);
  });

  if (spec.report === "XRAY" || spec.report === "BLACK_BOX") dedupe(rows, "asin", warnings);
  if (spec.report === "CEREBRO" || spec.report === "MAGNET") dedupe(rows, "keyword", warnings);
  if (rejected.length > 0) warnings.push(`${rejected.length} fila(s) rechazada(s) por datos inválidos.`);
  if (unmappedHeaders.length > 0) warnings.push(`Columnas ignoradas: ${unmappedHeaders.join(", ")}.`);

  return {
    report, fileName: options.fileName, fileSha256, format, numberLocale, detection, headerMap,
    unmappedHeaders, rows, rejected, warnings,
  };
}

function resolveReport(detection: DetectionResult, options: ParseOptions): Helium10Report {
  const { expected, fileName } = options;
  if (expected) {
    if (detection.report && detection.report !== expected) {
      throw new Helium10ParseError(
        `${fileName} parece un export de ${REPORT_SPECS[detection.report].label}, no de ${REPORT_SPECS[expected].label}. ` +
        `Súbelo en la casilla de ${REPORT_SPECS[detection.report].label}.`, detection,
      );
    }
    return expected;
  }
  if (!detection.report) throw new Helium10ParseError(`${fileName}: no se reconoce el tipo de informe de Helium 10.`, detection);
  return detection.report;
}

function readTable(content: string, fileName: string): { headers: string[]; records: string[][]; format: "CSV" | "JSON"; delimiter: string } {
  const trimmed = content.trimStart();
  if (fileName.toLowerCase().endsWith(".json") || trimmed.startsWith("[") || trimmed.startsWith("{")) {
    let parsed: unknown;
    try { parsed = JSON.parse(trimmed); } catch { throw new Helium10ParseError(`${fileName}: JSON inválido.`); }
    const arr = Array.isArray(parsed) ? parsed
      : Array.isArray((parsed as { data?: unknown }).data) ? (parsed as { data: unknown[] }).data : null;
    if (!arr) throw new Helium10ParseError(`${fileName}: se esperaba un array de objetos.`);
    const headers = [...new Set(arr.flatMap((o) => (o && typeof o === "object" ? Object.keys(o) : [])))];
    const records = arr.map((o) => headers.map((h) => {
      const v = (o as Record<string, unknown>)[h];
      return v === null || v === undefined ? "" : String(v);
    }));
    return { headers, records, format: "JSON", delimiter: "," };
  }
  const t = parseCsv(content);
  return { headers: t.headers, records: t.rows, format: "CSV", delimiter: t.delimiter };
}

function mapHeaders(headers: readonly string[], spec: ReportSpec) {
  const headerMap: Record<string, string> = {};
  const used = new Set<string>();
  // Assign by alias priority: earlier aliases win (e.g. "Revenue" over "Parent Level Revenue").
  for (const field of spec.fields) {
    for (const alias of field.aliases) {
      const header = headers.find((h) => !used.has(h) && normalizeHeader(h) === alias);
      if (header !== undefined) { headerMap[header] = field.key; used.add(header); break; }
    }
  }
  const mappedKeys = new Set(Object.values(headerMap));
  const missingRequired = spec.fields.filter((fs) => fs.required && !mappedKeys.has(fs.key)).map((fs) => fs.key);
  const unmapped = headers.filter((h) => !used.has(h));
  return { headerMap, unmapped, missingRequired };
}

function convert(cell: string, field: FieldSpec, locale: NumberLocale): CellValue {
  switch (field.type) {
    case "string": return cell.trim() === "" ? null : cell.trim();
    case "number": return parseNumber(cell, locale);
    case "integer": {
      const n = parseNumber(cell, locale);
      return n === null ? null : Math.round(n);
    }
    case "percent": return parsePercent(cell, locale);
    case "boolean": return parseBoolean(cell);
  }
}

function safeNumber(cell: string, locale: NumberLocale): number | null {
  try { return parseNumber(cell, locale); } catch { return null; }
}

/** Keep the first occurrence of each key; later duplicates are dropped with a warning. */
function dedupe(rows: ParsedRow[], key: string, warnings: string[]): void {
  const firstLine = new Map<string, number>();
  const kept: ParsedRow[] = [];
  for (const row of rows) {
    const k = String(row.data[key] ?? "").toLowerCase();
    const first = firstLine.get(k);
    if (k && first !== undefined) {
      warnings.push(`Duplicado "${row.data[key]}" en línea ${row.line}; se conserva la línea ${first}.`);
      continue;
    }
    if (k) firstLine.set(k, row.line);
    kept.push(row);
  }
  rows.splice(0, rows.length, ...kept);
}

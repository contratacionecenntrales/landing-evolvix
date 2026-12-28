/**
 * RFC 4180 CSV parser (no dependencies): quoted fields, escaped quotes (""), embedded
 * newlines, CRLF/LF, UTF-8 BOM, and delimiter auto-detection (, ; \t) for EU-locale exports.
 */
export interface CsvTable {
  delimiter: string;
  headers: string[];
  /** Data rows (without header), each padded/truncated to headers.length. */
  rows: string[][];
}

const CANDIDATE_DELIMITERS = [",", ";", "\t"] as const;

export function detectDelimiter(text: string): string {
  const firstLine = firstLogicalLine(text);
  let best: string = ",";
  let bestCount = -1;
  for (const d of CANDIDATE_DELIMITERS) {
    const n = countOutsideQuotes(firstLine, d);
    if (n > bestCount) { best = d; bestCount = n; }
  }
  return best;
}

export function parseCsv(input: string, delimiter?: string): CsvTable {
  const text = input.charCodeAt(0) === 0xfeff ? input.slice(1) : input;
  const d = delimiter ?? detectDelimiter(text);
  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += ch;
      continue;
    }
    if (ch === '"' && field === "") inQuotes = true;
    else if (ch === d) { record.push(field); field = ""; }
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      record.push(field); field = "";
      records.push(record); record = [];
    } else field += ch;
  }
  if (inQuotes) throw new Error("CSV: unterminated quoted field");
  if (field !== "" || record.length > 0) { record.push(field); records.push(record); }

  const nonEmpty = records.filter((r) => r.some((c) => c.trim() !== ""));
  if (nonEmpty.length === 0) return { delimiter: d, headers: [], rows: [] };
  const headers = nonEmpty[0]!.map((h) => h.trim());
  const rows = nonEmpty.slice(1).map((r) => headers.map((_, i) => (r[i] ?? "").trim()));
  return { delimiter: d, headers, rows };
}

function firstLogicalLine(text: string): string {
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === "\n" || ch === "\r")) return text.slice(0, i);
  }
  return text;
}

function countOutsideQuotes(line: string, d: string): number {
  let n = 0;
  let inQuotes = false;
  for (const ch of line) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && ch === d) n++;
  }
  return n;
}

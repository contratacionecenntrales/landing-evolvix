import type { AgentKind, DataSource, Prisma, PrismaClient } from "@prisma/client";
import { REPORT_SPECS, type Helium10Report, type ParsedRow, type ParseResult } from "@evolvix/connectors";

export const REPORT_SOURCE: Record<Helium10Report, DataSource> = {
  XRAY: "HELIUM10_XRAY",
  BLACK_BOX: "HELIUM10_BLACKBOX",
  CEREBRO: "HELIUM10_CEREBRO",
  MAGNET: "HELIUM10_MAGNET",
};
const SOURCE_REPORT = Object.fromEntries(Object.entries(REPORT_SOURCE).map(([k, v]) => [v, k])) as Record<string, Helium10Report>;

export const reportOfSource = (source: DataSource): Helium10Report | undefined => SOURCE_REPORT[source];

export type ActiveRows = Partial<Record<Helium10Report, ParsedRow[]>>;

export class ImportsRepo {
  constructor(private readonly db: PrismaClient) {}

  /**
   * Store a parsed upload as the active file of its report for the project. The previous
   * active import of the same report is kept (audit) but marked superseded.
   */
  async saveParsed(projectId: string, parsed: ParseResult) {
    const source = REPORT_SOURCE[parsed.report];
    const project = await this.db.researchProject.findUniqueOrThrow({ where: { id: projectId } });
    const now = new Date();
    return this.db.$transaction(async (tx) => {
      await tx.dataImport.updateMany({
        where: { projectId, source, supersededAt: null },
        data: { supersededAt: now },
      });
      const created = await tx.dataImport.create({
        data: {
          projectId, source,
          marketplace: project.marketplace,
          assignedAgent: REPORT_SPECS[parsed.report].owner as AgentKind,
          fileName: parsed.fileName,
          fileSha256: parsed.fileSha256,
          format: parsed.format,
          numberLocale: parsed.numberLocale,
          status: "SUCCEEDED",
          rowsTotal: parsed.rows.length + parsed.rejected.length,
          rowsOk: parsed.rows.length,
          rowsRejected: parsed.rejected.length,
          headerMap: parsed.headerMap,
          warnings: parsed.warnings,
          finishedAt: now,
        },
      });
      const rows: Prisma.ImportRowCreateManyInput[] = [
        ...parsed.rows.map((r) => ({
          importId: created.id, line: r.line, valid: true, raw: r.raw, data: r.data as Prisma.InputJsonValue,
          asinRanks: r.asinRanks ?? undefined, errors: [],
        })),
        ...parsed.rejected.map((r) => ({ importId: created.id, line: r.line, valid: false, raw: r.raw, errors: r.errors })),
      ];
      if (rows.length > 0) await tx.importRow.createMany({ data: rows });
      await tx.researchProject.update({ where: { id: projectId }, data: { updatedAt: now } });
      return created;
    });
  }

  /** Persist a failed upload so the CEO sees why a file was refused. */
  recordFailure(projectId: string, report: Helium10Report, fileName: string, message: string) {
    return this.db.dataImport.create({
      data: {
        projectId, source: REPORT_SOURCE[report], assignedAgent: REPORT_SPECS[report].owner as AgentKind,
        fileName, status: "FAILED", errors: { message }, warnings: [], finishedAt: new Date(),
      },
    });
  }

  /** Valid rows of the active import of each report, rebuilt as connector `ParsedRow`s. */
  async activeRows(projectId: string): Promise<ActiveRows> {
    const imports = await this.db.dataImport.findMany({
      where: { projectId, supersededAt: null, status: "SUCCEEDED" },
      include: { rows: { where: { valid: true }, orderBy: { line: "asc" } } },
    });
    const out: ActiveRows = {};
    for (const imp of imports) {
      const report = reportOfSource(imp.source);
      if (!report) continue;
      out[report] = imp.rows.map((r) => ({
        line: r.line,
        raw: r.raw as Record<string, string>,
        data: (r.data ?? {}) as ParsedRow["data"],
        ...(r.asinRanks ? { asinRanks: r.asinRanks as Record<string, number> } : {}),
      }));
    }
    return out;
  }

  rejectedRows(importId: string) {
    return this.db.importRow.findMany({ where: { importId, valid: false }, orderBy: { line: "asc" } });
  }
}

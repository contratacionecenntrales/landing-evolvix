import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseHelium10, type ParseResult } from "./parse.js";
import type { Helium10Report } from "./reports.js";

/**
 * Programmatic access to Helium 10 data. Manual uploads (CSV/JSON) are the primary path;
 * this interface lets Phase 3 agents pull the same reports when API access is available.
 */
export interface Helium10Client {
  readonly mode: "SANDBOX" | "LIVE";
  fetchReport(report: Helium10Report, query: { marketplace: string; asins?: string[]; keyword?: string }): Promise<ParseResult>;
}

export class Helium10NotConfiguredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "Helium10NotConfiguredError";
  }
}

const FIXTURES: Record<Helium10Report, string> = {
  XRAY: "xray-silicone-containers.csv",
  CEREBRO: "cerebro-silicone-containers.csv",
  MAGNET: "magnet-silicone-containers.csv",
  BLACK_BOX: "blackbox-kitchen.csv",
};

/** Deterministic fixtures, parsed through the same pipeline as real uploads. */
export class SandboxHelium10Client implements Helium10Client {
  readonly mode = "SANDBOX" as const;
  async fetchReport(report: Helium10Report): Promise<ParseResult> {
    const fileName = FIXTURES[report];
    return parseHelium10(readSandboxFixture(fileName), { fileName, expected: report });
  }
}

/**
 * Helium 10 only exposes API access on enterprise agreements; endpoint contracts are not
 * public. This adapter fails explicitly until the contract is mapped — it never fakes data.
 */
export class ApiHelium10Client implements Helium10Client {
  readonly mode = "LIVE" as const;
  constructor(private readonly apiKey: string, private readonly baseUrl = "https://api.helium10.com") {
    if (!apiKey) throw new Helium10NotConfiguredError("HELIUM10_API_KEY vacío");
  }
  async fetchReport(report: Helium10Report): Promise<ParseResult> {
    throw new Helium10NotConfiguredError(
      `Helium 10 API (${this.baseUrl}) aún no mapeada para ${report}. Usa la subida manual de exportaciones.`,
    );
  }
}

export function createHelium10Client(env: Record<string, string | undefined> = process.env): Helium10Client {
  const key = env.HELIUM10_API_KEY;
  if (env.EVOLVIX_MODE === "LIVE" && key) return new ApiHelium10Client(key, env.HELIUM10_API_BASE_URL);
  return new SandboxHelium10Client();
}

export function readSandboxFixture(fileName: string): string {
  return readFileSync(fileURLToPath(new URL(`../../fixtures/helium10/${fileName}`, import.meta.url)), "utf8");
}

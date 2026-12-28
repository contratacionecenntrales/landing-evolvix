import { PrismaClient } from "@prisma/client";

const globalRef = globalThis as unknown as { __evolvixPrisma?: PrismaClient };

/** Process-wide Prisma client (survives Next.js hot reloads in dev). */
export function getPrisma(): PrismaClient {
  globalRef.__evolvixPrisma ??= new PrismaClient(pooled(process.env));
  return globalRef.__evolvixPrisma;
}

/**
 * The connection pool of this process: EVOLVIX_DB_POOL (set per service by the capacity plan) becomes Prisma's
 * `connection_limit`, unless the URL already sets one. Without it Prisma uses its default (2 × vCPU + 1).
 */
export function pooled(env: Record<string, string | undefined>): { datasourceUrl?: string } {
  const url = env.DATABASE_URL;
  const n = Number(env.EVOLVIX_DB_POOL);
  if (!url || !Number.isInteger(n) || n < 1 || /[?&]connection_limit=/.test(url)) return {};
  return { datasourceUrl: `${url}${url.includes("?") ? "&" : "?"}connection_limit=${n}` };
}

export { PrismaClient };

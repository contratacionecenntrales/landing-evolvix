import { PrismaClient } from "@prisma/client";

const globalRef = globalThis as unknown as { __evolvixPrisma?: PrismaClient };

/** Process-wide Prisma client (survives Next.js hot reloads in dev). */
export function getPrisma(): PrismaClient {
  globalRef.__evolvixPrisma ??= new PrismaClient();
  return globalRef.__evolvixPrisma;
}

export { PrismaClient };

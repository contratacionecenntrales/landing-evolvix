import type { Marketplace, PrismaClient } from "@prisma/client";

export interface CreateProjectInput {
  name: string;
  marketplace: Marketplace;
  establishedBrands?: string[];
  notes?: string;
}

export class ProjectsRepo {
  constructor(private readonly db: PrismaClient) {}

  async create(input: CreateProjectInput) {
    const name = input.name.trim();
    if (!name) throw new Error("El nombre del nicho es obligatorio.");
    return this.db.researchProject.create({
      data: {
        name, marketplace: input.marketplace, notes: input.notes ?? null,
        establishedBrands: cleanBrands(input.establishedBrands ?? []),
      },
    });
  }

  updateBrands(id: string, brands: string[]) {
    return this.db.researchProject.update({ where: { id }, data: { establishedBrands: cleanBrands(brands) } });
  }

  /** Projects with their active (non-superseded, successful) imports and latest evaluations. */
  list() {
    return this.db.researchProject.findMany({
      orderBy: { updatedAt: "desc" },
      include: {
        imports: {
          where: { supersededAt: null, status: "SUCCEEDED" },
          select: { id: true, source: true, fileName: true, rowsOk: true, rowsRejected: true, finishedAt: true, assignedAgent: true },
        },
        products: {
          select: {
            id: true, name: true,
            evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1, select: { id: true, verdict: true, totalScore: true } },
          },
        },
      },
    });
  }

  get(id: string) {
    return this.db.researchProject.findUnique({
      where: { id },
      include: {
        imports: { orderBy: { startedAt: "desc" } },
        products: {
          orderBy: { createdAt: "desc" },
          include: { evaluations: { orderBy: { evaluatedAt: "desc" }, take: 1 } },
        },
      },
    });
  }
}

function cleanBrands(brands: string[]): string[] {
  return [...new Set(brands.map((b) => b.trim()).filter(Boolean))];
}

# Evolvix Commerce OS

Plataforma de inteligencia de mercado y operación multi-agente de **Evolvix Global** para
Amazon (US/EU), TikTok Shop (US/EU) y Walmart Marketplace.

> La arquitectura, convenciones y estado de fases viven en [`CLAUDE.md`](./CLAUDE.md).

## Arranque rápido

```bash
pnpm install
pnpm test          # 95 tests del 12-Point Gatekeeper + validación del schema Prisma
pnpm typecheck
pnpm demo          # evalúa los candidatos SANDBOX
docker compose up -d   # Postgres + pgvector, Redis (para fases 2+)
```

## Uso del Gatekeeper

```ts
import { evaluateCandidate } from "@evolvix/gatekeeper";

const result = evaluateCandidate(candidateInput, { evaluatedAt: new Date() });
result.verdict;        // "PASS" | "REVIEW" | "REJECT"
result.totalScore;     // 0–100
result.metrics;        // 12 métricas con sub-scores, valores observados y explicación
result.unitEconomics;  // P&L por unidad en cada marketplace
result.inputHash;      // SHA-256 para auditoría / reproducibilidad
```

# Evolvix Commerce OS

Plataforma de inteligencia de mercado y operación multi-agente de **Evolvix Global** para
Amazon (US/EU), TikTok Shop (US/EU) y Walmart Marketplace.

> La arquitectura, convenciones y estado de fases viven en [`CLAUDE.md`](./CLAUDE.md).

## Arranque rápido

```bash
pnpm install
docker compose up -d                 # Postgres + pgvector, Redis
cp .env.example .env                 # y exporta DATABASE_URL
pnpm db:migrate && pnpm db:seed      # esquema + datos SANDBOX
pnpm dev                             # http://localhost:3000
pnpm test && pnpm typecheck
```

## Subir exportaciones de Helium 10 (manual)

1. **Nichos e importaciones → Nuevo nicho** (nombre, marketplace, marcas establecidas).
2. En el nicho, cada informe tiene **su casilla y su responsable**:

| Casilla | Qué exportar en Helium 10 | Responsable |
|---|---|---|
| Xray | Xray de la página 1 de la keyword principal → *Export CSV* | Agente Hunter |
| Black Box | Resultados de búsqueda de Black Box → *Export CSV* | Agente Hunter |
| Cerebro | Cerebro (reverse ASIN) de los competidores top → *Export CSV* | Agente Listing |
| Magnet | Magnet de la keyword semilla → *Export CSV* | Agente Listing |

   Arrastra el archivo o pulsa *Elegir archivo*. Si dejas un Cerebro en la casilla de Xray,
   se rechaza y te indica la correcta. Se admiten CSV (coma, punto y coma o tabulador, formato
   numérico US o EU) y JSON; XLSX todavía no.
3. Revisa la **cobertura de datos**, completa en el formulario lo que Helium 10 no exporta
   (BSR 90/365 d, ventas de 12 meses, conversión PPC, escandallo) y pulsa
   **Evaluar con el Gatekeeper**.

## Uso del Gatekeeper como librería

```ts
import { evaluateCandidate } from "@evolvix/gatekeeper";

const result = evaluateCandidate(candidateInput, { evaluatedAt: new Date() });
result.verdict;        // "PASS" | "REVIEW" | "REJECT"
result.totalScore;     // 0–100
result.unitEconomics;  // P&L por unidad en cada marketplace
result.inputHash;      // SHA-256 para auditoría / reproducibilidad
```

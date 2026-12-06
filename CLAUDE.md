# CLAUDE.md — Evolvix Commerce OS

> Memoria persistente del proyecto. **Léela completa antes de tocar código.**
> Actualiza la sección «Estado de fases» al terminar cada fase o cambio estructural.

## 1. Misión

Evolvix Commerce OS es el sistema operativo e inteligencia de negocio de **Evolvix Global**:
detecta productos ganadores con rigor matemático (12-Point Gatekeeper), y automatiza la
operación en **Amazon (US/EU), TikTok Shop (US/EU) y Walmart Marketplace**, integrando
Helium 10 y APIs/scraping de mercado. Un orquestador central (**JARVIS**) coordina 6 agentes
departamentales y sirve al CEO como interfaz ejecutiva.

## 2. Reglas de ejecución (obligatorias)

1. **Desarrollo por fases estrictas (5).** Terminar una fase → compila (`pnpm typecheck`),
   pasa tests (`pnpm test`) → **pedir confirmación al usuario** antes de empezar la siguiente.
2. **Zero Mock Logic en el core.** Fórmulas financieras, scoring y orquestación son reales,
   deterministas y auditables. Nada de `Math.random()`, `Date.now()` ni I/O dentro del motor:
   el tiempo (`evaluatedAt`) y los datos se inyectan.
3. **Adaptadores + `SANDBOX`.** Toda integración externa (Helium 10, SP-API, TikTok, Walmart,
   LLM) se define como interfaz en el paquete de dominio y se implementa en un adaptador con
   inyección de dependencias. Si falta la API key → `EVOLVIX_MODE=SANDBOX` con datos realistas
   y deterministas (fixtures versionados), nunca valores aleatorios.
4. **Auditabilidad.** Cada evaluación devuelve: versión de política, hash SHA-256 del input
   canónico, desglose por métrica (inputs usados, sub-scores, explicación) y lista de
   knockouts/flags. Se persiste íntegra en `GatekeeperEvaluation`.
5. **Tarifas y tasas = configuración versionada**, nunca constantes mágicas en la lógica.
   Viven en `packages/gatekeeper/src/finance/fee-schedules/` y `policy.ts` con fecha de
   referencia. Si hay un dato real (SP-API Fees, Helium 10) **prevalece** sobre la estimación,
   y la estimación queda marcada como `estimated: true`.
6. No incluir identificadores de modelos de IA en commits, código ni artefactos.

## 3. Stack

| Capa | Tecnología |
|---|---|
| Monorepo | pnpm workspaces (Node 22), TypeScript estricto |
| Dominio / scoring | `@evolvix/gatekeeper` (TS puro, cero dependencias de runtime salvo `zod`) |
| Tests | Vitest |
| DB | PostgreSQL (Supabase) + `pgvector`, Prisma ORM (`@evolvix/db`) |
| Frontend (F2+) | Next.js 15 App Router, Tailwind, shadcn/ui, Recharts |
| Agentes (F3+) | Python FastAPI + LangGraph (`services/agents`); el scoring se invoca vía el paquete TS / endpoint, **nunca se re-implementa en Python** |
| Colas (F2+) | BullMQ + Redis |
| Infra local | `docker-compose.yml` (pgvector/pgvector:pg16 + redis:7) |

## 4. Estructura del monorepo

```
evolvix/
├── CLAUDE.md                     # esta memoria
├── package.json                  # scripts raíz (test, typecheck, demo)
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── docker-compose.yml            # Postgres+pgvector, Redis
├── .env.example
├── apps/
│   └── web/                      # F2 ✅ Next.js 15 (App Router) — Panel, Nichos, Evaluaciones
│       ├── app/                  #   /  ·  /nichos  ·  /nichos/[id]  ·  /evaluaciones/[id](/json)
│       │   └── nichos/actions.ts #   server actions: crear nicho, subir informe, evaluar
│       ├── lib/candidate-form.ts #   formulario → CandidateInput (puro, testeado)
│       ├── lib/niche.ts          #   servicio: subida a su casilla, vista del nicho, señales
│       ├── components/           #   ui/ (estilo shadcn), charts/ (Recharts), verdict-badge
│       └── e2e/smoke.cjs         #   smoke test Playwright contra la app arrancada
├── services/
│   └── agents/                   # F3: FastAPI + LangGraph (Hunter, Sourcing, Compliance,
│                                 #     Listing, MediaBuyer, CFO) · F4: JarvisCore
├── packages/
│   ├── gatekeeper/               # F1 ✅ Motor 12-Point Gatekeeper
│   │   ├── src/
│   │   │   ├── types.ts          # contratos de entrada/salida
│   │   │   ├── schema.ts         # validación zod del input
│   │   │   ├── policy.ts         # umbrales y pesos (versionados) de Evolvix
│   │   │   ├── engine.ts         # evaluateCandidate() → GatekeeperResult
│   │   │   ├── math/             # interpolación piecewise, estadística, hash canónico
│   │   │   ├── finance/          # unidades, size tiers, landed cost, unit economics,
│   │   │   │   └── fee-schedules/#   tablas de tarifas por marketplace (versionadas)
│   │   │   ├── compliance/       # reglas deterministas FDA/CPSC/CE/GPSR/REACH…
│   │   │   ├── metrics/          # m01…m12, una función pura por métrica
│   │   │   └── sandbox/          # candidatos realistas para modo SANDBOX
│   │   ├── test/                 # Vitest (math, size-tier, finance, compliance, metrics, engine)
│   │   └── scripts/demo.ts       # pnpm demo  (--json para el resultado completo)
│   ├── connectors/               # F2 ✅ Helium 10
│   │   ├── src/csv.ts            #   parser RFC 4180 (BOM, comillas, ; , tab)
│   │   ├── src/values.ts         #   números US/EU ($1,234.56 · 1.234,56 €), %, booleanos
│   │   ├── src/responsibility.ts #   agentes y su rol
│   │   ├── src/helium10/         #   reports.ts (alias de columnas + dueño), parse.ts
│   │   │                         #   (detección + validación por fila), signals.ts
│   │   │                         #   (→ MarketSignals), client.ts (SANDBOX / API)
│   │   └── fixtures/helium10/    #   exports realistas Xray, Cerebro, Magnet, Black Box
│   └── db/                       # F1-F2 ✅ Prisma (PostgreSQL + pgvector)
│       ├── prisma/migrations/    #   init · research_projects_imports
│       └── src/                  #   ProjectsRepo, ImportsRepo, EvaluationsRepo, seed.ts
```

## 5. Convenciones

- **Idioma:** código, identificadores y comentarios técnicos en inglés; documentación de
  producto y UI en español.
- **Dinero:** `number` en la divisa del marketplace (USD/EUR/GBP). Redondeo a 2 decimales
  **solo en la salida** (`round2`); los cálculos intermedios no se redondean.
  Ratios (margen, ROI, ACOS, tasas) siempre como fracción `0.30`, no `30`.
- **Unidades:** entrada métrica (cm, kg). El motor convierte a pulgadas/libras para
  marketplaces US (`finance/units.ts`).
- **Precios EU:** el precio de venta EU **incluye IVA**. Ingreso neto = precio / (1 + VAT).
  Comisiones Amazon EU se calculan sobre el precio con IVA. IVA de importación se trata como
  **recuperable** (vendedor registrado) → impacta caja, no margen.
- **Precios US:** sales tax lo recauda el marketplace (marketplace facilitator) → no afecta margen.
- **Aranceles:** US = sobre valor FOB (transaction value) + MPF + HMF (marítimo).
  EU/UK = sobre valor CIF (coste + flete + seguro).
- **Margen neto** = beneficio pre-publicidad / ingreso neto (sin IVA). **ROI** = beneficio /
  coste aterrizado (landed cost). La publicidad se evalúa aparte (Break-even ACOS, métrica 9).
- **Métricas:** cada `mXX` es una función pura `(input, ctx, policy) → MetricResult`, sin
  efectos secundarios. Sub-scores en [0,1] por interpolación lineal por tramos definida en la
  política. Datos faltantes → `INSUFFICIENT_DATA` (la métrica puntúa 0 y el veredicto no puede
  ser `PASS`).
- **Tests:** cada fórmula financiera tiene un test con el cálculo hecho a mano en comentario.
- Commits convencionales (`feat:`, `fix:`, `test:`, `docs:`, `chore:`).

## 6. 12-Point Gatekeeper (política `evolvix-2026.12`)

Puntuación total sobre **100** = Σ peso × sub-score.

| # | Métrica | Peso | Knockout (rechazo duro) |
|---|---|---|---|
| 1 | Demanda y velocidad (unidades/mes, tendencia BSR 90/365, TikTok trend) | 12 | — |
| 2 | Saturación y barrera competitiva (>100 reviews, cuota Top 3, Amazon Retail, marcas) | 10 | — (flag si Amazon Retail) |
| 3 | Unit economics (margen neto real, ROI) | 15 | margen < 30 % o ROI < 100 % |
| 4 | Estacionalidad (CV 12 m, concentración del pico) | 7 | — (flag pico > 30 %) |
| 5 | Potencial viral / UGC (engagement, demo 3 s, colchón para afiliados 15-25 %) | 7 | — |
| 6 | Complejidad logística (size tier, peso volumétrico, frágil, hazmat) | 7 | oversize si la política lo prohíbe |
| 7 | Legal, IP y compliance (patentes, marcas, certificaciones) | 10 | patente riesgo HIGH, certificación inviable |
| 8 | Diferenciación (review mining 1-3★) | 7 | — |
| 9 | Coste de adquisición (CPC, Break-even ACOS vs ACOS esperado, volumen KW) | 8 | — (flag ACOS esperado > BE) |
| 10 | Elasticidad de precio (dispersión página 1, capacidad premium) | 5 | — |
| 11 | Escalabilidad cross-market (US + EU ES/DE/FR/IT/UK) | 6 | — |
| 12 | Lead time (fabricación + tránsito + recepción; ideal < 35 d) | 6 | > 120 días |

**Veredicto:** `PASS` (≥ 70, sin knockouts, sin datos críticos faltantes) · `REVIEW`
(55–70 o flags/datos faltantes) · `REJECT` (< 55 o cualquier knockout).

## 7. Esquema de base de datos (resumen — ver `packages/db/prisma/schema.prisma`)

- `Product` (candidato/SKU, estado de pipeline) · `MarketListing` (producto × marketplace)
- `MarketSnapshot` (serie temporal: BSR, precio, unidades, reviews) · `KeywordMetric`
- `ReviewInsight` (clusters de defectos del review mining)
- `Supplier` · `SupplierQuote` (incoterm, MOQ, lead time, coste)
- `ComplianceRequirement` (producto × mercado × norma, estado)
- `GatekeeperEvaluation` + `MetricScore` (resultado auditable, hash de input, versión de política)
- `ResearchProject` (nicho: agrupa las subidas, una activa por informe, y sus productos)
- `DataImport` (subida: fuente, agente responsable, hash, locale, filas ok/rechazadas, `supersededAt`)
  · `ImportRow` (cada línea: celdas originales + valores normalizados + errores)
- `AgentRun` · `AgentMessage` (trazas de agentes, JSON estructurado)
- `Decision` (aprobaciones/rechazos del CEO) · `MemoryEntry` (`vector(1536)`, pgvector) para Jarvis

## 8. Comandos

```bash
pnpm install
pnpm test          # vitest en todos los paquetes
pnpm typecheck     # tsc --noEmit en todos los paquetes
pnpm demo          # evalúa los candidatos SANDBOX y muestra el informe
pnpm db:validate   # valida el schema Prisma
docker compose up -d   # Postgres+pgvector y Redis locales
pnpm db:migrate    # aplica migraciones (DATABASE_URL)
pnpm db:seed       # nicho SANDBOX + 4 exports + evaluaciones de ejemplo
pnpm dev           # http://localhost:3000  (pnpm build && pnpm --filter @evolvix/web start)
pnpm --filter @evolvix/web e2e   # smoke test Playwright contra la app arrancada
# Tests de integración de BD: TEST_DATABASE_URL=… pnpm test (se omiten si falta)
```

## 9. Estado de fases

- [x] **Fase 1 — Cimientos y memoria** (completada 2026-12-06, pendiente de confirmación del CEO)
  - Monorepo pnpm, `docker-compose.yml`, `.env.example`.
  - `@evolvix/gatekeeper`: 12 métricas, unit economics (landed cost FOB/EXW/DDP, aranceles US
    FOB + MPF/HMF, EU/UK CIF, IVA, referral, DST, FBA size tiers, almacenaje, devoluciones,
    afiliados TikTok), reglas de compliance US/EU/UK, política versionada, 4 candidatos SANDBOX.
  - 95 tests Vitest (fórmulas verificadas a mano), `tsc --noEmit` limpio.
  - `@evolvix/db`: schema Prisma 6 validado (PostgreSQL + extensión `vector`).
- [x] **Fase 2 — Ingesta Helium 10 & dashboard** (completada 2026-12-06, pendiente de confirmación)
  - Subida **manual**: una casilla por informe, cada archivo a su responsable
    (Xray y Black Box → Agente Hunter · Cerebro y Magnet → Agente Listing). Si el archivo es de
    otro informe, se rechaza indicando la casilla correcta; el intento fallido queda registrado.
  - Parser CSV/JSON con alias de columnas, detección de informe, configuración regional US/EU,
    validación por fila (las filas inválidas se excluyen con su motivo) y deduplicación.
  - `buildSignals`: Xray → competidores top 10 + unidades/mes; Cerebro+Magnet → keywords/CPC.
    Lo que Helium 10 no exporta (BSR 90/365, ventas 12 m, CVR PPC) se pide en el formulario.
  - Dashboard Next.js 15: panel (KPIs + puntuaciones), nichos, evaluación auditable + JSON.
  - 161 tests (95 gatekeeper · 53 connectors · 6 integración Postgres · 7 web) + smoke E2E.
- [ ] **Fase 3 — Núcleo multi-agente** (6 agentes, tools, JSON Schema).
- [ ] **Fase 4 — JarvisCore** (memoria vectorial, streaming, Command Center).
- [ ] **Fase 5 — Conectores oficiales** (SP-API, TikTok Shop, Walmart) y alertas.

## 10. Decisiones y deuda conocida (leer antes de Fase 2)

- **Tarifas de referencia:** la tabla FBA US y los defaults de referral (TikTok 8 % US / 9 % EU,
  Walmart 15 %, Amazon 15 %) y MPF FY2025 son *referencias*; en Fase 5 se sustituyen por
  SP-API `getMyFeesEstimate` y rate cards. FBA solo aplica la banda de precio $10–$50.
- **Fulfilment fuera de Amazon US** (FBA EU, WFS, FBT) es obligatorio como input; si falta, el
  marketplace queda `complete: false` y no cuenta como viable en M11.
- **Size tier** se clasifica siempre con las reglas de Amazon US (también para M06 en EU).
- **IVA sobre comisiones Amazon EU** e IVA de importación: recuperables → no afectan margen.
- **M05 demoability** y **M07 patentRisk** son juicios (analista/agente) — en Fase 3 los
  producirán los agentes Hunter y Compliance con evidencia almacenada en `AgentRun`.
- **Veredicto PASS** exige: score ≥ 70, cero knockouts, cero flags `WARN`, datos completos.
- **Índice HNSW de pgvector** en `MemoryEntry.embedding` irá como migración SQL manual (Fase 4).
- Prisma fijado en 6.19 (estable); migrar a Prisma 7 (`prisma.config.ts`) cuando se estabilice.
- **Helium 10 API:** sin contrato público → `ApiHelium10Client` falla explícitamente; la vía
  principal es la subida manual. **XLSX no soportado** (exportar en CSV).
- **Re-subida** de un informe: la anterior queda `supersededAt` (auditoría), solo cuenta la activa.
- **Marcas establecidas** (M02) son una lista manual por nicho; Xray no lo indica.
- **Formulario de evaluación**: evalúa solo el marketplace principal del nicho (M11 marcará
  SINGLE_MARKET); multi-mercado llegará con los agentes (F3) y las tarifas reales (F5).
- El formulario se envía sin el reseteo automático de React 19 (`onSubmit` + `startTransition`)
  para no perder valores (sobre todo `<select>`) cuando hay errores de validación.
- `prisma migrate reset` está bloqueado para agentes de IA: los tests de BD usan `migrate deploy`
  sobre `TEST_DATABASE_URL` y acotan sus aserciones a los datos que crean.
- BullMQ aún no se usa: las subidas manuales se procesan de forma síncrona (< 20 MB). Las colas
  entran con el scraping/sincronización programada (F5).
- Agentes Python (Fase 3) consumen el Gatekeeper vía endpoint HTTP del paquete TS; **nunca**
  se reimplementa el scoring en Python.

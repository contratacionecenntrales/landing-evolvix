# CLAUDE.md — Evolvix Commerce OS

> Memoria persistente del proyecto. **Léela completa antes de tocar código.**
> Actualiza la sección «Estado de fases» al terminar cada fase o cambio estructural.

## 1. Misión

Evolvix Commerce OS es el sistema operativo e inteligencia de negocio de **Evolvix Global**:
detecta productos ganadores con rigor matemático (12-Point Gatekeeper), y automatiza la
operación en **Amazon (US/EU), TikTok Shop (US/EU) y Walmart Marketplace**, integrando
Helium 10 y APIs/scraping de mercado.

**V2 (Fase 6):** el sistema funciona como una **organización jerárquica de 3 niveles** con ejecución concurrente:
- **Nivel 1 — Scouts y analistas:** trabajan en paralelo.
- **Nivel 2 — Jefes de equipo (Managers):** filtran, cruzan y sintetizan lo que les entregan sus agentes.
- **Nivel 3 — JARVIS:** solo ve los informes consolidados y propone decisiones al CEO.

La interfaz es un **War Room de 5 salas** con un monitor del enjambre en tiempo real (SSE). Ver §11.

**F15 · Piloto automático:** la empresa investiga, evalúa, analiza y propone sola cada hora; lo que cuesta dinero o es
irreversible (aprobar producto, pedir inventario, publicar listing, cambiar la política) espera en la **bandeja del CEO**.

**F16 · CEO delegado:** el CEO delegó las decisiones (2026-12-08: «No me mandes aprobar yo nada, aprueba tú»). Cada ciclo el
**CEO delegado** (reglas fijas y prudentes, `evolvix-delegation-2026.12`; no es Jarvis ni el LLM) decide productos, calibraciones,
oportunidades y resultados, deja el motivo y se puede deshacer. Solo queda para una persona lo que el sistema no puede hacer:
**pagar** al proveedor, **publicar** el listing, **poner las claves** en el servidor y aportar datos que no llegan por API.

**F17 · Plataforma y Resultados:** un 4.º departamento (Head of Platform & Results) trabaja 24/7 dentro del piloto: el **Analista Top 5**
entrega cada día como mucho 5 productos que superan todos los filtros con colchón (nunca se rellena; nadie puede garantizar el éxito, sí
que cada elegido pasó cada filtro) y el **Arquitecto de marcas** agrupa los ganadores en marcas por sector y sub-nicho.

**Director de Proyecto (2026-12-10):** su misión es el éxito de la **primera inversión** (6.000 € en producto desde China, el PPC aparte).
Cada día, después del Top 5, elige el producto que mejor aguanta el caso malo, calcula el lote que cabe, costes, calendario, PPC, beneficio y
caja en tres escenarios, y deja un plan de acción con fechas: lo que paga o publica una persona va marcado «CEO». Nunca paga ni compra.
**No decide solo**: todo el equipo trabaja para el proyecto 24/7 (Jarvis, los Heads y los 6 agentes revisan su producto; los scouts vigilan su
mercado; Plataforma lo filtra y lo vigila) y un veto del equipo le hace planificar el siguiente candidato.
**Mesa de lanzamiento** (2026-12-10): 6 departamentos trabajan para el Director en cada trámite de la primera inversión: **Importación y Aduanas**
(Agente de Aranceles, Agente de Aduanas y Trámites, Agente de Compras), **Logística** (Agente de Flete), **Calidad** (Agente de Calidad), **Marca y Legal** (Agente de Marca), **Impuestos** (Agente Fiscal) y
**Sectores** (el Head of Sectors crea un especialista por cada sector del pipeline). Calculan y fechan; un bloqueo de la mesa veta el producto.
Lo que exige una persona con licencia (agente de aduanas, abogado de marcas en EE. UU., asesor fiscal) lo confirma esa persona.
Jarvis responde sobre el plan («¿cómo va el proyecto?») con la herramienta `project_plan`.
**Estudio creativo y War Room en vivo** (2026-12-12): **Director de Marketing** (Estratega de marca, Copywriter, creadores/UGC) y **Director de
Diseño** (marca, galería/A+/vídeo, packaging) preparan el lanzamiento del producto del Director (`/director/estudio`). La interfaz es clara
(diseño profesional de Evolvix, decidido por el CEO el 2026-12-12; oscuro opcional) y el **centro de mando en vivo** (`/`) recibe por SSE (`/api/live`) cifras exactas de las tablas cada 4 s.
**Contacto con proveedores y empresa en movimiento** (2026-12-12): el **Agente de Contacto con Proveedores** (Importación) elige cada ciclo las
fábricas de Alibaba y 1688 del radar para el producto del Director y el Top 5, les pide cotización en inglés con el lote y las medidas reales, hace
el seguimiento y lee sus respuestas (una cifra solo cuenta con su unidad); las muestras rápidas salen de AliExpress. Nunca paga, pide ni firma, y un
mensaje solo sale por el canal que conecta el CEO (Alibaba y AliExpress no tienen API de mensajes para compradores). El centro de mando se mueve:
red de la empresa con datos fluyendo, contadores que cuentan, teletipo y lo que la empresa hizo sola en 24 h (`/proveedores`).
**El Cerebro** (2026-12-12): una máquina que piensa sola con una meta, que la primera inversión sea rentable. Cada ciclo del piloto
mide 8 resultados clave, encuentra el cuello de botella, recuerda qué órdenes funcionaron (aprendizaje medido), decide y **manda** al piloto
(misiones, revisiones, reseñas, re-evaluaciones, replan, contacto con fábricas); lo que solo hace una persona lo pide (`/cerebro`).
**Tienda multi-sub-nicho** (2026-12-12): los 6.000 € de stock se reparten entre varios sub-nichos de **un mismo nicho**, bajo una sola marca,
en los marketplaces que elige el CEO (`/director/tienda`). El principal recibe la importación (un envío consolidado); los demás se comprueban
producto a producto. Solo compra productos con PASS, uno por sub-nicho, y abre como mucho los sub-nichos con los que **ninguno pierde en el caso
malo**; lo que no cabe queda para el segundo lote y los sub-nichos que faltan van a los scouts.
**Escáner de catálogo** (2026-12-12): barre por palabra clave Amazon (US y 5 de Europa), Walmart, eBay, Etsy, TikTok Shop, Temu y AliExpress,
une la misma ficha en todos y analiza **cada producto uno a uno** (demanda, precio por marketplace, precio de origen en China, margen de cribado,
competencia, arbitraje, huecos en Europa, diferenciación, avisos, puntuación, veredicto y siguiente paso; `/escaner`). Ningún marketplace entrega su
catálogo entero: se barre lo que devuelven sus búsquedas, y el margen es una estimación para ordenar, no para decidir.
**Analista de vendedores** (2026-12-12): cada día (y tras cada Xray) lee la primera página de cada nicho a lo largo de todos sus exports, los anuncios
de Meta y las tiendas de TikTok: quién vende, quién es **nuevo**, en qué invierte (PPC, Meta, creadores, precio, reseñas; «sin dato» nunca es «no
invierte»), si **le funciona** (ingresos, puesto, cuota, valoración) o no, qué rasgos separan a los que ganan de los que pierden (correlación, no causa),
cómo entran los nuevos, la **competencia de cada nicho** (7 componentes) y qué productos están más disputados (`/vendedores`).
**Cerebro de anuncios** (2026-12-19): para el producto del Director escribe 50 ganchos (8 ángulos) × 3 cuerpos (enseñar, romper una creencia,
demostrar) × 3 llamadas = 450 anuncios con solo 56 clips; lee el export de Meta o TikTok por el código de cada anuncio, encuentra los 5 mejores
ganchos, el mejor cuerpo y la mejor llamada, fija el control y prepara la ronda siguiente (ganadores con otro fondo + ganchos nuevos de los ángulos
que ganan) que intenta batirlo (`/director/anuncios`). Graba, monta y publica una persona.
**Mercados por país** (2026-12-20): como las subcuentas de una agencia, el menú tiene un **selector de mercado** (Todos, EE. UU., Reino Unido,
Unión Europea, España, Alemania, Francia, Italia): un clic y Nichos, Productos, Alertas y Top 5 muestran solo ese país. `/mercados` enseña una
tarjeta por país con sus cifras. Cada usuario puede quedar limitado a unos países (`/usuarios`); el propietario los ve todos.
**Director y Cerebro por país** (2026-12-20): con un país elegido, el Director planifica la primera inversión **en ese país** (su Amazon, su
aduana, su IVA y su oficina de marcas: USPTO, UK IPO o EUIPO) solo con productos evaluados allí, con su propio presupuesto y su tienda; el
Cerebro piensa con ese plan. «Todos los mercados» sigue siendo el plan del CEO en EE. UU. y el único que manda al piloto.
**Llevar productos a otro país** (2026-12-21): un producto evaluado en un Amazon se evalúa también en otro de la misma aduana **solo con datos
medidos** (precio de la Buy Box y tarifas de SP-API del estudio de mercado + el arancel de su región); si falta algo, dice qué. El piloto lo hace cada día.
**Foco: EE. UU. y Portugal** (2026-12-21; el CEO: «Céntrate en USA y Portugal, que va a ser un nuevo mercado»): los dos van primero en el selector y en
`/mercados` («Foco»). Portugal no tiene Amazon propio: los portugueses compran en amazon.es, así que su marketplace es `AMAZON_PT` = **amazon.es con el IVA
portugués (23 %)** (mismo marketplace de SP-API que España, oficina de marcas EUIPO, ventas a distancia con OSS). TikTok Shop aún no vende en Portugal.
**Prudencia y mesa de responsables** (2026-12-21; el CEO: «poco riesgo al principio, nos jugamos la estabilidad de la empresa» y «que los responsables
propongan cada hora sin parar qué sí y qué no»): el plan del Director se simula en **400 futuros** (Montecarlo con hipercubo latino y semilla fija, 15 % de
futuros de fracaso) → probabilidad de perder, de ROI ≥ 30 % y **dinero en riesgo** (CVaR 95 %) frente a lo que la empresa acepta perder (20 % del presupuesto
o la cifra del CEO); un **lote de prueba** por avión solo si arriesga menos que el completo. Cada hora, 24/7, **7 responsables** votan SÍ / NO / DUDA sobre
cada producto con su motivo; cada ronda se guarda (`/responsables`) y el CEO delegado no aprueba lo que la mesa rechaza.
**Control de misión** (2026-12-21; el CEO: «una pantalla tipo la NASA con datos reales en tiempo real»): `/mision` enseña cada 2 s, sacado de las tablas,
la telemetría de la última hora minuto a minuto frente a la anterior (sube / baja), las lecturas clave con su cambio, qué hace cada uno de los puestos del
organigrama y los sistemas 24/7, la votación GO / NO-GO de los responsables sobre el producto del Director, cuentas atrás y la salud del servidor. **Ventas y dinero en directo**
(2026-12-21): las ventas se leen cada 2 h (antes cada lunes) y la pantalla enseña ventas, unidades, beneficio antes y después de publicidad, lo
vendido desde la lectura anterior, stock y caja para reponer (cada divisa por separado) junto al dinero del plan del Director.
**Panel de claves, mantenimiento y equipos por mercado** (2026-12-21; el CEO: «un panel donde se pongan todas las claves… y luego un agente
vaya actualizando todo; agentes de mantenimiento constante y muchos por mercados investigando 24/7»): el propietario pone y cambia en `/claves` cada
clave de las APIs (cifrada con AES-256-GCM, nunca se vuelve a mostrar, aplicada en la web y el worker en 30 s); un **equipo de mantenimiento** (Claves,
Conexiones, Arranque, Vigía del worker y el auditor) comprueba cada fuente al cambiar sus claves, cada 6 h y reintenta las que fallan; y **7 equipos de
investigación por país** (jefe + 4 scouts cada uno, 35 agentes) salen por turnos con misiones del enjambre solo en su mercado (EE. UU. y Portugal cada 2 h).
**Control de riesgo e informe del nicho** (2026-12-11): antes de un euro, cada número del plan se empuja contra el caso malo (7 imprevistos,
caso pésimo y 128 combinaciones; calidad de cada dato) y un bloqueo hace planificar el siguiente candidato. El **informe del nicho**
(`/director/informe`) explica con fotos por qué este nicho, la competencia, el hueco de las reseñas y las marcas y sub-nichos creados.

## 2. Reglas de ejecución (obligatorias)

1. **Desarrollo por fases estrictas.** Terminar una fase → compila (`pnpm typecheck`),
   pasa tests (`pnpm test`) → commit y push. **Desde 2026-12-08 el CEO no quiere aprobar nada**: el CTO decide como CEO
   experto, da la fase por cerrada si todo pasa y sigue con la siguiente; solo se le pide lo que nadie más puede hacer
   (claves reales en su servidor, pagos, cuentas).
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
| Agentes (F3 ✅) | `@evolvix/agents` (TS): runtime propio con proveedor LIVE **OpenAI** (Chat Completions con llamadas a funciones, `fetch` sin SDK; por defecto desde 2026-12-09) o Claude (`@anthropic-ai/sdk`, `EVOLVIX_LLM_PROVIDER=anthropic`) + proveedor SANDBOX determinista; el scoring se invoca en proceso, **nunca se re-implementa** |
| Orquestador (F4 ✅) | `@evolvix/jarvis` (TS): JarvisCore, memoria vectorial pgvector (embeddings de OpenAI o Voyage en LIVE / hashing determinista en SANDBOX), streaming NDJSON |
| Conectores (F5 ✅) | `@evolvix/marketplaces`: SP-API (LWA), TikTok Shop Partner API (firma HMAC), Walmart Marketplace; transporte inyectable (fetch con reintentos / respuestas grabadas en SANDBOX) |
| Operaciones (F5 ✅) | `@evolvix/ops`: sincronización → tarifas reales → re-evaluación → alertas; briefing programado; `buildMarketMatrix` (Pantalla 5); BullMQ + Redis (`apps/worker`) o ejecución en línea sin Redis |
| Inteligencia (F6 ✅) | `@evolvix/intelligence`: conectores modulares (`src/connectors/`: Apify, Bright Data, Meta Graph `ads_archive`, SP-API `searchCatalogItems`), 4 Scouts, Head of Market Intelligence, Head of Product & Supply Chain, Head of Growth & Launch, `buildSourcingBoard`/`factoryLeads` (Pantalla 3), revisión de Jarvis, `SwarmEngine` (concurrente, eventos persistidos) |
| Tiempo real (F6 ✅) | SSE `GET /api/swarm/stream` (sondeo de `SwarmEvent` por id: funciona igual con el motor en la web o en el worker) |
| Análisis masivo (F7 ✅) | `@evolvix/gatekeeper` `evaluatePortfolio` (puro: 7 escenarios de estrés, puntos de ruptura, embudo de 4 rondas, ranking) · carga CSV `@evolvix/connectors` `parseBulkCandidates` · `PortfolioRun` + cola `portfolio` (BullMQ) o en línea · herramienta de Jarvis `stress_portfolio` · sala `/analisis-masivo` |
| Vigilancia (F8 ✅) | `@evolvix/ops` `portfolioAlerts` (puro) + trabajo `portfolio-watch` (cola `ops`, lunes 07:41 Madrid): el pipeline vuelve a pasar por `evaluatePortfolio`, se compara con la ronda anterior y genera alertas propias |
| Agentes en cola (F9 ✅) | `@evolvix/db` `createAgentRuntime`: la web y Jarvis crean la ejecución `QUEUED` y la cola `agents` (BullMQ, `apps/worker`) la ejecuta; sin Redis, desacoplada en el proceso web. Jarvis delega por el puerto `AgentDispatchPort` y transmite el progreso leyendo la BD |
| Conexiones (F10·E1 ✅) | `@evolvix/ops` `CONNECTIONS` + `connectionsOverview` (puro, solo nombres de variables) + `probeConnection` (comprobación de solo lectura) · contratos de datos `@evolvix/intelligence` `checkContract`/`enforceContract` · `SettlementFieldsError` (TikTok) · `ConnectionCheck` · sala `/conexiones` · `pnpm ops:connections [--probe]` |
| Aprendizaje (F10·E2 ✅) | `@evolvix/gatekeeper` `calibratePolicy` (puro: clasificación ganador/marginal/perdedor, AUC por métrica, sesgo de previsión, propuesta de política versionada con contracción y topes, prueba dentro de la muestra) + `shadowEvaluate` · CSV de resultados `@evolvix/connectors` `parseLaunchOutcomes` · `LaunchOutcome`, `CalibrationRun`, `PolicyActivation` · `activeGatekeeperPolicy` (la política en vigor llega a formulario, análisis masivo, sincronización, agentes y Jarvis) · sala `/aprendizaje` · `pnpm ops:calibrate` |
| Ventas reales (F11·E1 ✅) | `@evolvix/marketplaces` `getOrderMetrics` (SP-API Sales v1) + `gateway.launchSales` (Amazon: unidades, pedidos, ventas y tarifas al precio medio real · TikTok: pedidos liquidados con paginación) · `@evolvix/ops` `buildLaunchReading` (puro: margen con `computeUnitEconomics` del Gatekeeper) + trabajo `launch-sales` (cola `ops`, cada 2 h desde 2026-12-21) · `LaunchTracking`, `SalesReading` · el CEO añade el TACoS → `LaunchOutcome` · recalibra si los resultados cambian · aviso en Jarvis, navegación y webhook · `pnpm ops:sales` |
| Publicidad real (F11·E2 ✅) | `@evolvix/marketplaces` `AmazonAdsClient` (Amazon Ads API: perfiles + informes v3 `spAdvertisedProduct` diarios en gzip, duplicado 425 → mismo informe, sondeo con tope) + `getDailyOrderMetrics` (Sales API por día en la zona horaria del anunciante) · bloque `advertising` de `launchSales` (últimos 90 días completos o desde el lanzamiento) · `buildLaunchReading` → ACOS en el borrador y TACoS sugerido (gasto / ventas sin IVA de los mismos días) · el CEO confirma con un clic · conexión «Amazon Ads API» con prueba de perfiles |
| Arranque (F12·E1 ✅) | `@evolvix/ops` `runReadiness` + evaluadores puros (`assessAmazonView`, `assessTikTokSettlements`, `assessWalmartItems`, `assessAds`, `assessScrapers`, `assessHelium10`; política `evolvix-readiness-2026.12`) · muestras de solo lectura del gateway (`tiktokSettlementSample`, `walmartSample`, `adsSample`) · `ReadinessCheck` (nombres de campos y hallazgos, nunca valores) · «Comprobar datos» / «Comprobar arranque» en `/conexiones` · `pnpm ops:readiness [FUENTE…]` |
| Capturas (F12·E2, en curso) | `@evolvix/marketplaces` `capturingTransport` + `anonymizeCapture` (política `evolvix-capture-2026.12`: sin cabeceras ni parámetros de firma, tokens «REDACTED», ids de la cuenta seudonimizados con la misma forma en cuerpos, rutas y consultas, datos personales tapados, volúmenes privados × un factor no guardado, bloqueo `CaptureLeakError` si queda una clave) · opciones `wrap` y `recordings` de las factorías (marketplaces e inteligencia) · `pnpm ops:readiness --record` / `--replay=<carpeta>` |
| Puesta en marcha (F12·E3) | `@evolvix/ops` `assessPreflight` + `goLivePlan` (puros, política `evolvix-golive-2026.12`) · `@evolvix/db` `createGoLiveRuntime` (BD, migraciones, pgvector, Redis, acceso, LLM, datos de demostración; ruta de 9 pasos hasta el primer nicho real) · acceso por contraseña (`middleware.ts` + `lib/session.ts`: cookie HMAC-SHA256 de 12 h, obligatorio en LIVE) · sala `/puesta-en-marcha` · `pnpm ops:preflight` · `Dockerfile` + `docker-compose.prod.yml` (Postgres, Redis, migraciones, web, worker, herramientas y HTTPS con Caddy) · `pnpm db:seed --essentials` (por defecto en LIVE) |
| Multimercado (F13 ✅) | formulario del nicho con «Otros mercados» (`lib/candidate-form.ts`: campos `m_<MP>_*`, arancel heredado solo dentro de la misma aduana) → un `CandidateInput` con todos los mercados; M11 y la economía por mercado sin cambios en el motor |
| Mejora continua (F14 ✅) | `@evolvix/ops` `auditImprovements` + `reconcileImprovements` (puros, política `evolvix-improve-2026.12`: agentes y scouts que fallan, contratos de datos, formatos reales que difieren, sesgo de previsión, decisiones esperando, alertas repetidas, trabajos que fallan, datos que faltan, evaluaciones antiguas) · `@evolvix/db` `createImprovementRuntime` · `ImprovementFinding`, `ImprovementRun` · el worker audita cada 15 min · sala `/mejora-continua` · `pnpm ops:improve [--json]` · agente de código cada 6 h (`docs/mejora-continua.md`): una mejora por pasada en una rama, nunca fusiona |
| Piloto automático (F15 ✅) | `@evolvix/ops` `planAutopilotCycle` + `ceoInbox` + `autopilotReport` + `automationCatalog` (puros, política `evolvix-autopilot-2026.12`) · `@evolvix/db` `createAutopilotRuntime` (misión del enjambre en rotación, re-evaluación, turno de Jarvis con los 6 agentes) · `AutopilotSetting`, `AutopilotCycle` · el worker corre un ciclo cada 30 min (F17; antes 60) · sala `/configuracion` (interruptor, temas, bandeja del CEO, tareas automáticas, 13 conexiones) · `pnpm ops:autopilot [--plan\|--pause\|--resume]` |
| CEO delegado (F16 ✅) | `@evolvix/ops` `planDelegatedDecisions` (puro, política `evolvix-delegation-2026.12`) · `createAutopilotRuntime` `decide` / `delegatedLog` / `revertDecision` · `AutopilotSetting.delegated` (por defecto sí) · desde `2026.12.1` solo aprueba lo que supera los filtros del Top 5 de hoy, `AutopilotCycle.decisions` · sección «CEO delegado» en `/configuracion` (reglas, decisiones con motivo, «Deshacer», aplazadas) · `pnpm ops:autopilot --delegate\|--no-delegate` |
| Top 5 y marcas (F17 ✅) | `@evolvix/ops` `dailyTopPicks` + `brandArchitecture` + `winnersLines` (puros, política `evolvix-winners-2026.12`) · `@evolvix/db` `createWinnersRuntime` (pipeline → `evaluatePortfolio` → filtros → marcas) · `WinnersReport` (uno por día local) · acción `WINNERS` del piloto (primer ciclo desde las 06:00) · departamento `PLATFORM` en el organigrama · sala `/ganadores` · `pnpm ops:winners [--json]` |
| Usuarios y auditoría (mejora 10 ✅) | `@evolvix/db` `createAccessRuntime` (usuarios con scrypt, roles OWNER/OPERATOR/VIEWER, `AuditEvent`, `summarizeArgs` sin secretos) · sesión v2 firmada con el usuario y su rol (`lib/session.ts`) · `lib/roles.ts` (`requestAllowed`, salas solo del propietario) · `lib/guard.ts` (cada server action: rol + evento de auditoría) · salas `/usuarios` y `/auditoria` · salida por `POST /salir` |
| IA de OpenAI y Hostalia (2026-12-09 ✅) | `@evolvix/agents` `OpenAIProvider` (traduce el formato interno de bloques texto/`tool_use`/`tool_result` a Chat Completions y vuelta; streaming SSE con llamadas a funciones por fragmentos; reintentos 429/5xx con `Retry-After`; `reasoning_effort` solo con `EVOLVIX_LLM_REASONING=on`) + `llmVendor` + `probeOpenAI` (GET `/models/{id}`, sin prompt) · `@evolvix/jarvis` `OpenAIEmbedder` (`dimensions` = 1024) · conexiones `OPENAI` y `EMBEDDINGS` · `deploy/hostalia/ia.sh` (pide la clave sin mostrarla, la guarda en `.env.production` 600, reinicia y prueba) |
| Director de Proyecto (2026-12-10 ✅) | `@evolvix/ops` `planProject` + `directorPlan` + `lotForBudget` + `directorLines` + `teamVerdict` / `directorOrders` / `directorTeam` (puros, política `evolvix-director-2026.12.2`: equipo 24/7, veto, encargos, venta en Amazon US con marca en la USPTO; reserva, muestras, inspección, plazos, ritmo de ventas por escenario, PPC de lanzamiento + TACoS, criterio de éxito) · `@evolvix/db` `createDirectorRuntime` (pipeline → `evaluatePortfolio` → filtros del Top 5 → plan) · `DirectorPlan` · acción `WINNERS` del piloto recalcula el plan · nodo `PROJECT_DIRECTOR` (nivel 2, reporta a Jarvis) · sala `/director` (presupuesto, lote, PPC, curva de caja, calendario, plan de acción) · `pnpm ops:director` |
| Mesa de lanzamiento (2026-12-10 ✅) | `@evolvix/ops` `launchDesk` (puro, política `evolvix-launchdesk-2026.12`: estrés arancelario sobre el lote real y colchón por bisección, ISF/IOR/agente/fianza/documentos con fecha, negociación del MOQ con borrador al proveedor, marca USPTO con abogado de EE. UU. y Brand Registry, impuestos (sales tax por Amazon, W-8BEN-E, convenio, beneficio tras IS de referencia), especialistas por sector con su playbook y los requisitos de compliance; logística: m³, peso facturable, flete, FCL, mercancía peligrosa; calidad: muestra AQL y defectos de las reseñas a corregir) · `ProjectPlan.desk`, pasos con `agent` · organigrama de 33 nodos (6 Heads que reportan al Director y 7 agentes) · Jarvis `project_plan` (`JarvisData.projectPlan`) + especialistas dinámicos en el equipo · tarjeta «Mesa de lanzamiento» en `/director` |
| Control de riesgo e informe del nicho (2026-12-11 ✅) | `@evolvix/ops` `rigorReview` + `stressCandidate` + `dataQuality` (puros, política `evolvix-rigor-2026.12`: tornado de 7 imprevistos sobre el plan completo, caso pésimo, rejilla 2^7 = 128, calidad del dato MEDIDO/DECLARADO/REFERENCIA/FALTA, ACOS al CPC de mercado; bloquea o avisa) dentro de `directorPlan` (`evolvix-director-2026.12.3`, `ProjectPlan.rigor`, un bloqueo veta) · `nicheDossier` (puro, `evolvix-dossier-2026.12`: por qué este nicho con las 12 métricas, mercado y competencia del Xray, hueco de las reseñas, números y riesgo, marcas y sub-nichos, por qué no los otros) · `@evolvix/marketplaces` `gateway.catalogImages` (fotos de la competencia, solo catálogo) · `createDirectorRuntime().dossier()` · tarjeta «Control de riesgo» en `/director` y sala `/director/informe` (imprimible) |
| Estudio y mando en vivo (2026-12-12 ✅) | `@evolvix/ops` `creativeStudio` (puro, `evolvix-studio-2026.12`: promesas de los defectos corregibles, listing en inglés con keywords por volumen y límites de Amazon, claims solo con certificado OBTAINED, canales y KPI del plan, paleta por sector, 7 imágenes con medidas reales, A+, packaging, vídeo, calendario con fechas) + `liveBoard`/`binCounts` (puros, `evolvix-live-2026.12`) · `@evolvix/db` `createDirectorRuntime().studio()` + `createLiveRuntime().snapshot()` · nodos `HEAD_MARKETING`/`HEAD_DESIGN` + 6 agentes (41 en el organigrama) · SSE `GET /api/live` · tema claro por defecto y oscuro opcional (`globals.css`, `.panel`, `LiveClock`, `LiveBoard`; la navegación pasó al armazón v3) · salas `/` y `/director/estudio` |
| Contacto con proveedores (2026-12-12 ✅) | `@evolvix/ops` `planOutreach` + `parseSupplierReply` + `matchShare` (puros, `evolvix-outreach-2026.12`: coincidencia por términos del nombre y de las keywords del nicho, filtros de confianza/años/MOQ/coste, ranking, RFQ en inglés, recordatorios a 3 días ×2, cierre, 10 envíos al día, muestras de AliExpress) · `@evolvix/db` `createOutreachRuntime` (run, recordReply, overview; la respuesta con precio pasa a `SUPPLIER_QUOTES`) · `SupplierThread` (migración `supplier_outreach`) · acción `OUTREACH` en cada ciclo del piloto · webhook de salida `EVOLVIX_OUTREACH_WEBHOOK_URL` (LIVE) y de entrada `POST /api/proveedores/respuesta` (`EVOLVIX_OUTREACH_INBOUND_TOKEN`) · nodo `SUPPLIER_OUTREACH` (42) · sala `/proveedores` · centro de mando con `SwarmNetwork`, `CountUp`, `Ticker` y `LiveBoard.autonomy` · sistema de movimiento en `globals.css` (respeta `prefers-reduced-motion`) |
| El Cerebro (2026-12-12 ✅) | `@evolvix/ops` `brainThink` + `keyResults` + `learnSkills` + `commandPlan` (puros, `evolvix-brain-2026.12`: 8 resultados clave ponderados, cuello de botella = máx. peso × hueco, órdenes por regla con prioridad × tasa aprendida (contracción a 0,5 con peso 3), puertas de 6 h, 4 órdenes por ciclo, órdenes PERSONA) · `@evolvix/db` `createBrainRuntime` (facts, think, record, overview) · `BrainCycle` (migración `brain`) · el ciclo del piloto lo ejecuta el cerebro (`AutopilotAction.brain`) · sala `/cerebro` (`BrainViz`) · `pnpm ops:ads [export.csv] [--demo] [--next] [--json]   # Cerebro de anuncios: ronda del producto del Director; con el export de Meta/TikTok lee resultados, ganadores y control
pnpm ops:brain [--json]` |
| Tienda multi-sub-nicho (2026-12-12 ✅) | `@evolvix/ops` `storePlan` + `subNicheOf` + `storeLines` + `budgetForUnits` (puros, `evolvix-store-2026.12`: un líder por sector × sub-nicho, envío consolidado (fijos ÷ k), MOQ y tope de cobertura de 150 días, k máximo con todos los sub-nichos sin pérdida en el conservador, comparación 1…k, una marca para todos, comprobación de otros marketplaces (mismo stock si es la misma aduana), pendientes PRODUCTO/SIN_DINERO/IDEA, misiones) · `DirectorPlan.plan.store` (sin migración) · `currentBudget` con marketplaces y nicho · temas del piloto en LIVE · sala `/director/tienda` |
| Diseño v3 «Precision» (2026-12-12 ✅) | tipografía Geist (paquete `geist`, local, sin red) · tokens claros y grafito oscuro en `globals.css` (primario tinta, acento turquesa solo como señal, series validadas en los dos temas) · armazón `components/shell/` (`Sidebar` por áreas con sub-salas del Director, `Topbar` con migas de pan, estado, reloj y tema, `CommandPalette` ⌘K / «/») · navegación única en `lib/nav.ts` (`NAV`, `isActive`, `trail`) · tema en la cookie `evx-theme` (servidor, sin parpadeo) · `components/page-header.tsx` (título, una línea, acciones y «Cómo funciona» plegado; `linkButton`) · primitivas `ui/` y `StatTile` reajustadas · degradados, auroras y texto brillante retirados |
| Escáner de catálogo (2026-12-12 ✅) | `@evolvix/intelligence` `scanMarketplaces` (borde de E/S) + `analyzeCatalog` (puro, `evolvix-catalog-2026.12`: une fichas por ASIN y por similitud IDF con el título ancla, sin encadenar; demanda (BSR, ventas TikTok, reseñas Walmart, favoritos Etsy, ventas en China), techo de precio en EE. UU., suelo de origen (Temu, AliExpress, eBay desde CN), margen de cribado con tarifas SP-API o comisión por defecto (sin envío → tope), competencia, arbitraje, amplitud, huecos en Amazon UE, personalización de Etsy, 8 avisos, puntuación 30/25/20/15/10, veredicto CANDIDATO/VIGILAR/DESCARTAR, hash) · proveedores oficiales `EbayBrowseClient` (token de aplicación + `item_summary/search`) y `EtsyClient` (Open API v3 `listings/active`) · `fixtures/catalog.json` (`scripts/build-catalog-fixtures.py`) · `@evolvix/db` `createCatalogRuntime` + `CatalogScan`/`CatalogProduct` (migración `catalog_scan`) · conexiones `EBAY` y `ETSY` (15) · salas `/escaner` y `/escaner/[id]` · `pnpm ops:catalog` |
| Analista de vendedores (2026-12-12 ✅) | `@evolvix/ops` `sellerIntel` + `mergeSameNiches` + `sellerLines` (puros, `evolvix-sellers-2026.12`: vendedor por marca normalizada, nuevos < 12 meses o recién llegados al top 10, inversión por canal con nivel 0-3 o sin dato, FUNCIONA/NO_FUNCIONA/ESTABLE/SIN_SEÑAL por señales entre exports, 11 rasgos con efecto y confianza por el grupo menor, playbook de los nuevos, competencia del nicho (concentración, foso de reseñas, Amazon, anuncios, secuestro, guerra de precios, puerta cerrada; ALTA ≥ 60), productos disputados del pipeline y del escáner, anunciantes de fuera del top, notas de datos) · nichos con la misma primera página fusionados (solapamiento ≥ 0,6) · Xray con `createdAt`/`sellerAgeMonths`/`reviewVelocity` opcionales · `@evolvix/db` `createSellerIntelRuntime` + `SellerIntelReport` (uno por día local; migración `seller_intel`) · acción `WINNERS` del piloto y subida de Xray · nodo `SELLER_ANALYST` (43) · salas `/vendedores` y `/vendedores/[key]` · `pnpm ops:sellers [--json]` |
| Cerebro de anuncios (2026-12-19 ✅) | `@evolvix/ops` `planAdRound` + `analyzeAdRound` + `nextAdRound` + `adResultsFromRows` + `sandboxAdResults` (puros, `evolvix-adbrain-2026.12`: ganchos por plantilla sobre datos medidos (keywords con volumen, defectos corregibles, medidas, precio, cupón), 3 cuerpos, 3 llamadas, ids `H07-M2-C1`, tasas con contracción a la media, intervalo de Wilson, control y retadores con z ≥ 1,96 en compras por impresión, CPA frente al beneficio por unidad) · `@evolvix/db` `createAdBrainRuntime` + `AdBrainRound` (migración `ad_brain`) · sala `/director/anuncios` (hoja CSV para el editor, subida del export, demostración SANDBOX, siguiente ronda) · `pnpm ops:ads` |
| Capacidad del servidor (2026-12-19 ✅) | `@evolvix/ops` `capacityPlan` + `queueConcurrency` + `capacityLines` (puros, `evolvix-capacity-2026.12`: copias de la web (1 por 2 vCPU, máx. 8), concurrencia por cola, heap de Node, pool de Prisma por proceso (`EVOLVIX_DB_POOL` → `connection_limit`, `pooled`), Postgres (25 %/75 % de su memoria, paralelismo, SSD, WAL, `max_connections`), Redis `noeviction`) · `docker-compose.prod.yml` con réplicas de la web, parámetros `PG_*` y `REDIS_MAXMEMORY` · `deploy/Caddyfile` (zstd/gzip, HTTP/3, reparto `least_conn` entre réplicas por DNS, SSE sin búfer, caché de `/_next/static`) · `deploy/aws/potencia.sh` (detecta la máquina, escribe `.env`/`.env.production` y reinicia; el instalador lo ejecuta) · `pnpm ops:capacity` |
| Mercados por país (2026-12-20 ✅) | `@evolvix/ops` `MARKET_SPACES` (9 espacios: Todos, EE. UU., Portugal, Reino Unido, UE, España, Alemania, Francia, Italia; foco EE. UU. y Portugal) + `allowedMarkets` + `resolveMarket` + `inMarket`/`productInMarket` + `marketCards` (puros, `evolvix-markets-2026.12`: 8 espacios con sus marketplaces, divisa y aduana; propietario o lista vacía = todos) · `User.markets` (migración `user_markets`) · `@evolvix/db` `createMarketsRuntime` (recuentos exactos por mercado) · `OpsRepo.alerts({ marketplaces })` y `alertCounts(marketplaces)` (contador del menú) · cookie `evx-market` validada en el servidor (`lib/market.ts` `currentMarket`) · `MarketSwitcher` en la barra lateral y en ⌘K · `MarketScope` en las salas filtradas · sala `/mercados` · casillas de países en `/usuarios` · **Director y Cerebro por país**: `MARKET_TARGETS` + `marketTarget` + `marketplaceLabel` (puros) · `DirectorPlan.market` (migración `director_market`) · `createDirectorRuntime` `run(…, market)`, `runAll` (global + un plan por país con productos evaluados en su Amazon, una sola lectura del pipeline), `latest`/`history`/`currentBudget`/`team`/`studio`/`dossier` por mercado · `createBrainRuntime` `facts`/`think`/`overview` por mercado · `pnpm ops:director --mercado=DE` · `pnpm ops:brain --mercado=UK` · **llevar a otro país**: `EXPAND_POLICY` + `expansionOption` + `expandCandidate` + `expansionTargets` (puros, `evolvix-expand-2026.12`) · `createExpansionRuntime` (`options`, `expand`; evaluación nueva `market:<KEY>:<origen>`, sin mover la etapa) · acción `WINNERS` del piloto (antes del Top 5) · tarjeta «Llevar productos a …» en `/director` · `pnpm ops:expand` |
| Prudencia y responsables (2026-12-21 ✅) | `@evolvix/ops` `prudenceReview` + `simulateLot` + `testLotUnits` + `latinHypercube`/`seededRandom`/`triangular` (puros, `evolvix-prudence-2026.12`: 400 futuros por lote, 7 factores triangulares sesgados en contra, 15 % de fracasos (ventas al 5–25 %), CVaR 95 %, P(pérdida), P(ROI ≥ 30 %), caja a tiempo, histograma, sensibilidad de Spearman; lote de prueba de 45 días del conservador (100–300 uds, +15 % de fábrica, por avión) solo si arriesga menos; bloquea si el riesgo de cola supera lo aceptable o > 20 % de futuros pierden) dentro de `directorPlan` (`ProjectPlan.prudence`, `DirectorBudget.maxLossEur`, `DirectorInput.allowUnitLoss`) · `headsRound` + `headsLines` (puros, `evolvix-heads-2026.12`: 7 responsables, SÍ/NO/DUDA con motivo y datos, veto de Producto, Legal y Riesgo, cambios frente a la ronda anterior) · `@evolvix/db` `createHeadsRuntime` (`facts` desde `createDirectorRuntime().facts()`, `round`, `tick`, `due`, `latest`, `history`, `productHistory`) + `HeadsRound` (migración `heads_rounds`) · el worker vota cada hora (independiente del piloto) · CEO delegado `evolvix-delegation-2026.12.3` (`respectHeadsTable`) · salas `/responsables` y tarjeta «Prudencia» en `/director` · `pnpm ops:heads` |
| Control de misión (2026-12-21 ✅) | `@evolvix/ops` `missionBoard` (puro, `evolvix-mission-2026.12`: 10 canales por minuto en la última hora frente a la anterior, lecturas con su cambio y si es mejor o peor, estado de cada puesto EN_CURSO/ACTIVO/GUARDIA/FALLO/ESPERA desde sus filas (`MISSION_POLICY.sources`), estado general NOMINAL/ATENCIÓN/ALERTA, votación GO/NO-GO, cuentas atrás, registro) · `@evolvix/db` `createMissionRuntime` (una foto compartida entre pantallas cada 1,5 s; latencia de la BD, carga y memoria medidas) · SSE `GET /api/mision` cada 2 s · sala `/mision` (oscura siempre: clase `.mc-dark`; pantalla completa) · **ventas y dinero**: `moneyBoard` (puro, `evolvix-money-2026.12`: lecturas acumuladas por lanzamiento → lo vendido entre dos lecturas, beneficio con la economía real por unidad, tras publicidad solo si la ventana cubre el lanzamiento, stock a coste y caja de reposición; totales por divisa, nunca mezcladas) + plan global del Director · `launch-sales` cada 2 h (`launchSalesEveryMinutes`) con recalibración como mucho cada 24 h (`salesCalibrationEveryHours`) |
| Claves, mantenimiento y equipos por mercado (2026-12-21 ✅) | `@evolvix/ops` `credentialCatalog` + `credentialProblem` + `overlayCredentials` (puros, `evolvix-credentials-2026.12`: variables de cada `ConnectionDef` + ajustes; reservadas BD, Redis, modo, acceso, sesión y clave del panel; secretas por nombre) · `maintenancePlan` (puro, `evolvix-maintenance-2026.12`: comprobar al cambiar las claves, cada 6 h, reintento de fallos cada 60 min, formato cada 24 h, 4 + 2 por ronda; equipo con su estado) · `squadPlan` (puro, `evolvix-squads-2026.12`: 7 equipos, foco cada 2 h, resto cada 8 h, uno por ciclo, Portugal mira amazon.es) dentro de `planAutopilotCycle` (`MISSION` con `squad` y `markets`) · `@evolvix/db` `createVaultRuntime` (AES-256-GCM, `EVOLVIX_VAULT_KEY` o el secreto de sesión; `apply` sobre el entorno de arranque) + `createMaintenanceRuntime` (`tick`, `due`, `overview`) · `Credential`, `MaintenanceRun` (migración `credentials_maintenance`) · `apps/web/instrumentation.ts` y el worker aplican las claves cada 30 s; ronda de mantenimiento cada 5 min · el notificador lee el webhook en cada envío · departamentos `MARKETS` (`HEAD_MARKETS` + `SQUAD_*`) y `MAINTENANCE` (56 nodos) · sala `/claves` (solo propietario) y tabla de equipos en `/mercados` · `pnpm ops:maintenance [--plan] [--json]` |
| Infra local | `docker-compose.yml` (pgvector/pgvector:pg16 + redis:7) |

## 4. Estructura del monorepo

```
evolvix/
├── CLAUDE.md                     # esta memoria
├── package.json                  # scripts raíz (test, typecheck, demo)
├── pnpm-workspace.yaml
├── tsconfig.base.json
├── docker-compose.yml            # Postgres+pgvector, Redis
├── docs/mejora-continua.md       # F14: protocolo del agente de código (cada 6 h, una mejora por pasada en su rama)
├── Dockerfile · docker-compose.prod.yml · .env.production.example   # F12·E3: servidor (web, worker, migraciones, HTTPS)
├── render.yaml · deploy/render/README.md   # Render: un clic crea web, worker, Postgres y Redis; cada push a la rama se publica solo
├── deploy/Caddyfile              # HTTPS, compresión y reparto entre las copias de la web
├── deploy/aws/                   # README.md (Lightsail + RDS, paso a paso; servidor potente) · lanzar.sh (EC2 en un comando desde CloudShell: S3, rol, IP fija, 80/443, instalación sin preguntas, copia diaria del disco) · potencia.sh (usa toda la máquina) · migrar-a-rds.sh (Docker → RDS con comprobación de filas y vuelta atrás automática) · auto-actualizar.sh (arrastrar el zip al bucket S3 → el servidor se actualiza solo en ≤ 5 min)
├── deploy/hostalia/              # db.sh (funciones de base de datos: Docker o externa) · instalar.sh (Docker, cortafuegos, secretos generados en el servidor, HTTPS, copia diaria) · ia.sh (clave de OpenAI y modelos) · actualizar.sh · copia.sh · captura.sh (F12·E2) · guía
├── .env.example
├── apps/
│   ├── worker/                   # F5 ✅ BullMQ: `pnpm worker` (trabajos + tareas programadas), cli.ts (ops:sync, ops:briefing, ops:study, ops:swarm, ops:portfolio, ops:watch)
│   └── web/                      # F2-F5 ✅ Next.js 15 (App Router) — Command Center, Panel, Nichos, Evaluaciones, Agentes, Alertas, Operaciones
│       ├── app/                  #   /  ·  /nichos  ·  /nichos/[id]  ·  /evaluaciones/[id](/json)
│       │   │                     #   /productos (imágenes + estudio 6 Amazon)  ·  /productos/[id] (galería, tabla, ASIN)
│       │   │                     #   /agentes  ·  /agentes/[id] (informe + consultas + traza)
│       │   │                     #   F6: /sala-de-juntas · /radar · /sourcing (Pantalla 3) · /laboratorio (Pantalla 5)
│       │   │                     #   F10: /conexiones · /aprendizaje (resultados reales, propuesta, decisión del CEO)
│       │   │                     #   F14: /mejora-continua (lista priorizada, aceptar/descartar, auditar ahora)
│       │   │                     #   F15: /configuracion (piloto automático, temas, bandeja del CEO, tareas automáticas, 13 conexiones)
│       │   │                     #   F17: /ganadores (Top 5 del día con evidencia y riesgos, marcas por sector, 7 días)
│       │   │                     #   Director: /director (plan de la primera inversión: lote, PPC, caja por escenario, calendario, plan de acción, control de riesgo)
│       │   │                     #   · /director/informe (informe del nicho con fotos, imprimible)
│       │   │                     #   · /director/anuncios (cerebro de anuncios: ganchos × cuerpos × llamadas, resultados, control y siguiente ronda)
│       │   │                     #   F12: /puesta-en-marcha · /acceso (contraseña; middleware.ts protege todo lo demás)
│       │   │                     #   Mejora 10: /usuarios · /auditoria (solo propietario) · /salir (POST, cierra la sesión)
│       │   │                     #   Escáner: /escaner (barrido, cobertura, productos uno a uno) · /escaner/[id] (análisis de un producto)
│       │   │                     #   Claves: /claves (panel de claves cifradas, equipo de mantenimiento, estado de cada fuente; solo propietario)
│       │   │                     #   Control de misión: /mision (todo en directo cada 2 s, pantalla completa)
│       │   │                     #   Responsables: /responsables (sí, no o duda de los 7 jefes por producto, cada hora; rondas guardadas)
│       │   │                     #   Mercados: /mercados (una tarjeta por país; el selector del menú filtra Nichos, Productos, Alertas y Top 5)
│       │   │                     #   Vendedores: /vendedores (lecciones, nuevos, competencia por nicho, todos, disputados) · /vendedores/[key]
│       │   │                     #   F7: /analisis-masivo (lote CSV / pipeline → embudo, estrés, ranking, rondas, promoción)
│       │   ├── jarvis/           #   Command Center: chat en streaming, agentes en vivo, briefing,
│       │   │                     #   memoria · F6: Managers, enjambre en vivo, Kanban Aprobar/Más datos/Descartar,
│       │   │                     #   misiones lanzadas desde el chat, brief del Head of Supply
│       │   ├── api/jarvis/       #   POST → NDJSON de JarvisEvent (un turno de Jarvis)
│       │   ├── nichos/actions.ts #   server actions: crear nicho, subir informe, evaluar
│       │   └── agentes/actions.ts#   enviar una evaluación a un agente (en cola, F9) · reintentar
│       ├── lib/agents.ts         #   runtime + AgentRunsRepo, contexto desde la evaluación
│       ├── lib/jarvis.ts         #   JarvisCore sobre la BD, datos del Command Center, recordDecision
│       ├── lib/candidate-form.ts #   formulario → CandidateInput (puro, testeado) · F13: mercados adicionales
│       ├── lib/niche.ts          #   servicio: subida a su casilla, vista del nicho, señales
│       ├── components/           #   ui/ (estilo shadcn), charts/ (Recharts), verdict-badge · shell/ (barra lateral, barra superior, ⌘K) · page-header.tsx
│       ├── lib/nav.ts            #   v3: mapa de salas por áreas (menú, migas de pan y ⌘K salen de aquí)
│       └── e2e/smoke.cjs         #   smoke test Playwright contra la app arrancada
├── services/
│   └── agents/                   # reservado (servicios Python si alguna vez hacen falta)
├── packages/
│   ├── intelligence/             # F6 ✅ Enjambre de inteligencia de mercado (ver §11)
│   │   ├── src/policy.ts         #   evolvix-intel-2026.12: curvas de puntuación, léxicos (hooks, ángulos, ofertas,
│   │   │                         #   compliance), fiabilidad de fuentes, umbrales de ruido, reglas de conflicto y de Jarvis
│   │   ├── src/types.ts          #   IntelligenceReport · ManagerBrief · Opportunity · SwarmEvent (zod)
│   │   ├── src/hierarchy.ts      #   organigrama de 3 niveles (fuente de verdad; la tabla AgentHierarchy lo refleja)
│   │   ├── src/connectors/       #   providers/ (apify · brightdata · meta-graph) · tiktok · meta · factory · presence · factory.ts
│   │   ├── src/analysis/         #   text (normalización, IDF, hooks, ángulos, ofertas) · tiktok · meta · factory · arbitrage · match
│   │   ├── src/scouts/           #   TikTok & Viral Spy · Meta Ads Spy · Alibaba/1688 Radar · Arbitraje · Hunter (Helium 10)
│   │   ├── src/managers/         #   Head of Market Intelligence (consolidación, conflictos, ruido)
│   │   │                         #   · product-supply.ts: Head of Product & Supply Chain (Sourcing + CFO + Compliance)
│   │   │                         #   · product-growth.ts: Head of Growth & Launch (Listing + Media Buyer)
│   │   ├── src/reviews.ts        #   mejora 3: reseñas de la competencia por Apify (contrato AMAZON_REVIEWS, SANDBOX fixtures/reviews.json)
│   │   ├── src/catalog.ts        #   escáner de catálogo: scanMarketplaces (barrido) + analyzeCatalog (puro, producto a producto)
│   │   ├── src/sourcing.ts       #   Pantalla 3: cotizaciones × marketplaces con el Gatekeeper, FDA/CE con evidencia, fábricas del radar
│   │   ├── src/jarvis-review.ts  #   nivel 3: VALIDAR / PEDIR MÁS DATOS / DESCARTAR por oportunidad
│   │   ├── src/engine.ts         #   SwarmEngine: plan → Promise.allSettled de los scouts → manager → Jarvis
│   │   ├── src/store.ts          #   SwarmStore (puerto) · memory-store.ts
│   │   ├── fixtures/             #   respuestas grabadas (Apify, Meta, Bright Data, SP-API) de los nichos SANDBOX
│   │   └── scripts/              #   build-intel-fixtures.py (datasets + imágenes) · demo.ts (pnpm swarm:demo)
│   ├── marketplaces/             # F5 ✅ Conectores oficiales
│   │   ├── src/http.ts           #   Transport (puerto), fetch con reintentos 429/5xx + Retry-After
│   │   ├── src/amazon/           #   endpoints/ids · lwa.ts · sp-api.ts (catálogo, ofertas, fees, ventas) · map.ts
│   │   │                         #   · ads.ts (F11·E2: Amazon Ads API, perfiles e informes v3 de Sponsored Products)
│   │   ├── src/tiktok/           #   sign.ts (HMAC-SHA256) · client.ts (tokens, tiendas, producto, finanzas) · map.ts
│   │   ├── src/walmart/          #   client.ts (token client-credentials, búsqueda) · map.ts
│   │   ├── src/fees.ts           #   rateCardQuote + applyFeeQuotes (precedencia: real > tabla > input vacío)
│   │   ├── src/gateway.ts        #   MarketplaceGateway.sync(listing) → observación + tarifa + errores por paso;
│   │   │                         #   amazonMarketView(asin, mp) → presencia, imágenes, ofertas, tarifas a la Buy Box
│   │   ├── src/factory.ts        #   LIVE (credenciales por canal) / SANDBOX (ReplayTransport); `wrap` y `recordings` (F12)
│   │   ├── src/capture.ts        #   F12·E2: captura anonimizada de respuestas reales → grabaciones reproducibles
│   │   ├── fixtures/             #   respuestas grabadas con la forma de la API (2 días: 05-12 y 06-12)
│   │   │                         #   + amazon-global.json (4 ASIN × 6 Amazon; generado por scripts/build-amazon-global.py,
│   │   │                         #   que también dibuja las imágenes SANDBOX en apps/web/public/sandbox/amazon/)
│   │   │                         #   + amazon-sales.json (F11: getOrderMetrics + tarifas al precio medio; scripts/build-amazon-sales.py)
│   │   │                         #   + amazon-ads.json (F11·E2: perfiles e informe spAdvertisedProduct de Amazon Ads; scripts/build-amazon-ads.py,
│   │   │                         #     que también escribe en amazon-sales.json las series diarias de la Sales API)
│   ├── ops/                      # F5 ✅ Operaciones
│   │   ├── src/policy.ts         #   evolvix-ops-2026.12: cron (Europe/Madrid), cola, umbrales de alertas
│   │   ├── src/alerts.ts         #   reglas puras (observación, tarifas, evaluación, sync) + reconcile
│   │   ├── src/refresh.ts        #   re-evaluación con las tarifas frescas (Gatekeeper)
│   │   ├── src/study.ts          #   estudio de mercado Amazon (puro): plantilla de costes por región, economía por marketplace
│   │   ├── src/matrix.ts         #   Market Matrix (Pantalla 5): Amazon ×6 + Walmart + TikTok con la procedencia de cada cifra
│   │   ├── src/service.ts        #   OpsService: syncMarketplaces, dailyBriefing
│   │   ├── src/queue.ts · bull.ts#   JobQueue: InlineQueue / BullQueue + startWorker + job schedulers
│   │   ├── src/sales.ts          #   F11: buildLaunchReading (ventas → borrador de resultado, procedencia), completeLaunchOutcome
│   │   ├── src/readiness.ts  #   F12: comprobación de arranque (muestra real por fuente frente al formato esperado; evaluadores puros)
│   │   ├── src/golive.ts         #   F12·E3: assessPreflight (servidor) + goLivePlan (ruta al primer nicho real), puros
│   │   ├── src/improvement.ts    #   F14: auditImprovements + reconcileImprovements (mejora continua), puros
│   │   ├── src/autopilot.ts      #   F15: planAutopilotCycle, ceoInbox, autopilotReport, automationCatalog (puros)
│   │   ├── src/delegation.ts     #   F16: planDelegatedDecisions (CEO delegado: reglas de producto, política, oportunidad, resultado)
│   │   ├── src/winners.ts        #   F17: dailyTopPicks (Analista Top 5) + brandArchitecture (Arquitecto de marcas), puros
│   │   ├── src/director.ts       #   Director de Proyecto: planProject/directorPlan (lote que cabe, costes, calendario, PPC, 3 escenarios, plan de acción), puros
│   │   ├── src/launch-desk.ts    #   Mesa de lanzamiento: launchDesk (aranceles, aduanas, compras, logística, calidad, marca, impuestos, especialistas por sector), puro
│   │   ├── src/rigor.ts          #   control de riesgo del Director: rigorReview (tornado, caso pésimo, 128 combinaciones, calidad del dato), puro
│   │   ├── src/shop.ts           #   tienda multi-sub-nicho: storePlan (reparto del stock entre sub-nichos de un nicho, una marca, marketplaces elegidos), puro
│   │   ├── src/dossier.ts        #   informe del nicho: nicheDossier (por qué este nicho, mercado, competencia con fotos, marcas y sub-nichos), puro
│   │   ├── src/ad-brain.ts       #   cerebro de anuncios: planAdRound, analyzeAdRound, nextAdRound (ganchos × cuerpos × llamadas), puros
│   │   ├── src/studio.ts         #   estudio creativo: creativeStudio (Director de Marketing + Director de Diseño), puro
│   │   ├── src/live.ts           #   centro de mando en vivo: liveBoard + binCounts (recuentos exactos por ventanas fijas), puros
│   │   ├── src/markets.ts        #   Mercados por país: espacios, mercados permitidos por usuario, filtros y tarjetas, puros
│   │   ├── src/prudence.ts       #   prudencia del Director: Montecarlo (hipercubo latino, semilla fija), CVaR 95 %, lote de prueba y etapas, puro
│   │   ├── src/mission.ts        #   control de misión: telemetría por minuto, estado de cada puesto, GO/NO-GO, cuentas atrás, puro
│   │   ├── src/credentials.ts    #   panel de claves: qué variables se editan desde la app y cómo se superponen a las del servidor, puro
│   │   ├── src/maintenance.ts    #   agentes de mantenimiento: qué comprobar ahora (claves cambiadas, cada 6 h, reintentos, formato), puro
│   │   ├── src/squads.ts         #   equipos de investigación por país: qué equipo sale ahora y con qué tema, puro
│   │   ├── src/money.ts          #   ventas y dinero en directo del control de misión (lecturas reales, por divisa, plan del Director), puro
│   │   ├── src/heads.ts          #   mesa de responsables: 7 jefes votan SÍ / NO / DUDA por producto cada hora, con motivo y datos, puro
│   │   ├── src/expand.ts         #   llevar un producto a otro Amazon de su aduana con el precio y las tarifas medidos del estudio de mercado, puro
│   │   ├── src/sellers.ts        #   Analista de vendedores: sellerIntel (nuevos, inversión, qué funciona, competencia por nicho), puro
│   │   ├── src/brain.ts          #   El Cerebro: brainThink (percibe, diagnostica, recuerda, decide, ordena) + commandPlan (manda al piloto), puros
│   │   ├── src/outreach.ts       #   Agente de Contacto con Proveedores: planOutreach (fábricas, RFQ, seguimiento) + parseSupplierReply, puros
│   │   ├── src/director-team.ts  #   el equipo 24/7 del Director: teamVerdict (veto), directorOrders (revisión y misión por ciclo), directorTeam (20 nodos), puros
│   │   ├── src/heartbeat.ts      #   mejora 9: assessWorkerHealth (latido del worker), puro
│   │   ├── src/inventory.ts      #   mejora 6: planInventory + inventoryAlerts (cobertura, punto de pedido, pedido sugerido y caja), puros
│   │   ├── src/competitors.ts    #   mejora 5: competitorSeries + competitorAlerts (vigilancia de competidores entre exports de Xray), puros
│   │   ├── src/demand.ts         #   mejora 4: fitBsrCurve + demandSecondOpinion (segunda fuente de demanda), puros
│   │   ├── src/spend.ts          #   mejora 8: spendStatus + spendConfig (topes diarios de Claude y scrapers), puros
│   │   ├── src/portfolio-watch.ts#   F8: portfolioAlerts (finalista perdido/nuevo, colchón estrecho o erosionado, escenario roto)
│   │   ├── src/notifier.ts       #   webhook compatible con Slack (LIVE) / solo en la app
│   │   └── src/store.ts          #   OpsStore (puerto) · memory-store.ts (tests)
│   ├── agents/                   # F3 ✅ Núcleo multi-agente
│   │   ├── src/policy.ts         #   política versionada evolvix-agents-2026.12 (PPC, caja,
│   │   │                         #   afiliados, reglas de listing/claims, léxico de reseñas)
│   │   ├── src/protocol.ts       #   JSON Schema (zod): AgentReport, Finding+evidencia, Action,
│   │   │                         #   Artifact, consulta entre agentes
│   │   ├── src/context.ts        #   AgentContext (candidato, keywords, reseñas, presupuestos)
│   │   ├── src/tools/            #   12 herramientas deterministas: finance.ts (unit economics,
│   │   │                         #   sensibilidad de precio, estrés FX, afiliados, cash flow del
│   │   │                         #   lote, presupuestos) · market.ts (gatekeeper, reseñas,
│   │   │                         #   keywords, lint de listing, compliance, plan PPC)
│   │   ├── src/agents/definitions.ts # 6 agentes: prompt, herramientas y a quién consultan
│   │   ├── src/llm/              #   openai.ts (LIVE, por defecto) · anthropic.ts (LIVE alternativo) · sandbox.ts (playbooks) · factory.ts (llmVendor)
│   │   ├── src/runtime.ts        #   bucle de agente: validación zod, submit_report, consult_agent
│   │   ├── src/store.ts          #   RunStore (MemoryRunStore / AgentRunsRepo en db)
│   │   ├── src/sandbox/          #   fixtures (reseñas, presupuestos) + playbooks por agente
│   │   └── scripts/demo.ts       #   pnpm agents:demo [AGENTE] [--json]
│   ├── jarvis/                   # F4 ✅ JarvisCore
│   │   ├── src/policy.ts         #   evolvix-jarvis-2026.12: léxico de enrutado, memoria, briefing
│   │   ├── src/core.ts           #   turno = AgentRun JARVIS; bucle con herramientas; delega en
│   │   │                         #   paralelo (runs hijos); eventos en streaming (JarvisEvent)
│   │   ├── src/tools.ts          #   search_memory, remember, pipeline_overview, find_products,
│   │   │                         #   get_evaluation, delegate, propose_decision, daily_briefing
│   │   ├── src/memory.ts         #   MemoryStore (puerto) + JarvisMemory + criterios de la política
│   │   ├── src/embedding.ts      #   HashingEmbedder (SANDBOX) · OpenAIEmbedder / VoyageEmbedder (LIVE)
│   │   ├── src/briefing.ts       #   briefing diario (función pura): oportunidades, alertas, pasos
│   │   ├── src/proposals.ts      #   regla de propuesta APPROVE/REJECT/HOLD (el CEO decide)
│   │   ├── src/intent.ts         #   enrutado determinista ES/EN y resolución de producto
│   │   ├── src/llm.ts · sandbox.ts # LIVE (stream Claude) · planificador SANDBOX determinista
│   │   ├── src/data.ts           #   puerto JarvisData (pipeline, evaluaciones, contexto, runs)
│   │   └── scripts/demo.ts       #   pnpm jarvis:demo ["orden"] · pnpm jarvis:briefing
│   ├── gatekeeper/               # F1 ✅ Motor 12-Point Gatekeeper
│   │   ├── src/
│   │   │   ├── types.ts          # contratos de entrada/salida
│   │   │   ├── schema.ts         # validación zod del input
│   │   │   ├── policy.ts         # umbrales y pesos (versionados) de Evolvix
│   │   │   ├── engine.ts         # evaluateCandidate() → GatekeeperResult
│   │   │   ├── math/             # interpolación piecewise, estadística, hash canónico
│   │   │   ├── finance/          # unidades, size tiers, landed cost, unit economics (+ feeSources),
│   │   │   │   └── fee-schedules/#   tablas versionadas: FBA US, perfiles, rate-cards.ts (Walmart referral+WFS, TikTok)
│   │   │   ├── compliance/       # reglas deterministas FDA/CPSC/CE/GPSR/REACH…
│   │   │   ├── metrics/          # m01…m12, una función pura por métrica
│   │   │   ├── calibration/      # F10·E2: policy.ts (evolvix-calibration-2026.12: resultado, muestra, contracción, topes)
│   │   │   │                     #   · engine.ts (calibratePolicy, shadowEvaluate, classifyOutcome, auc, normaliseWeights)
│   │   │   ├── portfolio/        # F7: policy.ts (evolvix-portfolio-2026.12: escenarios, rondas, pesos del ranking)
│   │   │   │                     #   · engine.ts (applyScenario, breakingPoints, evaluatePortfolio, comparePortfolios)
│   │   │   └── sandbox/          # candidatos realistas para modo SANDBOX
│   │   ├── test/                 # Vitest (math, size-tier, finance, compliance, metrics, engine, invariants, portfolio)
│   │   └── scripts/              # demo.ts (pnpm demo, --json) · stress.ts (barrido de 672 variantes: invariantes)
│   ├── connectors/               # F2 ✅ Helium 10
│   │   ├── src/csv.ts            #   parser RFC 4180 (BOM, comillas, ; , tab)
│   │   ├── src/values.ts         #   números US/EU ($1,234.56 · 1.234,56 €), %, booleanos
│   │   ├── src/responsibility.ts #   agentes y su rol
│   │   ├── src/helium10/         #   reports.ts (alias de columnas + dueño), parse.ts
│   │   │                         #   (detección + validación por fila), signals.ts
│   │   │                         #   (→ MarketSignals), client.ts (SANDBOX / API)
│   │   ├── src/bulk/launches.ts  #   F10·E2: CSV de resultados de lanzamientos (alias ES, validación por fila) + fixtures SANDBOX
│   │   ├── src/bulk/candidates.ts#   F7: CSV masivo (57 columnas, alias ES, fila por candidato × marketplace) ⇄ CandidateInput
│   │   ├── scripts/build-launch-fixture.ts # genera fixtures/launches/lanzamientos-sandbox.csv (24 lanzamientos del lote SANDBOX)
│   │   ├── scripts/build-bulk-fixture.ts # genera fixtures/bulk/candidatos-sandbox.csv (15 arquetipos × 4 + 3 filas rotas)
│   │   └── fixtures/helium10/    #   exports realistas Xray, Cerebro, Magnet, Black Box
│   └── db/                       # F1-F2 ✅ Prisma (PostgreSQL + pgvector)
│       ├── prisma/migrations/    #   init · research_projects_imports · agent_runs_trace · jarvis_core · ops_alerts · market_study · swarm_intelligence · opportunity_decisions · portfolio_runs · portfolio_watch · connection_checks · learning_loop · launch_sales · readiness_checks · continuous_improvement · autopilot · ceo_delegation · winners · worker_heartbeat · competitor_watch · users_audit · director_plans · supplier_outreach · brain · catalog_scan · seller_intel · ad_brain · user_markets · director_market · amazon_pt · heads_rounds · credentials_maintenance · user_areas
│       └── src/                  #   Projects/Imports/Evaluations/AgentRuns/Datasets/Decisions repos,
│                                 #   MemoryRepo (pgvector), JarvisDataRepo, OpsRepo, ops-runtime.ts, seed.ts
│                                 #   F7: PortfolioRepo (portfolio.ts) · portfolio-runtime.ts (start, fromPipeline, newRound, promote, pipelineRound)
│                                 #   F9: agent-runtime.ts (enqueue, execute, wait, retry, sweepStale, jarvisDispatch)
│                                 #   F10: connections-runtime.ts (overview, probe, probeAll)
│                                 #   F12: connections-runtime.ts (readiness, checkReadiness, checkAllReadiness; muestras del pipeline)
│                                 #   F12·E3: golive-runtime.ts (preflight, plan) · seed --essentials
│                                 #   F14: improvement-runtime.ts (facts, audit, overview, decide, notice)
│                                 #   F15: autopilot-runtime.ts (facts, cycle, configure, overview, inbox, dailyReport, notice)
│                                 #   F17: winners-runtime.ts (run, today, latest, history, brandThemes)
│                                 #   Director: director-runtime.ts (run, latest, history, currentBudget, orders, team, dossier)
│                                 #   Mejora 10: access-runtime.ts (createUser, authenticate, current, update, list, record, trail)
│                                 #   F10·E2: learning.ts (activeGatekeeperPolicy, record, importCsv, loadSandbox, calibrate, decide, revert)
│                                 #   F11: learning.ts (track, untrack, salesPort, confirmReading, calibrateIfChanged, salesOverview, notice)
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
- `AgentRun` (agente, tarea, modo LIVE/SANDBOX, modelo, versión de política, nicho, evaluación,
  árbol de consultas `parentRunId`, informe JSON, tokens) · `AgentMessage` (cada turno y cada
  llamada de herramienta con su entrada/salida)
- `AgentRun.conversationId` agrupa los turnos de Jarvis (agent `JARVIS`; sus delegaciones son runs hijos)
- `Decision` (APPROVE/REJECT/HOLD del CEO, etapa antes/después, `jarvisRunId` de la propuesta)
- `MemoryEntry` (`vector(1024)` + `embeddingModel` + `sourceKey` único; índice HNSW coseno en SQL)
- `ProductDataset` (reseñas de competencia y cotizaciones pegadas; la última de cada tipo es la activa)
- `OpsRun` (cada trabajo: sincronización o briefing, origen, estado, cifras) · `MarketSnapshot.opsRunId`
  (observaciones de los conectores, con la observación completa en `payload`)
- `FeeQuote` (tarifa por unidad a nuestro precio: fuente SP-API/liquidaciones/tabla, versión, `estimated`)
- `Alert` (clave de deduplicación, gravedad, OPEN/ACKNOWLEDGED/RESOLVED, `stateful`, ocurrencias;
  índice único parcial `Alert_active_key` en SQL) · `BriefingRecord` (briefing generado + entrega)
- **F6** `AgentHierarchy` (nodo del organigrama: clave, nivel 1-3, rol, a quién reporta) · `SwarmMission` (consulta,
  palabras clave, mercados, nicho, estado, modo, resultado de Jarvis) · `SwarmTask` (agente × misión, nivel, tarea padre,
  estado QUEUED/RUNNING/SUCCEEDED/FAILED/SKIPPED, progreso 0-1, mensaje) · `SwarmEvent` (id serial = cursor del stream,
  tipo, datos) · `IntelligenceReport` (informe de un scout: items normalizados, hallazgos, llamadas, hash) ·
  `ManagerBrief` (Executive Brief del manager: oportunidades, conflictos y resolución, ruido descartado)
- `MarketStudy` (estudio de mercado Amazon: ASIN, imágenes, filas por marketplace, resumen, mejor mercado, evaluación usada)
  · `Product.referenceAsin` (ASIN de referencia del estudio; si falta, el del listing Amazon, US primero)
- **F6·E2** `OpportunityDecision` (decisión del CEO sobre una oportunidad del enjambre en el Kanban: APPROVE/MORE_DATA/DISCARD,
  propuesta de Jarvis en ese momento, puntuación, nicho `Radar · …` si se aprueba; historial, cuenta la última por clave).
  El `SupplyBrief` del Head of Supply se guarda en la salida del run de Jarvis (`output.briefs`) y las misiones lanzadas
  desde el chat en `output.missions`.
- **F7** `PortfolioRun` (análisis masivo: nombre, origen CSV/PIPELINE/ROUND, archivo, estado, versiones de política, `inputHash`,
  candidatos de entrada, errores de carga por fila, resultado completo de `evaluatePortfolio`, `previousRunId` = ronda anterior)
- **F10** `ConnectionCheck` (comprobación de solo lectura de una fuente: clave, ok/fallo/sin comprobar, modo, detalle, latencia,
  subcomprobaciones; nunca secretos)
- **F10·E2** `LaunchOutcome` (resultado real de un producto lanzado × marketplace: unidades, precio, margen, TACoS, ROI, ACOS,
  valoración, devoluciones, coste aterrizado; instantánea del input de la evaluación en la que se basó la decisión; único por
  candidato × marketplace) · `CalibrationRun` (resultado completo de `calibratePolicy`, sombra sobre el pipeline, estado
  PROPOSED/NO_PROPOSAL/ACCEPTED/REJECTED/SUPERSEDED y decisión del CEO) · `PolicyActivation` (política del Gatekeeper en vigor,
  completa, con la versión del código sobre la que se calibró)
- **F11·E1** `LaunchTracking` (lanzamiento que el CEO sigue: producto × marketplace, id externo propio, fecha, activo) · `SalesReading`
  (lectura semanal: periodo, unidades, pedidos, ventas, precio medio, margen y ROI con las tarifas reales, estado READY/INCOMPLETE/FAILED,
  la lectura completa con procedencia; `confirmedAt` + `tacos` + `outcomeId` cuando el CEO la convierte en `LaunchOutcome` con fuente
  `SALES_API`) · `OpsJobKind.LAUNCH_SALES`
- **F11·E2** sin migración: la publicidad leída (estado, ventana, gasto, ventas atribuidas, ACOS, TACoS sugerido) viaja en
  `SalesReading.payload` (`advertising`, `suggestedTacos`); `SalesReading.tacos` sigue siendo el que confirma el CEO
- **F12·E1** `ReadinessCheck` (comprobación de arranque de una fuente: estado READY/MISMATCH/INCONCLUSIVE/FAILED/NOT_CONFIGURED, modo,
  `production` = LIVE y READY, resumen, muestra, hallazgos esperado/llegó/arreglo, **nombres** de los campos recibidos, versión de política)
- **F14** `ImprovementFinding` (mejora del backlog, una por clave: regla, área, tipo CODE/DATA/POLICY/DECISION, gravedad, prioridad 0-100,
  propuesta, responsable, evidencia; OPEN/ACCEPTED/DISMISSED/RESOLVED, ocurrencias, nota del CEO) · `ImprovementRun` (cada auditoría: origen,
  modo, cifras nuevas/reabiertas/resueltas, error)
- **F15** `AutopilotSetting` (una fila `autopilot`: interruptor, temas de investigación, nota) · `AutopilotCycle` (cada ciclo: plan puro,
  resultado por acción con ids de misión/evaluación/turno de Jarvis, cifras, informe diario con su fecha local)
- **F16** `AutopilotSetting.delegated` (el CEO delegó las decisiones; por defecto sí) · `AutopilotCycle.decisions` (decisiones del CEO
  delegado en el ciclo; el plan de delegación y lo aplazado van en `plan.delegation`). Las decisiones se guardan donde siempre (`Decision`
  con `decidedBy = "CEO delegado (piloto automático)"`, `OpportunityDecision`, `CalibrationRun`, `SalesReading` → `LaunchOutcome`)
- **F17** `WinnersReport` (uno por fecha local Europe/Madrid: Top 5 con evidencia y riesgos, productos excluidos por filtro, propuestas de
  marca, versiones de política; recalcular el mismo día lo sustituye)
- **Director** `DirectorPlan` (cada plan: fecha local, origen, modo, versiones de política, estado LISTO/CONDICIONAL/ESPERAR/SIN_CANDIDATOS,
  presupuesto de producto, tope de PPC, extras de lanzamiento, producto elegido, plan completo, quién lo pidió; migración `director_plans`)
- **Mejora 9** `WorkerHeartbeat` (una fila `worker`: arranque, último latido, modo, versión, `downNotifiedAt` del aviso de caída)
- **Mejora 10** `User` (correo único, nombre, rol OWNER/OPERATOR/VIEWER, hash scrypt, activo, último acceso, creado por) · `AuditEvent` (instante,
  persona, rol, acción, resultado OK/DENIED/FAILED, sala, detalle sin secretos, IP; migración `users_audit`)
- **Mejora 5** `OpsJobKind.COMPETITOR_WATCH` (migración `competitor_watch`): el historial son los `DataImport` de Xray del nicho (también los
  sustituidos); sus alertas `COMPETITOR_*` son de evento y llevan `data.importId` de los dos exports comparados
- **Escáner** `CatalogScan` (barrido: palabras clave, marketplaces, estado, progreso, barridos por palabra × marketplace, resumen y cobertura, hash) ·
  `CatalogProduct` (cada producto con su análisis completo, puesto, veredicto, puntuación y margen; único por barrido × clave; migración `catalog_scan`)
- **Vendedores** `SellerIntelReport` (uno por fecha local: informe completo de `sellerIntel`, resumen, hash del input, versión de política; migración `seller_intel`)
- **Mercados** `User.markets` (claves de país que ve: US, UK, EU, ES, DE, FR, IT; vacío = todos; migración `user_markets`) · `DirectorPlan.market`
  (GLOBAL = el plan del CEO en EE. UU.; un país = su plan en su Amazon; índice `market, createdAt`; migración `director_market`)
- **Claves** `Credential` (variable del panel cifrada: texto cifrado, IV, etiqueta GCM, huella de la clave derivada, secreta, quién y cuándo) ·
  `MaintenanceRun` (cada ronda del equipo de mantenimiento: plan, resultados sin valores, comprobaciones, muestras, fallos; migración `credentials_maintenance`)
- **Anuncios** `AdBrainRound` (producto × ronda: plan completo, resultados leídos con sus errores por fila, análisis, control, fuente DEMO o archivo; migración `ad_brain`)
- **F8** `OpsJobKind.PORTFOLIO_WATCH` (vigilancia semanal; sus alertas usan `Alert` con `data.portfolioRunId` de la ronda que las detectó)

## 8. Comandos

```bash
pnpm install
pnpm test          # vitest en todos los paquetes
pnpm typecheck     # tsc --noEmit en todos los paquetes
pnpm demo          # evalúa los candidatos SANDBOX y muestra el informe
pnpm agents:demo   # los 6 agentes en SANDBOX (AGENTE para uno, --json para el informe)
pnpm jarvis:demo "orden"   # un turno de Jarvis en streaming sobre el pipeline SANDBOX
pnpm jarvis:briefing       # briefing diario (oportunidades, alertas, siguientes pasos)
pnpm db:validate   # valida el schema Prisma
docker compose up -d   # Postgres+pgvector y Redis locales
pnpm db:migrate    # aplica migraciones (DATABASE_URL)
pnpm db:seed       # nicho SANDBOX + 4 exports + evaluaciones de ejemplo
pnpm dev           # http://localhost:3000  (pnpm build && pnpm --filter @evolvix/web start)
pnpm --filter @evolvix/web e2e   # smoke test Playwright contra la app arrancada
pnpm marketplaces:demo [--at=ISO]   # conectores sobre los listings SANDBOX (o LIVE con credenciales)
pnpm ops:sync [--queue]    # sincronizar marketplaces ahora (en línea, o encolar para el worker)
pnpm ops:briefing [--queue]
pnpm ops:study [--queue] [productId…]   # estudio de mercado en los 6 Amazon (imágenes + economía)
pnpm worker                # BullMQ (REDIS_URL): trabajos + briefing diario + sincronización cada 6 h
pnpm swarm:demo ["Investiga el nicho de accesorios para mascotas en USA y Europa"] [--json] [--fast]   # enjambre en memoria
pnpm ops:swarm ["orden"] [--queue]   # misión del enjambre sobre Postgres (en línea, o encolada para el worker)
pnpm ops:portfolio [lote.csv | --pipeline | --round=<id>] [--queue]   # análisis masivo (sin archivo: el lote SANDBOX)
pnpm ops:watch [--queue]   # vigilancia de la cartera bajo estrés ahora (ronda del pipeline frente a la anterior → alertas)
pnpm ops:calibrate [resultados.csv | --sandbox]   # registra resultados (opcional) y calibra: propone, no aplica
pnpm ops:sales [--queue]   # lee ahora las ventas de los lanzamientos en seguimiento (borradores para tu TACoS; stock FBA y punto de pedido; recalibra si cambian los resultados)
python3 packages/marketplaces/scripts/build-amazon-sales.py   # regenera las grabaciones SANDBOX de la Sales API (conserva las series diarias)
python3 packages/marketplaces/scripts/build-amazon-ads.py     # regenera las grabaciones SANDBOX de Amazon Ads y las series diarias de la Sales API
pnpm ops:readiness [AMAZON_NA TIKTOK_SHOP …]   # comprobación de arranque: muestra real de solo lectura por fuente (código 1 si alguna difiere)
pnpm ops:readiness --record                # … y guarda en captures/<instante>/ una captura anonimizada por fuente (fuera de git)
pnpm ops:readiness --replay=captures/<instante>   # repite la comprobación sobre una captura (mismas muestras, mismo instante)
pnpm ops:preflight         # ¿puede este servidor funcionar de verdad? (BD, migraciones, Redis, acceso, LLM) + ruta al primer nicho real; código 1 si algo bloquea
pnpm db:seed --essentials  # solo organigrama y criterios de Jarvis (por defecto con EVOLVIX_MODE=LIVE; --demo fuerza los datos de demostración)
docker compose -f docker-compose.prod.yml up -d --build   # servidor completo (ver README «Puesta en marcha en un servidor»)
bash deploy/hostalia/instalar.sh --dominio <dominio> [--modo SANDBOX]   # VPS de Hostalia: todo en un comando (como root, en el repo clonado)
bash deploy/hostalia/actualizar.sh [--sin-git]   # copia → git pull → reconstruir → migrar → preflight
bash deploy/hostalia/captura.sh [FUENTE…]        # F12·E2: primera captura real anonimizada (exige LIVE) → captures/captura-<instante>.tar.gz
sudo bash deploy/aws/potencia.sh [--ver]       # AWS: calcula y aplica copias de la web, concurrencia, Postgres y Redis según vCPU y memoria
pnpm ops:capacity [--cpus=N --mem=MB] [--managed-db] [--env]   # el plan de capacidad (puro) que usa potencia.sh
sudo bash deploy/aws/migrar-a-rds.sh             # AWS: pasa la base de datos de Docker a RDS (comprueba filas; si algo falla vuelve sola a Docker)
bash deploy/hostalia/ia.sh                       # IA de OpenAI: pide la clave sin mostrarla, modelos de chat y embeddings → .env.production, reinicia y prueba
pnpm ops:autopilot [--plan|--pause|--resume]   # piloto automático: un ciclo ahora (misión, re-evaluaciones, revisiones de Jarvis y decisiones del CEO delegado), solo el plan y la bandeja, o el interruptor
pnpm ops:autopilot --delegate | --no-delegate  # F16: delegar las decisiones en el CEO delegado (por defecto) o volver a decidir tú
pnpm ops:reviews [productId…]   # mejora 3: reseñas 1-3★ de los 5 competidores principales (Apify) → evaluación con M08
pnpm ops:competitors [projectId…]   # mejora 5: compara los dos últimos Xray de cada nicho → alertas de competidores (nuevo, precio, reseñas, BSR)
pnpm ops:demand           # mejora 4: BSR de SP-API con la curva del Xray del nicho frente a la demanda de Helium 10 (estimación, solo lectura)
pnpm ops:spend            # mejora 8: uso LIVE de hoy de Claude y scrapers frente a los topes diarios (euros solo con precios)
pnpm ops:heartbeat        # mejora 9: ¿late el worker? avisa por el webhook si cae o vuelve (cron del servidor cada 5 min); código 1 si está caído
pnpm ops:winners [--json]  # F17: Top 5 de hoy (como mucho 5 que superan todos los filtros) y marcas por sector
pnpm ops:catalog ["kw1, kw2"] [--mp=AMAZON_US,EBAY_US,…] [--json]   # escáner de catálogo: barre los marketplaces y analiza cada producto uno a uno
python3 packages/intelligence/scripts/build-catalog-fixtures.py   # regenera las grabaciones SANDBOX de eBay y Etsy
pnpm ops:sellers [--json]  # Analista de vendedores: quién vende, quién es nuevo, en qué invierte, qué le funciona y competencia por nicho
pnpm ops:brain [--json]   # El Cerebro: resultados clave, cuello de botella, razonamiento, órdenes y lo aprendido
# Control de misión: abre /mision (no tiene CLI: es la vista en directo de lo mismo que ya ven los demás comandos)
pnpm ops:maintenance [--plan] [--json]   # agentes de mantenimiento: aplica las claves del panel y hace una ronda ahora (código 1 si alguna fuente falla)
sudo bash deploy/hostalia/usuario.sh [--cambiar]   # crear un usuario (o cambiar su contraseña) desde el servidor: pide la contraseña oculta
pnpm ops:user --correo=… [--nombre=…] [--rol=OWNER] [--cambiar]   # lo que usa usuario.sh (contraseña en EVOLVIX_NEW_USER_PASSWORD, nunca en la línea de comandos)
pnpm ops:heads [--json]   # mesa de responsables: una ronda ahora (7 jefes votan sí / no / duda por producto; el worker lo hace cada hora)
pnpm ops:expand [--mercado=ES] [--ver] [--json]   # llevar productos a otro país: evaluación en su Amazon con el precio y las tarifas medidos (--ver solo enseña)
pnpm ops:director [--budget=6000] [--ppc=2500|none] [--sin-extras] [--json]   # Director de Proyecto: plan de la primera inversión (lote, costes, plazos, PPC aparte, beneficio, plan de acción)
pnpm ops:improve [--json]  # mejora continua: audita el sistema ahora y muestra la lista priorizada (--json para el agente de código)
pnpm ops:connections [--probe] [OPENAI EMBEDDINGS …]   # estado de cada fuente externa (nombres de variables) y, con --probe, comprobación de solo lectura (todas o las nombradas)
pnpm --filter @evolvix/gatekeeper stress   # barrido de estrés del Gatekeeper (672 variantes, invariantes)
npx tsx packages/connectors/scripts/build-launch-fixture.ts   # regenera los lanzamientos SANDBOX
npx tsx packages/connectors/scripts/build-bulk-fixture.ts   # regenera el lote SANDBOX de candidatos
# Tests de integración: TEST_DATABASE_URL=… TEST_REDIS_URL=… pnpm test (se omiten si faltan)
```

## 9. Estado de fases

- [x] **Fase 1 — Cimientos y memoria** (completada 2026-12-06, confirmada por el CEO)
  - Monorepo pnpm, `docker-compose.yml`, `.env.example`.
  - `@evolvix/gatekeeper`: 12 métricas, unit economics (landed cost FOB/EXW/DDP, aranceles US
    FOB + MPF/HMF, EU/UK CIF, IVA, referral, DST, FBA size tiers, almacenaje, devoluciones,
    afiliados TikTok), reglas de compliance US/EU/UK, política versionada, 4 candidatos SANDBOX.
  - 95 tests Vitest (fórmulas verificadas a mano), `tsc --noEmit` limpio.
  - `@evolvix/db`: schema Prisma 6 validado (PostgreSQL + extensión `vector`).
- [x] **Fase 2 — Ingesta Helium 10 & dashboard** (completada 2026-12-06, confirmada por el CEO)
  - Subida **manual**: una casilla por informe, cada archivo a su responsable
    (Xray y Black Box → Agente Hunter · Cerebro y Magnet → Agente Listing). Si el archivo es de
    otro informe, se rechaza indicando la casilla correcta; el intento fallido queda registrado.
  - Parser CSV/JSON con alias de columnas, detección de informe, configuración regional US/EU,
    validación por fila (las filas inválidas se excluyen con su motivo) y deduplicación.
  - `buildSignals`: Xray → competidores top 10 + unidades/mes; Cerebro+Magnet → keywords/CPC.
    Lo que Helium 10 no exporta (BSR 90/365, ventas 12 m, CVR PPC) se pide en el formulario.
  - Dashboard Next.js 15: panel (KPIs + puntuaciones), nichos, evaluación auditable + JSON.
  - 161 tests (95 gatekeeper · 53 connectors · 6 integración Postgres · 7 web) + smoke E2E.
- [x] **Fase 3 — Núcleo multi-agente** (completada 2026-12-06, confirmada por el CEO)
  - `@evolvix/agents`: Hunter, Sourcing, Compliance, Listing/SEO, Media Buyer y CFO con
    prompts profundos (ES), 12 herramientas deterministas y consultas entre agentes.
  - Protocolo JSON Schema: cada informe se valida; cada hallazgo debe citar llamadas de
    herramienta exitosas del propio run (evidencia auditable).
  - LIVE (Claude API, pensamiento adaptativo, caché del system prompt) / SANDBOX (playbooks
    deterministas sobre las herramientas reales, sin aleatoriedad).
  - Trazas completas en `AgentRun`/`AgentMessage`; UI `/agentes` y lanzador en la evaluación.
  - 219 tests (95 gatekeeper · 53 connectors · 57 agents · 7 integración Postgres · 7 web) + smoke E2E.
- [x] **Fase 4 — JarvisCore** (completada 2026-12-06, confirmada por el CEO)
  - `@evolvix/jarvis`: orquestador con 8 herramientas; enruta órdenes ES/EN, delega en paralelo
    en los 6 agentes (runs hijos con trazas), propone APPROVE/REJECT/HOLD y responde en streaming.
  - Memoria ejecutiva en pgvector: criterios de riesgo (derivados de la política), decisiones del
    CEO, notas que el CEO pide recordar y conclusiones de cada análisis; búsqueda semántica.
  - Briefing diario determinista: oportunidades, knockouts, erosión de margen, margen al límite,
    economía incompleta, evaluaciones antiguas, agentes fallidos y siguientes pasos por responsable.
  - Command Center `/jarvis`: chat en streaming con agentes en vivo, propuestas y decisiones del CEO
    (Decision + etapa + memoria), briefing, memoria y conversaciones.
  - 257 tests (95 gatekeeper · 53 connectors · 57 agents · 35 jarvis · 10 integración Postgres · 7 web) + smoke E2E.
- [x] **Fase 5 — Conectores oficiales, tarifas reales, colas y alertas** (completada 2026-12-06, confirmada por el CEO)
  - `@evolvix/marketplaces`: SP-API (LWA; catálogo, ofertas, `getMyFeesEstimate` NA/EU), TikTok Shop
    (firma HMAC, renovación de token, liquidaciones → comisión y FBT efectivas), Walmart (token, búsqueda).
    Reintentos 429/5xx con `Retry-After`. SANDBOX = los mismos clientes sobre respuestas grabadas.
  - Tarifas reales en el Gatekeeper con procedencia (`feeSource` → `feeSources` + supuestos);
    tablas versionadas Walmart (comisión por categoría + WFS) y TikTok para los canales sin API de tarifas.
  - `@evolvix/ops`: sincronización → snapshots + `FeeQuote` → re-evaluación (sin mover el pipeline) →
    10 tipos de alerta, deduplicadas, con cierre automático de las de estado y aviso por webhook.
  - BullMQ (`apps/worker`): briefing diario 06:40 Europe/Madrid y sincronización cada 6 h (job schedulers);
    sin Redis, ejecución en línea. Jarvis incluye las alertas de mercado en su briefing.
  - UI: `/alertas` (vista/resolver, contador en la navegación) y `/operaciones` (conectores, cola,
    listings con tarifas y fuente, ejecuciones, último briefing); fuente de tarifas en la evaluación.
  - 296 tests (104 gatekeeper · 53 connectors · 16 marketplaces · 57 agents · 36 jarvis · 12 ops ·
    11 integración Postgres · 7 web; incluye BullMQ contra Redis) + smoke E2E.

  - **Ampliación (2026-12-06, confirmada por el CEO): imágenes y estudio de mercado en los 6 Amazon.**
    - SP-API Catalog trae las imágenes (`includedData=images`).
    - `amazonMarketView` consulta, por ASIN y marketplace: catálogo (404 = no se vende), ofertas y tarifas a la
      Buy Box de ese marketplace.
    - `buildMarketStudy` calcula la economía con el Gatekeeper y clasifica cada marketplace.
    - Trabajo `market-study` (cola / en línea, lunes 07:23 Madrid), `/productos` y `/productos/[id]`, miniatura
      en la evaluación y vinculación de ASIN desde la UI.
    - 306 tests (104 gatekeeper · 53 connectors · 20 marketplaces · 57 agents · 36 jarvis · 17 ops · 12 integración
      Postgres · 7 web) + smoke E2E.

- [x] **Fase 6 — V2: enjambre de inteligencia, jerarquía corporativa y War Room** (completada 2026-12-07, confirmada por el CEO)
  - **Etapa 1 (terminada 2026-12-06, confirmada por el CEO):**
    - `CLAUDE.md`, esquema (jerarquía, misiones, tareas, eventos, informes, briefs; migración `swarm_intelligence`).
    - `@evolvix/intelligence`: 4 Scouts + Hunter/Helium 10 en paralelo → Head of Market Intelligence → Jarvis.
    - SSE `GET /api/swarm/stream`, **Pantalla 4** `/sala-de-juntas` (lanzador, organigrama vivo, 7 terminales en paralelo,
      debate del Manager agrupado por oportunidad, propuestas de Jarvis) y **Pantalla 2** `/radar` (oportunidades, grid TikTok
      con hooks y ventas diarias, anunciantes ganadores de Meta, «Enviar a validación de 12 puntos»).
    - Cola `swarm` en BullMQ (`pnpm worker`) o ejecución desacoplada en el proceso web; `pnpm ops:swarm` en la terminal.
    - 333 tests (104 gatekeeper · 53 connectors · 20 marketplaces · 23 intelligence · 57 agents · 36 jarvis · 17 ops ·
      13 integración Postgres/Redis · 10 web) + smoke E2E (misión en vivo con ≥ 2 scouts a la vez → Radar → formulario prerrellenado).
  - **Etapa 2 (terminada 2026-12-06, confirmada por el CEO):**
    - **Head of Product & Supply Chain** (`consolidateProductSupply`, puro): consolida Sourcing, CFO y Compliance de un producto
      en un `SupplyBrief` (GO / REVIEW / NO_GO, vetos, debate registrado, condiciones, cifras conservadoras, hash).
    - Jarvis: herramientas `launch_mission` y `swarm_status`, intenciones MISSION/SWARM, eventos `manager.brief` y
      `mission.launched`; los analistas de supply le llegan solo a través del brief (`via: HEAD_PRODUCT_SUPPLY`); la propuesta
      tiene en cuenta el brief.
    - **Pantalla 1** `/jarvis`: resumen de los 3 Managers, estado del enjambre en vivo (SSE), Kanban Aprobar/Más datos/Descartar
      (oportunidades del enjambre + productos evaluados; `OpportunityDecision`, migración `opportunity_decisions`), misión
      desplegada desde el chat con sus 7 agentes en directo y tarjeta del brief de supply.
    - 342 tests (104 gatekeeper · 53 connectors · 20 marketplaces · 29 intelligence · 57 agents · 38 jarvis · 17 ops ·
      13 integración Postgres/Redis · 11 web) + smoke E2E (misión desde el chat con ≥ 2 agentes a la vez, brief, Kanban).
  - **Etapa 3 (terminada 2026-12-07, confirmada por el CEO):**
    - **Head of Growth & Launch** (`consolidateGrowthLaunch`, puro): consolida Listing y Media Buyer en un `GrowthBrief`
      (listo para lanzar / con condiciones / no lanzar; colchón bajo el ACOS de equilibrio, cobertura de keywords, política del
      listing, colchón para afiliados TikTok, presupuesto frente al lote). Jarvis lo recibe como el de Supply (`via: HEAD_GROWTH`,
      evento `manager.brief`, tarjeta en el chat y en el resumen de Managers); la regla de propuesta trata igual todos los briefs.
    - **Pantalla 3** `/sourcing`: cotizaciones lado a lado (la del candidato + las pegadas) costeadas por el Gatekeeper en cada
      marketplace, resumen conservador por región, landed US frente a UE, requisitos FDA/CE/contacto alimentario con la evidencia
      que citan los proveedores y fábricas del radar Alibaba/1688 con landed **estimado**.
    - **Pantalla 5** `/laboratorio`: casillas Helium 10 del nicho, Xray top 10 (concentración del top 3), keywords de
      Cerebro + Magnet, Black Box y Market Matrix (Amazon ×6, Walmart, TikTok Shop US/UK) con procedencia de cada cifra.
    - 356 tests (104 gatekeeper · 53 connectors · 20 marketplaces · 40 intelligence · 57 agents · 39 jarvis · 19 ops ·
      13 integración Postgres/Redis · 11 web) + smoke E2E (brief de Growth desde el chat, Sourcing, Laboratorio).

- [x] **Fase 7 — Revisión de dirección y análisis masivo por rondas** (completada 2026-12-07, confirmada por el CEO)
  - **Auditoría** (barrido de estrés de 672 variantes + test de invariantes del Gatekeeper sobre 216: puntuación en [0,100],
    suma de pesos, regla de veredicto, beneficio monótono en el precio, determinismo). Errores corregidos:
    - Planificador del enjambre: una orden sin nicho ni palabras clave lanzaba una misión vacía → `MissionPlanError`; las palabras
      de borde («en», «para», «y»…) ya no ensucian el nicho. `swarm:demo` sale con código 1 si la misión falla.
    - Jarvis: «silicona» y «silicone» contaban dos veces; «drones plegables» casaba con los contenedores plegables. Ahora cada
      palabra y sus traducciones (glosario ES→EN de la política) cuentan una vez y los modificadores pesan la mitad.
    - Agente CFO (SANDBOX): la acción de caja ya no recomienda pedir el lote cuando su veredicto es NO_GO.
  - **Motor de cartera** `evaluatePortfolio` (puro, `evolvix-portfolio-2026.12`): cientos de candidatos por el Gatekeeper real,
    7 escenarios de estrés (guerra de precios, coste +15 %, flete ×2, arancel US +10 pp, USD +8 %, devoluciones ×1,5, combinado),
    puntos de ruptura por bisección (caída de precio y subida de coste máximas, precio mínimo viable, subida de precio necesaria),
    embudo de 4 rondas (filtro duro y duplicados → calidad ≥ 55 → robustez ≥ 60 % → colchón de precio ≥ 8 % y de coste ≥ 15 %),
    ranking ponderado y comparación ronda a ronda. 60 candidatos ≈ 150 ms.
  - Carga masiva CSV (plantilla descargable, US/EU, alias en español, errores por fila sin adivinar), `PortfolioRun`, cola
    `portfolio`, `pnpm ops:portfolio`, herramienta `stress_portfolio` de Jarvis («¿qué productos aguantan una guerra de precios?»)
    y sala `/analisis-masivo` (KPIs, embudo, ranking, escenarios que más rompen, knockouts, mapa de calor, detalle por candidato,
    nueva ronda con delta, «Pasar al pipeline» = nicho `Lote · …` + evaluación auditable).
  - 374 tests (113 gatekeeper · 57 connectors · 20 marketplaces · 41 intelligence · 58 agents · 41 jarvis · 19 ops ·
    14 integración Postgres/Redis · 11 web) + smoke E2E (lote SANDBOX → 60 candidatos, 17 finalistas, 3 filas rotas, nueva ronda,
    promoción de un finalista).

- [x] **Fase 8 — Vigilancia semanal de la cartera bajo estrés** (completada 2026-12-07, confirmada por el CEO)
  - Trabajo `portfolio-watch` (cola `ops`, programado los lunes 07:41 Europe/Madrid, después del estudio de mercado): todo el
    pipeline vuelve a pasar por `evaluatePortfolio` (fecha y política de hoy) y se compara con la última ronda del pipeline.
  - Alertas propias (`portfolioAlerts`, puro; umbrales en `OPS_POLICY.portfolioWatch`):
    - `FINALIST_LOST` (evento; CRITICAL si cae por knockout, WARNING si cae en calidad, estrés o colchón);
    - `NEW_FINALIST` (evento, INFO);
    - `CUSHION_ERODED` (evento): la caída de precio soportable baja ≥ 3 pp o la subida de coste soportable ≥ 5 pp;
    - `SCENARIO_BROKEN` (evento): rompe un escenario que la ronda anterior aguantaba;
    - `CUSHION_THIN` (estado, se cierra sola): sin knockouts pero a menos del 8 % de bajada de precio de romper margen o ROI.
  - Avisos por el webhook (LIVE) como el resto; el briefing diario las incluye porque son alertas abiertas.
  - **Error corregido**: la sincronización de marketplaces habría cerrado las alertas de estado de la vigilancia de los mismos
    productos; ahora cada trabajo solo reconcilia sus propias alertas.
  - UI: tarjeta «Vigilancia semanal bajo estrés» en `/analisis-masivo` (programación, última ejecución, alertas activas con enlace
    al candidato en su ronda, «Vigilar cartera ahora»), enlace «análisis bajo estrés» en `/alertas`, programación y resumen en
    `/operaciones`. `pnpm ops:watch` en la terminal.
  - 380 tests (113 gatekeeper · 57 connectors · 20 marketplaces · 41 intelligence · 58 agents · 41 jarvis · 24 ops ·
    15 integración Postgres/Redis · 11 web) + smoke E2E (vigilancia desde la sala).

- [x] **Fase 9 — Agentes en la cola de trabajos** (completada 2026-12-07, confirmada por el CEO)
  - El lanzador de la evaluación crea la ejecución en estado `QUEUED` y redirige al instante. La ejecución corre:
    - en `pnpm worker`, cola propia `agents` (trabajo `agent-run`, `jobId agent-<run>`, concurrencia 3, sin reintentos automáticos);
    - sin Redis, desacoplada en el proceso web.
  - Al arrancar, el runtime **reclama** la fila (`claimRun`: `QUEUED → RUNNING` atómico). Una ejecución corre como mucho una vez:
    un segundo worker, o una fila ya barrida, la omiten.
  - El contexto se reconstruye desde la evaluación: candidato, keywords del nicho y datasets activos (el lanzador guarda antes las
    reseñas y cotizaciones pegadas).
  - `/agentes/[id]` se actualiza sola mientras la ejecución está en cola o en curso (la traza aparece en directo) y tiene
    «Reintentar» (misma tarea → ejecución nueva). `/analisis-masivo` también se actualiza sola mientras el worker analiza.
  - **Jarvis**: con Redis delega por `AgentDispatchPort`. Las ejecuciones hijas del turno van a la cola; el turno espera (tope
    5 min, política) y transmite `agent.started|tool|finished` leyendo la BD. La propuesta y los briefs no cambian. Sin Redis,
    en proceso como antes.
  - **Barrido** de ejecuciones colgadas en el worker (al arrancar y cada 5 min): `QUEUED` > 30 min (ningún worker) o `RUNNING` > 20 min
    (proceso perdido) → `FAILED` con el motivo.
  - Umbrales en `OPS_POLICY.agents`.
  - **Error corregido**: el estudio de mercado más reciente se elegía al azar cuando dos estudios tenían la misma fecha (test
    intermitente) → desempate por fecha de creación.
  - 384 tests (113 gatekeeper · 57 connectors · 20 marketplaces · 41 intelligence · 59 agents · 42 jarvis · 24 ops ·
    17 integración Postgres/Redis · 11 web) + smoke E2E con y sin Redis (reintento: «En cola» → «Completada»; Jarvis delega 3
    agentes por la cola).

- [x] **Fase 10 — Mercado real y bucle de aprendizaje** (completada 2026-12-07, confirmada por el CEO)
  - **Etapa 1 · Conexiones reales con garantías** (terminada 2026-12-07, confirmada por el CEO)
    - Registro de las 11 fuentes (`@evolvix/ops` `CONNECTIONS`), por prioridad para encontrar ganadores: Helium 10, SP-API US,
      API de Claude, Apify, SP-API UE, Meta Ad Library, Bright Data, TikTok Shop, Walmart, Voyage y Slack. Cada una con lo que
      desbloquea, sus variables y la guía para abrirla. El estado se calcula solo con los **nombres** de las variables.
    - **Probar conexión** (`probeConnection`): una llamada de solo lectura con las claves configuradas, persistida en `ConnectionCheck`.
      Funciona también en SANDBOX, para validar las claves antes de pasar a LIVE.
      - LWA (SP-API) y Walmart: emiten un token.
      - TikTok Shop: lista las tiendas autorizadas.
      - Apify: el token y cada actor configurado.
      - Meta: valida el token.
      - Claude: Models API del SDK, sin enviar ningún prompt.
      - Voyage: un embedding, comprobando que devuelve 1024 dimensiones.
      - Bright Data y Slack no se prueban, con el motivo.
    - **Contratos de datos** de los scrapers (`checkContract`, política `contracts`):
      - Cobertura mínima por campo: críticos (id, título, precio, ventas) en el 95 % de los items; importantes (comisión,
        creadores, MOQ, proveedor) en el 60 %.
      - Si un lote no la cumple, falla con `DataContractError`, que nombra el campo y su cobertura, en lugar de puntuar productos
        a 0 $ o sin ventas.
      - Las grabaciones SANDBOX cumplen los 4 contratos (test).
    - **Liquidaciones TikTok**: líneas sin `revenue_amount` ni `referral_fee_amount` → `SettlementFieldsError` (se mantiene la tabla
      publicada y queda el error del paso), nunca una comisión efectiva del 0 %.
    - Sala `/conexiones`: preparación (x/11), siguiente paso, garantías, contratos incumplidos de los últimos 30 días (tareas del
      enjambre) y tarjeta por fuente con lo que falta, la última comprobación y la guía. `pnpm ops:connections [--probe]`.
    - **Error corregido** en un test: las misiones creadas por una prueba desplazaban a otras de las «5 últimas» (fecha fija antigua).
    - 402 tests (113 gatekeeper · 57 connectors · 23 marketplaces · 46 intelligence · 60 agents · 42 jarvis · 32 ops ·
      18 integración Postgres/Redis · 11 web) + smoke E2E (sala de Conexiones, «Probar todas»).
  - **Etapa 2 · Aprender de los lanzamientos** (terminada 2026-12-07, confirmada por el CEO)
    - **Resultados reales** (`LaunchOutcome`): por producto × marketplace, unidades, precio medio, margen neto antes de publicidad,
      TACoS y, opcionales, ROI, ACOS, valoración, devoluciones, coste aterrizado y discontinuado. Se comparan con la evaluación en la
      que se basó la decisión (la última antes del lanzamiento). Formulario, CSV (plantilla, alias en español, errores por fila) o CLI.
    - **Motor de calibración** `calibratePolicy` (puro, política `evolvix-calibration-2026.12`):
      - Solo cuentan los lanzamientos con ≥ 60 días de ventas. Ganador: ≥ 150 uds/mes, margen tras publicidad ≥ 15 % y valoración
        ≥ 4. Perdedor: ≤ 50 uds/mes, margen tras publicidad ≤ 5 % o discontinuado. El resto, marginal.
      - Qué predice: AUC de cada métrica y de la puntuación (ganadores frente a perdedores); «predice» exige AUC ≥ 0,6 **y** una
        diferencia de medias ≥ 0,05 (las diferencias de milésimas son ruido).
      - Previsión frente a realidad: sesgo y error medio de margen, ROI, precio, ACOS, devoluciones y coste aterrizado; captura de
        demanda. Las desviaciones de los datos de entrada salen como recomendaciones, no como cambios de política.
      - Propone solo con ≥ 12 maduros y ≥ 3 ganadores y 3 perdedores. Cada movimiento se multiplica por λ = n / (n + 30) y tiene tope:
        pesos ±30 % (suman 100 en pasos de 0,5), knockouts de margen ≤ 5 pp y de ROI ≤ 30 pp, umbral de PASS ±5 (J de Youden).
      - Los knockouts **solo se endurecen** y **nunca por encima de la previsión de un ganador real**.
      - Versión propuesta `evolvix-2026.12-cal.<hash>` (determinista); prueba dentro de la muestra (AUC, ganadores con PASS,
        perdedores que pasarían o se rechazarían) y **sombra** sobre el pipeline (`shadowEvaluate`: qué veredictos cambiarían).
    - **Decide el CEO** en `/aprendizaje` (Aceptar / Rechazar con nota, a la memoria de Jarvis). Al aceptar, `PolicyActivation` la pone
      en vigor para las evaluaciones nuevas: formulario, análisis masivo y promoción, re-evaluación por sincronización, estudio de
      mercado, briefing, agentes y Jarvis. Las guardadas conservan su versión. «Volver a la política del código» en un clic.
    - SANDBOX: 24 lanzamientos de demostración del lote SANDBOX (`build-launch-fixture.ts`, aritmética fija sobre la previsión):
      márgenes optimistas en 2-3 pp y mucho más en nichos saturados; la competencia (M02) separa ganadores de perdedores. Propuesta:
      M02, viral y legal ganan peso, knockout de margen 30 → 30,5 % (limitado por el ganador más justo), ROI 100 → 115 %, PASS 70 → 69.
    - `pnpm db:seed` carga los lanzamientos y deja una calibración pendiente; `pnpm ops:calibrate [archivo.csv | --sandbox]`.
    - 415 tests (121 gatekeeper · 61 connectors · 23 marketplaces · 46 intelligence · 60 agents · 42 jarvis · 32 ops ·
      19 integración Postgres/Redis · 11 web) + smoke E2E (calibrar → propuesta → aceptar → panel con la versión calibrada → volver).

- [x] **Fase 11 — Resultados reales sin teclear** (completada 2026-12-08, confirmada por el CEO)
  - **Etapa 1 · Ventas reales sin teclear** (terminada 2026-12-07, confirmada por el CEO)
    - El CEO **sigue** un lanzamiento en `/aprendizaje` (producto, marketplace Amazon o TikTok Shop, fecha, ASIN o id propio; por defecto
      el del listing). Walmart se rechaza con el motivo: aún no hay lectura de ventas.
    - Trabajo `launch-sales` (cola `ops`; semanal los lunes 07:53 Europe/Madrid hasta el 2026-12-21, desde entonces cada 2 h), «Leer ventas ahora» y `pnpm ops:sales`:
      - **Amazon**: SP-API Sales v1 `getOrderMetrics` (granularidad Total, desde el lanzamiento, máximo 730 días) → unidades, pedidos y
        ventas; después `getMyFeesEstimateForASIN` **al precio medio real**.
      - **TikTok Shop**: pedidos liquidados del periodo (paginación de extractos y de pedidos con topes de la política; si se alcanzan,
        la lectura queda marcada como truncada) → unidades, ingresos, comisión y FBT efectivas y comisiones de afiliados reales.
    - `buildLaunchReading` (puro): el margen y el ROI salen de `computeUnitEconomics` del Gatekeeper sobre el candidato de la evaluación
      con el precio medio real, las tarifas reales y (TikTok) los afiliados reales. Coste aterrizado, devoluciones y almacenaje siguen
      siendo la previsión de la evaluación y se etiquetan así; el borrador **no** rellena `landedCostPerUnit` (ocultaría el error).
      Cada cifra lleva su procedencia (real / estimada).
    - Sin evaluación, sin el marketplace en la evaluación, sin ventas o sin tarifas suficientes → INCOMPLETE con el motivo; fallo del
      conector → FAILED y alerta de estado `SALES_READ_FAILED` (se cierra sola). Cada trabajo reconcilia solo sus alertas.
    - **El TACoS lo pone el CEO** (la publicidad no llega aún por API): sin él no se registra nada. Puede añadir ACOS, valoración,
      devoluciones, coste aterrizado real y discontinuado. Confirmar crea o sustituye el `LaunchOutcome` (fuente `SALES_API`).
    - Al final del trabajo se **recalibra solo si los resultados registrados cambiaron** (hash de entrada distinto de la última
      calibración); una propuesta nueva se avisa por el webhook (LIVE).
    - Avisos: el briefing de Jarvis (y el diario) pone primero «Decidir la calibración …» y «Confirmar el TACoS de …»; contador en
      «Aprendizaje» de la navegación.
    - SANDBOX: grabaciones de la Sales API (`amazon-sales.json`) y las liquidaciones TikTok existentes. El seed sigue 3 lanzamientos
      (contenedores en Amazon US y TikTok US, ventilador de cuello en Amazon US) y los lee.
    - 427 tests (121 gatekeeper · 61 connectors · 27 marketplaces · 46 intelligence · 60 agents · 43 jarvis · 37 ops ·
      21 integración Postgres/Redis · 11 web) + smoke E2E (leer ventas → 3 listos para el TACoS → confirmar uno → contador 3 → 2).
  - **Etapa 2 · Publicidad real** (terminada 2026-12-07, confirmada por el CEO)
    - **Amazon Ads API** (`AmazonAdsClient`): su propia app LWA (`AMAZON_ADS_CLIENT_ID`, `AMAZON_ADS_CLIENT_SECRET`) y un refresh token
      por región (`AMAZON_ADS_REFRESH_TOKEN_NA` / `_EU`); cabeceras `Amazon-Advertising-API-ClientId` y `-Scope` (perfil de vendedor
      del marketplace, de `GET /v2/profiles`).
    - Informe v3 `spAdvertisedProduct` (Sponsored Products, diario, agrupado por anunciante, GZIP_JSON): petición → sondeo (tope de la
      política) → descarga de la URL prefirmada **sin cabeceras de Amazon**, descomprimida por el transporte (`decode: "gzip"`).
      Un 425 (duplicado) devuelve el id del informe que ya se está generando y se reutiliza. Si aún no está listo, la lectura dice
      «en preparación» y la siguiente lo recoge: nunca falla la lectura de ventas.
    - Ventana: los últimos **90 días completos** (Amazon guarda ~95) o desde el lanzamiento si es más reciente, en la **zona horaria
      del anunciante**. Informes de ≤ 31 días alineados al final de la ventana: todos los lanzamientos del marketplace los comparten
      (caché por ejecución). Las filas se filtran por ASIN y por el tramo de cada informe.
    - Base del TACoS: lo que vendió el ASIN esos mismos días (Sales API `granularity=Day` con `granularityTimeZone` del perfil),
      **sin IVA** (misma base que el margen). ACOS = gasto / ventas atribuidas a 7 días (como lo da Amazon).
    - `buildLaunchReading`: el borrador lleva el **ACOS**; el **TACoS** queda como sugerencia (`suggestedTacos`) con su procedencia.
      Notas: solo Sponsored Products (Brands y Display no entran: el TACoS real puede ser mayor) y, si la ventana no cubre el
      lanzamiento, «últimos N días». Gasto sin ventas o fuera de rango → sin sugerencia, con el motivo.
    - **Nada se registra solo**: el formulario de confirmación llega precargado con TACoS y ACOS («Confirmar resultado»); el CEO puede
      subirlos si invierte en Brands/Display. TikTok Shop sigue con TACoS manual (no hay API de publicidad conectada).
    - Sin claves en LIVE → «Amazon Ads sin conectar» y TACoS manual; sin perfil en el marketplace → «sin perfil de anunciante».
    - Conexiones: nueva fuente **Amazon Ads API** (12 fuentes; prioridad 9), prueba = token LWA de Ads + perfiles de vendedor por región.
    - Jarvis y el briefing: «Confirmar el TACoS de …» indica el TACoS de Amazon Ads cuando lo hay. CLI y «Leer ventas ahora» cuentan
      cuántas lecturas traen el TACoS de Amazon Ads.
    - SANDBOX: `amazon-ads.json` (perfiles US/CA/DE, informe con curvas fijas de ACOS y cuota de ventas por publicidad y un ASIN ajeno
      que se filtra) y series diarias de la Sales API que suman exactamente los totales grabados. Contenedores (US): TACoS 8,3 % y
      ACOS 25,7 % (últimos 90 días); ventilador de cuello: TACoS 20,6 % y ACOS 41,4 % (todo el lanzamiento).
    - **Error corregido** en un test: la vigilancia de cartera (F8) evalúa todo el pipeline de la BD de tests compartida, que crece con
      cada ejecución, y superaba el límite de 5 s → 30 s como el resto de tests de integración pesados.
    - 439 tests (121 gatekeeper · 61 connectors · 35 marketplaces · 46 intelligence · 60 agents · 43 jarvis · 41 ops ·
      21 integración Postgres/Redis · 11 web) + smoke E2E (12 conexiones; leer ventas → 2 filas con publicidad leída y 1 manual →
      confirmar con el TACoS precargado → contador 3 → 2).

- [x] **Fase 12 — Puesta en marcha LIVE** (software completo 2026-12-08; queda una acción del CEO en su servidor: la primera captura con claves reales)
  - **Etapa 1 · Comprobación de arranque** (terminada 2026-12-08, confirmada por el CEO)
    - Con las claves de una fuente puestas, «Comprobar datos» (o «Comprobar arranque» para todas, o `pnpm ops:readiness`) le pide una
      **muestra real de solo lectura** y compara lo que llega con lo que lee el sistema. Resultado por fuente: **lista** (READY),
      **difiere, hay que ajustar** (MISMATCH, con el campo, lo esperado, lo que llegó y dónde se corrige), **sin muestra suficiente**
      (INCONCLUSIVE: ningún pedido liquidado, ningún gasto ese día, ASIN no vendido allí), **falló** o **sin configurar**.
    - Qué se comprueba (9 fuentes):
      - **SP-API NA / UE**: catálogo (título, BSR, imágenes), ofertas (Buy Box) y `getMyFeesEstimate` de un ASIN: tarifa real (no estimada),
        comisión plausible (3-45 %) y FBA > 0; la diferencia con la comisión de referencia (15 %) se muestra como información.
      - **TikTok Shop**: liquidaciones de 30 días; `revenue_amount` y `referral_fee_amount` en ≥ 95 % de las líneas; tarifas que llegan con
        un nombre que el sistema no suma («Tarifas sin mapear»: el margen real quedaría optimista).
      - **Amazon Ads**: perfil de vendedor en cada marketplace con lanzamientos en seguimiento, zona horaria, y las 8 columnas del informe
        v3 numéricas en un día real.
      - **Walmart**: id, precio y título en la búsqueda. **Apify / Meta / Bright Data**: el contrato de datos de cada actor con la palabra
        clave de la última misión real (lotes de ≤ 10 items en LIVE para no gastar créditos). **Helium 10**: exports activos de nichos
        reales con ≤ 10 % de filas rechazadas y al menos un Xray.
    - Muestras: `EVOLVIX_READINESS_ASIN` / `EVOLVIX_READINESS_KEYWORD` o, si no, los listings del pipeline y la última misión real.
    - **Solo cuenta como verificada en producción una fuente LIVE y READY** (KPI «datos verificados en producción x/9»). En SANDBOX la
      comprobación corre sobre las grabaciones y lo dice: demuestra el mecanismo, no la cuenta.
    - Se guardan los **nombres** de los campos recibidos (lo que la Etapa 2 usa para ajustar el mapeo), nunca valores ni claves.
    - 450 tests (121 gatekeeper · 61 connectors · 35 marketplaces · 46 intelligence · 60 agents · 43 jarvis · 51 ops ·
      22 integración Postgres/Redis · 11 web) + smoke E2E («Comprobar arranque»: 8 fuentes con el formato esperado sobre las grabaciones,
      Helium 10 sin nicho real, 0/9 verificadas en producción).
  - **Etapa 2 · Ajuste con las primeras respuestas reales** (en curso: herramienta lista, falta la primera captura con claves reales)
    - `pnpm ops:readiness --record` guarda, además del veredicto, una **captura anonimizada** por fuente en `captures/<instante>/<FUENTE>.json`
      (fuera de git): las grabaciones con la forma exacta de la API, las muestras usadas y un informe (respuestas, ids seudonimizados, datos
      tapados, volúmenes escalados).
    - Anonimización (`anonymizeCapture`, determinista):
      - nunca se guardan cabeceras ni el cuerpo de las peticiones de token; sus respuestas conservan la forma con «REDACTED»;
      - se quitan los parámetros de firma y credenciales (`sign`, `access_token`, `app_key`, `X-Amz-*`…) y la consulta de las URL prefirmadas;
      - los ids de la cuenta (vendedor, tienda, `cipher`, perfil, pedido, extracto, informe…) pasan a un seudónimo **de la misma forma**
        (dígitos → dígitos, UUID → UUID) aplicado igual en cuerpos, rutas y consultas: la captura se reproduce de principio a fin;
      - datos personales (comprador, destinatario, e-mail, teléfono, dirección) y el nombre de la tienda o del perfil, tapados;
      - en los endpoints privados (liquidaciones, pedidos, Sales API, Amazon Ads) importes y recuentos se multiplican por **un mismo factor**
        derivado de los propios datos y no guardado: se conservan las tasas (comisión, ACOS, TACoS) y los precios unitarios, no los volúmenes;
      - los datos públicos (catálogo, ofertas, búsqueda de Walmart, scrapers) quedan tal cual;
      - antes de devolver nada se busca cada valor de las variables de credenciales, e-mails y tokens LWA/Bearer: si aparece uno, `CaptureLeakError`
        (nombra la variable, nunca el valor) y no se escribe ningún archivo.
    - `pnpm ops:readiness --replay=<carpeta>` repite la comprobación sobre la captura (SANDBOX, mismas muestras y mismo instante): así se ajusta el
      mapeo aquí con el formato real de la cuenta, sin claves, hasta que todas las fuentes salgan READY. Las factorías aceptan `recordings` para
      convertir una captura en grabaciones SANDBOX.
    - Verificado en SANDBOX: grabar → anonimizar → reproducir da el mismo veredicto en las 8 fuentes con llamadas; la comisión TikTok y el ACOS se
      conservan y los ids cambian.
    - 453 tests (121 gatekeeper · 61 connectors · 38 marketplaces · 46 intelligence · 60 agents · 43 jarvis · 51 ops ·
      22 integración Postgres/Redis · 11 web).
    - `deploy/hostalia/captura.sh` (2026-12-08): en un comando comprueba LIVE, captura todas las fuentes configuradas (o las nombradas),
      empaqueta `captures/captura-<instante>.tar.gz` (600) e indica el `scp`; si alguna fuente difiere lo dice (es lo que la captura corrige).
    - **Falta (solo lo puede hacer el CEO)**: claves reales en `.env.production` con `EVOLVIX_MODE=LIVE`, `actualizar.sh --sin-git` y
      `captura.sh`; compartir el paquete revisado. Con él: corregir los mapeos que difieran (`--replay`), sustituir las grabaciones de
      demostración por las capturas y repetir hasta 9/9.
  - **Etapa 3 · Listo para probar en un servidor** (terminada 2026-12-08, confirmada por el CEO)
    - **Acceso protegido**: contraseña compartida (`EVOLVIX_ACCESS_PASSWORD`, ≥ 12) y cookie de sesión firmada con HMAC-SHA256
      (`EVOLVIX_SESSION_SECRET`, ≥ 32; 12 h; `httpOnly`, `SameSite=Lax`, `Secure` si la URL pública es HTTPS). El `middleware.ts` cubre
      páginas, server actions y API (401 JSON); `/acceso` sin navegación ni datos; 5 intentos fallidos en 15 min por cliente; sin
      redirecciones abiertas. Cambiar la contraseña o el secreto cierra todas las sesiones. **En LIVE sin ellas la web responde 503**;
      en SANDBOX sin ellas queda abierta (local); valores demasiado cortos nunca la abren.
    - **Comprobación del servidor** (`assessPreflight`, `pnpm ops:preflight`, sala `/puesta-en-marcha`): BD, migraciones pendientes o
      fallidas (frente a las carpetas del código), pgvector, Redis (ping acotado), acceso, modelo y credenciales de Claude, Voyage, URL
      HTTPS y lanzamientos de demostración en una BD LIVE. Bloquea o avisa según el modo; solo nombres de variables y longitudes.
    - **Ruta hasta el primer nicho real** (`goLivePlan`, 9 pasos medidos en la BD): servidor → LIVE con SP-API US y Claude → datos
      verificados en producción → nicho real con Xray → evaluación de 12 puntos → agentes o Jarvis → decisión del CEO → lanzamiento con
      lecturas de ventas → primer resultado real. Cada paso dice qué falta y dónde hacerlo; un paso bloqueado no frena los siguientes.
    - **Servidor**: `Dockerfile` (una imagen para web, worker y CLI; usuario sin privilegios; CA extra opcional como secreto de build) y
      `docker-compose.prod.yml` (Postgres + pgvector, Redis con AOF, migraciones + seed esencial antes de arrancar, web en 127.0.0.1,
      worker, `tools` para `ops:preflight` / `ops:readiness --record`, perfil `https` con Caddy y certificado automático).
    - `pnpm db:seed` en LIVE solo carga organigrama y criterios de Jarvis: los lanzamientos de demostración contaminarían la calibración.
    - Verificado con el stack de producción en LIVE sin claves de fuentes: migraciones y seed esencial, web y worker arriba, `/jarvis` redirige a
      `/acceso`, API 401, contraseña incorrecta rechazada, las 15 salas cargan sin errores tras entrar, «Salir» cierra la sesión y
      `ops:preflight` (servicio `tools`) bloquea solo por la falta de claves de Claude. Imagen Debian completa (OpenSSL para Prisma).
    - **Error corregido**: Compose exigía `EVOLVIX_DOMAIN` aunque no se usara el perfil HTTPS.
    - 463 tests (121 gatekeeper · 61 connectors · 38 marketplaces · 46 intelligence · 60 agents · 43 jarvis · 57 ops ·
      23 integración Postgres/Redis · 14 web) + smoke E2E (incluye «Puesta en marcha»).

- [x] **Fase 13 — Evaluación multimercado** (completada 2026-12-08, confirmada por el CEO)
  - El formulario del nicho evalúa a la vez el marketplace principal y los que marque el CEO en «Otros mercados» (US, UE, UK, Walmart,
    TikTok Shop), cada uno con su precio, IVA, tarifas, fulfilment y aranceles de su aduana: la métrica 11 deja de marcar «un solo mercado»
    y la evaluación muestra la economía de cada mercado (`evaluations.save` ya creaba un listing por mercado).
  - `lib/candidate-form.ts` (puro): `extraMarketplaces`, `marketFormValues`, `needsFulfillmentFee`; herencia del arancel por región con error
    explícito si no hay ninguno; afiliados en pareja.
  - 467 tests (121 gatekeeper · 61 connectors · 38 marketplaces · 46 intelligence · 60 agents · 43 jarvis · 58 ops ·
    22 integración Postgres/Redis · 18 web: el formulario de 5 mercados reproduce exactamente el candidato SANDBOX) + smoke E2E
    (evaluación con Amazon US + TikTok US + Amazon DE: TikTok hereda el arancel de Amazon US, M11 = 1,00).

- [x] **Fase 14 — Mejora continua 24/7** (completada 2026-12-08, confirmada por el CEO)
  - **Auditor interno** (`auditImprovements`, puro, política `evolvix-improve-2026.12`): lee las tablas del propio sistema (ventana de
    14 días) y convierte en una lista priorizada lo que se repite o se desvía:
    - agentes o scouts que fallan (≥ 20 % con ≥ 3 ejecuciones; alta ≥ 50 %) y scouts que incumplen su contrato de datos;
    - fuentes cuya comprobación de arranque difiere (MISMATCH) o falla;
    - previsión optimista frente a los resultados reales (sesgo de margen, ROI, precio, ACOS, devoluciones y coste aterrizado de la última
      calibración, con ≥ 5 lanzamientos maduros);
    - decisiones esperando (calibración, TACoS, alertas críticas abiertas > 7 días) y alertas que vuelven (≥ 3 veces);
    - trabajos programados que fallan, lecturas de ventas fallidas o incompletas;
    - datos que faltan en ≥ 30 % de las evaluaciones (con qué hay que aportarlos) y evaluaciones de productos activos de más de 30 días.
  - Cada mejora: tipo (código, datos, política o decisión), gravedad, prioridad 0-100, propuesta, responsable, evidencia y enlace.
    **Propone, nunca aplica.** Una por clave (`reconcileImprovements`): las nuevas se abren, las que siguen se refrescan (un descarte se
    mantiene mientras dure la causa), las que desaparecen se resuelven solas y se reabren si vuelven. Las nuevas de prioridad alta se avisan
    por el webhook (LIVE).
  - El worker audita al arrancar y **cada 15 minutos**; sin worker, la sala audita al abrirse si la última auditoría tiene más de 15 minutos.
    Sala `/mejora-continua` (lista, aceptar/descartar/reabrir con nota, «Auditar ahora», últimas auditorías, contador en la navegación) y
    `pnpm ops:improve [--json]`.
  - **Agente de código** cada 6 horas (tarea programada de Claude Code, `docs/mejora-continua.md`): pasa tests, estrés y el auditor sobre
    los datos de demostración, elige **una** mejora (test roto → mejora de código del auditor → error encontrado → rendimiento medido o
    deuda), la implementa con un test que fallaba antes y la deja en su rama. **Nunca fusiona**, no abre PR, no cambia la política del
    Gatekeeper ni toca claves: entra en producción solo si el CEO la aprueba.
  - 474 tests (121 gatekeeper · 61 connectors · 38 marketplaces · 46 intelligence · 60 agents · 43 jarvis · 64 ops ·
    23 integración Postgres/Redis · 18 web) + smoke E2E (auditar → 5 mejoras sobre los datos de demostración → aceptar una).

- [x] **Fase 15 — Empresa en piloto automático** (completada 2026-12-08, confirmada por el CEO)
  - **Nivel «todo solo, dinero tú»**: investiga, evalúa, analiza y propone sin intervención; lo que cuesta dinero o es irreversible va a la
    bandeja del CEO. **Jarvis nunca decide.**
  - **Ciclo** (`planAutopilotCycle`, puro, política `evolvix-autopilot-2026.12`; el worker lo corre cada 60 min y al arrancar):
    - **Scouts**: una misión del enjambre cada 24 h sobre el siguiente tema de la rotación (temas editables en Configuración; en SANDBOX solo
      responden los nichos grabados) si no hay otra en curso;
    - **Gatekeeper**: re-evalúa los productos activos (DISCOVERED/SCREENING/REVIEW) cuya evaluación tiene más de 7 días, con el input guardado,
      la fecha de hoy y la política en vigor (`triggeredBy: autopilot:<ciclo>`, sin mover etapa; máx. 10 por ciclo);
    - **Jarvis + 6 agentes**: un turno enfocado en la evaluación (`reviewMessage` nombra los 6 departamentos: test de enrutado) para los PASS/REVIEW
      sin propuesta ni decisión, por puntuación; máx. 2 por ciclo y 8 al día (uso de Claude en LIVE). Un producto re-evaluado espera al ciclo siguiente.
    - Un ciclo no se solapa con otro; en pausa no se registra nada.
  - **Bandeja del CEO** (`ceoInbox`, puro): aprobar producto (propuesta de Jarvis sin decisión), pedir inventario y publicar (aprobado sin lanzamiento),
    cambiar la política (calibración pendiente), validar oportunidad del enjambre (VALIDATE sin decisión; pide datos reales) y confirmar resultado
    (TACoS). Cada una con por qué solo la decide el CEO y su enlace; contador en «Configuración» de la navegación.
  - **Informe diario** (`autopilotReport`): el primer ciclo desde las 07:00 Madrid de cada día (webhook en LIVE, siempre en la sala).
  - **Sala `/configuracion`**: interruptor (la pausa solo detiene el piloto automático; sincronización, briefing y auditor siguen), «Ejecutar un ciclo
    ahora», próximo ciclo con sus motivos, temas, informe, bandeja, **todas las tareas automáticas** (`automationCatalog`: cuándo, dónde, qué hacen,
    qué gastan, última vez) y las **12 conexiones** con los nombres de sus variables.
  - **Error corregido** en un test: F10 creaba en cada ejecución una tarea «Contrato de datos» con la misma fecha y nunca la borraba; con más de 20 en la
    BD de tests compartida la suya quedaba fuera de la lista. Ahora limpia lo que crea.
  - 486 tests (121 gatekeeper · 61 connectors · 38 marketplaces · 46 intelligence · 60 agents · 43 jarvis · 74 ops ·
    24 integración Postgres/Redis · 19 web) + smoke E2E (12 fuentes, 9 tareas, pausar/reanudar, ciclo desde la sala → misión + 2 revisiones, bandeja).

- [x] **Fase 16 — CEO delegado** (completada 2026-12-08; el CEO pidió no aprobar nada: «aprueba tú, actúa como experta CEO»)
  - **CEO delegado** (`planDelegatedDecisions`, puro, política `evolvix-delegation-2026.12`): cada ciclo del piloto automático, después de las
    revisiones de Jarvis, decide lo que esperaba en la bandeja:
    - **producto**: sigue a Jarvis cuando descarta o pide datos; **aprueba solo con PASS ≥ 72** (PASS empieza en 70) y como mucho **2 productos nuevos
      al día** (los mejores primero; el resto, al día siguiente); si Jarvis aprueba sin PASS suficiente → más datos;
    - **política**: acepta una calibración solo si en su prueba no pierde ganadores, no deja pasar más perdedores y la AUC no empeora (±0,005); si no, la rechaza;
    - **oportunidad del enjambre**: Jarvis VALIDATE con cribado ≥ 60/100 → abre el nicho `Radar · …` (máx. 3 por ciclo);
    - **resultado de lanzamiento**: confirma la lectura de ventas con el TACoS leído de Amazon Ads; sin él (TikTok) queda esperando el dato.
  - Cada decisión queda donde siempre con `decidedBy = "CEO delegado (piloto automático)"`, su motivo y la memoria de Jarvis; las de producto se
    **deshacen** con un clic (el producto vuelve a su etapa; el historial guarda las dos). Interruptor «Volver a decidir yo» / «Delegar las decisiones».
  - La bandeja pasa a ser «Lo que el sistema no puede hacer por ti»: pagar el lote, publicar y aportar datos que no llegan por API.
  - **Errores corregidos**: la bandeja mostraba el cribado de las oportunidades como «1/100» (escala 0-1); el test de F15 dejaba una misión fechada en
    2030 en cada ejecución, que expulsaba la del test de F6 de «últimas misiones» (ahora la borra); `AutopilotPolicy` era un tipo literal y los tests
    no podían cambiar sus topes.
  - 491 tests (121 gatekeeper · 61 connectors · 38 marketplaces · 46 intelligence · 60 agents · 43 jarvis · 79 ops · 24 integración Postgres/Redis ·
    19 web) + smoke E2E (ciclo desde la sala → 2 revisiones + 9 decisiones del CEO delegado con su motivo).

- **Mejoras tras la Fase 16** (2026-12-08, revisión del CTO; el agente de código aún no había dejado ramas):
  - **Auditor (F14), falso positivo corregido**: una alerta de estado (Amazon Retail, precio por debajo) suma una ocurrencia en cada sincronización
    mientras sigue activa; el auditor la daba por «repetida 33 veces, la causa vuelve». Ahora, en las de estado cuenta los **episodios** (veces que
    la clave se abrió: se cerró sola y volvió); en las de evento, las ocurrencias como antes.
  - **Bandeja: «Aportar datos»** (`PROVIDE_DATA`): cada nicho `Radar · …` abierto desde una oportunidad (por el CEO delegado o a mano) sin un Xray
    activo pide el export de Helium 10 con enlace al nicho: sin él la validación de 12 puntos no puede correr y no se inventa.
  - Smoke: la sala de mejora continua ya no supone que quede una mejora abierta en la BD de desarrollo (descarta y vuelve a aceptar una).
  - 492 tests (… · 80 ops · …) + smoke E2E sin errores.

- [x] **Fase 17 — Top 5 diario, marcas por sector y departamento Plataforma y Resultados** (completada 2026-12-08; el CEO pidió «agentes que
  nos den diariamente 5 productos top garantizado su éxito… y marcas por sectores»)
  - **Garantía honesta**: ningún sistema garantiza el éxito. Se garantiza el proceso: cada elegido supera todos los filtros con colchón y, si
    no hay 5, la lista sale más corta con el motivo (nunca se rellena).
  - **Analista Top 5** (`dailyTopPicks`, puro, política `evolvix-winners-2026.12`): sobre `evaluatePortfolio` del pipeline, filtros en orden
    (etapa, duplicado, PASS sin knockouts ni datos que falten, puntuación ≥ 72, robustez ≥ 71 % = 5/7 escenarios, colchón de precio ≥ 12 % y
    de coste ≥ 20 %, competencia M02 ≥ 0,5, sin alerta de Amazon Retail ni precio por debajo); cada excluido cuenta en el primer filtro que
    falla. Ranking 45 % cartera + 25 % competencia + 15 % demanda + 15 % diferenciación, como mucho 2 por categoría y un producto con el mismo
    nombre solo una vez. Confianza ALTA (≥ 80, aguanta todo el estrés, colchón ≥ 20 %) o MEDIA; evidencia y riesgos por elegido.
  - **Arquitecto de marcas** (`brandArchitecture`, puro): ganadores de hoy + productos aprobados con PASS, por sector (nivel superior de la
    categoría, mapa de la política) y sub-nicho (término más compartido del nombre). Propuesta con ≥ 2 productos y media ≥ 72; si no, en
    observación con lo que falta. Producto estrella, banda de precio, posicionamiento (métricas ≥ 0,75), huecos (sub-nichos de un producto,
    mercados clave sin evaluar), misiones para el enjambre y pasos humanos (nombre y registro EUIPO/USPTO/OEPM, Brand Registry, GS1).
  - Piloto automático: acción `WINNERS` en el primer ciclo de cada día desde las 06:00 (después de las re-evaluaciones, antes de las
    revisiones de Jarvis); sus líneas van en el informe diario. **Más ritmo 24/7**: ciclo cada 30 min (antes 60), misión cada 12 h (antes 24),
    12 revisiones al día (antes 8). En LIVE las misiones de las marcas propuestas entran en la rotación de temas.
  - Organigrama: departamento `PLATFORM` (`HEAD_PLATFORM` + Analista Top 5, Arquitecto de marcas, Auditor de plataforma y Vigía de competencia;
    19 nodos), insignia «24/7» en la Sala de Juntas; la página usa el organigrama del código si la tabla no está al día.
  - Sala `/ganadores`, tarea «Top 5 diario y marcas» en Configuración (10 tareas), `pnpm ops:winners [--json]`.
  - En los datos de demostración sale **1 de 5** (los contenedores de silicona): el resto no tiene PASS o es un duplicado. Es el comportamiento buscado.
  - 500 tests (121 gatekeeper · 61 connectors · 38 marketplaces · 46 intelligence · 60 agents · 43 jarvis · 88 ops · 24 integración Postgres/Redis ·
    19 web), estrés de 672 variantes sin problemas y smoke E2E sin errores (incluye `/ganadores` y el departamento en el organigrama).

  - **Etapa 2 · El Top 5 aprende de los lanzamientos reales** (2026-12-08, a partir del auditor de mejora continua: la previsión de ROI salía
    35,8 pp optimista): con ≥ 5 lanzamientos maduros en la última calibración, un filtro más, «No aguanta el sesgo de los lanzamientos reales»:
    cada elegido debe superar los knockouts de margen y ROI de la política en vigor **con el sesgo descontado** y conservar el colchón de precio
    mínimo **desde el precio realista** (1 − (1 − colchón) / (1 − sesgo de precio)). Solo cuenta el sesgo optimista: una previsión prudente nunca
    relaja nada (`learningAdjustment`, `WINNERS_POLICY.learning`). La nota va en el informe, en la sala y en la evidencia de cada elegido.
    En los datos de demostración (24 lanzamientos: margen −5,5 pp, ROI −35,8 pp, precio −6,1 %) los contenedores siguen dentro (33,8 %, 144 %,
    colchón 12,8 %). 503 tests (… · 91 ops · …).

- **Mejoras para llevar el sistema a otro nivel** (2026-12-08; lista de 10 del CTO, se resuelven una a una):
  - **1 · El CEO delegado solo aprueba lo que supera el Top 5** (política `evolvix-delegation-2026.12.1`, `product.requireTopPicksGates`): el
    informe del Top 5 guarda por producto el primer filtro que falla (`screened`, `null` = los supera todos, no solo los 5 mostrados). Una
    aprobación exige además PASS ≥ 72: si el producto falla un filtro → HOLD («más datos») con el filtro en el motivo y sin gastar el cupo
    diario; sin el Top 5 de hoy (antes de las 06:00) o si el producto no estaba en él → aplazado, nada se registra. REJECT y HOLD no esperan.
    Tests de la BD compartida más estables: misiones con desempate por id (antes, con la misma fecha, el orden era aleatorio) y el test del
    piloto borra sus turnos de Jarvis de 2030. 504 tests (… · 92 ops · …).
  - **2 · La calibración se prueba con lanzamientos que no ha visto** (`evolvix-calibration-2026.12.1`, `crossValidation: { folds: 5,
    minFoldsWithProposal: 3 }`; `evolvix-delegation-2026.12.2`): validación cruzada determinista (lanzamientos maduros ordenados por id,
    el i-ésimo a la partición i mod k). Cada partición se calibra sin sus lanzamientos y la política que propone (o la actual, si su
    entrenamiento no basta) los puntúa; todos juntos se comparan con la política actual (`proposal.backtest.outOfSample`: AUC, ganadores
    con PASS, perdedores que pasarían; `stable` = al menos 3 de 5 particiones proponen un cambio). El CEO delegado acepta solo si tampoco
    empeora fuera de muestra y es estable; una calibración sin esta prueba (anterior) se rechaza y se recalibra con los próximos
    resultados. Sala `/aprendizaje`: tabla «Con lanzamientos que no ha visto». En los datos de demostración la propuesta mejora dentro de
    la muestra pero la AUC fuera de muestra baja de 0,989 a 0,956: el CEO delegado la rechaza (antes la aceptaba). 507 tests.
  - **9 · Latido del worker con aviso externo** (`@evolvix/ops` `assessWorkerHealth`, puro, política `evolvix-heartbeat-2026.12`;
    `@evolvix/db` `createHeartbeatRuntime`; tabla `WorkerHeartbeat`, migración `worker_heartbeat`): el worker escribe un latido cada
    60 s. La comprobación nunca corre dentro del worker (no puede avisar de su propia caída): cron del servidor cada 5 min
    (`pnpm ops:heartbeat`, instalado por `deploy/hostalia/instalar.sh`; código 1 si está caído), `GET /api/health` **público** para un
    monitor externo (solo palabras de estado: web, base de datos, worker; 503 si algo cae) y el indicador «Worker (latido)» en
    Configuración. Retraso ≥ 3 min, caído ≥ 10 min. Aviso por el webhook (LIVE) **una vez** al caer (`downNotifiedAt`) y otra al volver.
    Sin Redis no se espera worker (`NOT_EXPECTED`, nunca avisa). 511 tests.
  - **8 · Control de gasto con topes diarios** (`@evolvix/ops` `spendStatus` + `spendConfig`, puros, política `evolvix-spend-2026.12`;
    `@evolvix/db` `createSpendRuntime`, sin migración): cada día local (Europe/Madrid) se mide el uso **LIVE** desde las tablas propias
    (tokens de entrada y salida de `AgentRun`, resultados de `IntelligenceReport`). Topes por defecto 2.000.000 tokens de Claude y
    3000 resultados de scrapers (`EVOLVIX_DAILY_CAP_LLM_TOKENS`, `EVOLVIX_DAILY_CAP_SCRAPER_ITEMS`); aviso al 80 %. Euros **solo** si el
    CEO pone los precios de su plan (`EVOLVIX_LLM_EUR_PER_MTOK_IN` / `_OUT`, `EVOLVIX_SCRAPER_EUR_PER_1000_ITEMS`; con los tres,
    `EVOLVIX_DAILY_CAP_EUR` limita el total): no se inventan precios. Al tope, el piloto automático no lanza misiones (scrapers) o
    revisiones (Claude) hasta mañana y lo dice en el plan; re-evaluaciones, Top 5, decisiones y el resto siguen. Tarjeta «Gasto de hoy»
    en Configuración y `pnpm ops:spend`. 517 tests.
  - **3 · Minería automática de reseñas de la competencia → M08** (`@evolvix/intelligence` `createReviewSource`, contrato `AMAZON_REVIEWS`,
    política `evolvix-intel-2026.12.1`; `@evolvix/db` `createReviewMiningRuntime`; acción `MINE_REVIEWS` del piloto, `evolvix-autopilot-2026.12.1`):
    un producto activo cuya última evaluación no trae reseñas (M08 sin datos) pero sí competidores con ASIN (Xray) → los **5 competidores con
    más ingresos** → reseñas por un actor de Apify (`APIFY_AMAZON_REVIEWS_ACTOR`, plantilla opcional `APIFY_AMAZON_REVIEWS_INPUT` con `{{asin}}`,
    `{{country}}`, `{{maxItems}}`; 100 por ASIN) con contrato de datos (estrellas y texto en ≥ 95 %) → dataset `COMPETITOR_REVIEWS` (los agentes y
    Jarvis lo reutilizan) → clasificación con el léxico de los agentes (`analyzeReviews`, 1-3★) → **evaluación nueva con los defectos**
    (`triggeredBy: reviews:<origen>`, sin mover la etapa). Un ASIN que falla se omite con su motivo; con menos de 20 reseñas no se evalúa nada.
    Un producto por ciclo, no se reintenta en 7 días, frenado por el tope de scrapers (mejora 8). SANDBOX: `fixtures/reviews.json`
    (`scripts/build-review-fixtures.py`: top 5 del Xray de cada nicho SANDBOX, textos fijos). `pnpm ops:reviews [productId…]`. 524 tests.
  - **4 · Segunda fuente de demanda junto a Helium 10** (`@evolvix/ops` `fitBsrCurve` + `demandSecondOpinion`, puros, política
    `evolvix-demand-2026.12`; `@evolvix/db` `createDemandRuntime`, sin migración): la curva BSR → unidades/mes se **ajusta con las filas del
    propio Xray del nicho** (mínimos cuadrados log-log, ≥ 5 filas, R² ≥ 0,5 y unidades que bajan con el puesto; ningún coeficiente inventado) y
    se aplica al **BSR de SP-API** que la sincronización guarda cada 6 h (mismo marketplace que el Xray, ≤ 3 días). La estimación (siempre
    `estimated`) se compara con la demanda de Helium 10 de la evaluación: fuera de ×1,5 → «difiere» (la demanda se ha movido desde el export o el
    export no es representativo: volver a exportar Xray). Informa, no cambia evaluaciones. Tarjeta «Segunda fuente de demanda» en `/laboratorio`
    y `pnpm ops:demand`. En los datos de demostración, contenedores: BSR 4120 → ~631 uds/mes (R² 0,97, 11 filas) frente a 650 (−3 %). 530 tests.
  - **5 · Vigilancia de competidores** (`@evolvix/ops` `competitorSeries` + `competitorAlerts`, puros, política `evolvix-competitors-2026.12`;
    `@evolvix/db` `createCompetitorWatchRuntime`; `OpsJobKind.COMPETITOR_WATCH`, migración `competitor_watch`): cada export de Xray de un nicho
    (también los sustituidos) es una foto fechada de la primera página. Al subir uno nuevo se compara el top 10 orgánico (por ingresos, sin
    patrocinados) con el anterior y se crean alertas de **evento** para cada producto activo del nicho: **nuevo competidor** con ≥ 5 % de los
    ingresos del top (WARNING desde el 10 %), **bajada de precio** ≥ 10 % (WARNING), **avalancha de reseñas** (+30 % y ≥ 100; INFO) y **salto de
    BSR** (mejora ≥ 50 %; INFO). Clave por competidor × export × producto: repetir la comparación no duplica. Webhook en LIVE como el resto.
    Tarjeta «Vigilancia de competidores» en `/laboratorio` (primer y último precio, BSR y reseñas; nuevos marcados), aviso en la casilla de
    subida y `pnpm ops:competitors`. SANDBOX: `xray-silicone-containers-2.csv` (`scripts/build-xray-week2.py`: FoldEat −15 %, Lunora +230 reseñas,
    Trailbox BSR 3980 → 1850 y el nuevo Plegaly) → 4 alertas. 536 tests.
  - **6 · Inventario y caja tras el lanzamiento** (`@evolvix/marketplaces` `getInventorySummaries` (FBA Inventory API v1, paginada, una vez por
    marketplace y lectura) → `LaunchSales.inventory`; `@evolvix/ops` `planInventory` + `inventoryAlerts`, puros, política `evolvix-inventory-2026.12`;
    sin migración): la lectura semanal de ventas suma el stock FBA del ASIN (disponible + en camino, todas sus SKU) y, con el **ritmo real** (ventana
    de Amazon Ads si la hay, si no todo el lanzamiento) y el lead time de la evaluación (fabricación + tránsito + 7 días de recepción, como M12),
    calcula cobertura, fecha de rotura, **punto de pedido** (`d·LT + z·CV·d·√LT`, mínimo 7 días de seguridad), fecha límite para pedir y **pedido
    sugerido** (cubre el lead time + 90 días; mínimo el MOQ) con la caja: coste aterrizado de la evaluación y depósito del 30 % al proveedor.
    Estados: cubierto, reponer pronto (≤ 14 días), **reponer ya** (WARNING), **riesgo de rotura** (no llega aunque pidas hoy; CRITICAL), exceso
    (> 180 días), sin lectura, sin ventas, sin lead time. Las dos alertas son de estado del trabajo de ventas (se cierran solas); la bandeja del CEO
    añade «Pagar reposición» (`REORDER`): **el pago es humano**. Columna «Stock» en `/aprendizaje`, línea en `pnpm ops:sales`. TikTok y Walmart:
    sin conector de stock (lo dice). SANDBOX: `amazon-inventory.json` (`scripts/build-amazon-inventory.py`: 2 páginas, contenedores en 2 SKU con
    480 + 240 en camino, ventilador 470, un ASIN ajeno) → contenedores «reponer ya» (12,3 uds/día, punto de pedido 788, pedido ~1.170 uds,
    ~6.400 $). 543 tests.
  - **7 · TACoS de TikTok Shop por API** (`@evolvix/marketplaces` `TikTokAdsClient`: TikTok API for Business v1.3, `advertiser/info` + informe
    integrado BASIC campaña × día en tramos de ≤ 30 días y todas sus páginas; política `tiktokAds`): `TIKTOK_ADS_ACCESS_TOKEN` + `TIKTOK_ADS_ADVERTISER_ID`.
    El gasto de un producto es el de las campañas **cuyo nombre lleva el id del producto de TikTok Shop** (convención comprobable en Ads Manager);
    ventana = todo el periodo de la lectura en días completos de la zona horaria del anunciante; base del TACoS = ingresos liquidados de la misma
    lectura (pueden faltar los pedidos más recientes: el TACoS puede salir algo alto, se avisa); ACOS = gasto / compras atribuidas en la tienda.
    Divisa distinta entre la cuenta y la tienda → sin TACoS, con el motivo; ninguna campaña con el id → «introduce el TACoS a mano». El borrador de
    la lectura lleva TACoS y ACOS como con Amazon Ads, y el CEO delegado confirma con él (`evolvix-delegation` sin cambio de reglas). Nueva fuente
    **TikTok API for Business** (13 conexiones; prueba = moneda y zona horaria del anunciante). SANDBOX: `tiktok-ads.json`
    (`scripts/build-tiktok-ads.py`: campaña «GMV Max · <id> · contenedores» y una de marca que se ignora, 2 páginas) → contenedores en TikTok US:
    TACoS ≈ 13,6 %, ACOS ≈ 32 %. 546 tests.
  - **10 · Usuarios con roles y registro de auditoría** (`@evolvix/db` `createAccessRuntime`; `User`, `AuditEvent`, migración `users_audit`):
    cada persona entra con su correo y su contraseña (scrypt N=2¹⁵, ≥ 12 caracteres; correo desconocido, contraseña mala o usuario desactivado
    dan la misma respuesta y el mismo tiempo). La contraseña compartida del equipo sigue entrando como **propietario** (correo vacío). La
    cookie (v2) firma el usuario y su rol con HMAC; las v1 siguen valiendo como propietario. Roles:
    - **Propietario**: todo, y solo él usuarios, registro de auditoría, decisiones de producto, política (aceptar calibración, volver a la del
      código), piloto automático y delegación;
    - **Operador**: el día a día (nichos, subidas, evaluaciones, agentes, enjambre, análisis, alertas, ventas, Top 5);
    - **Lector**: mira; ninguna escritura.
    Dos capas: el `middleware.ts` responde 403 a un lector que lanza una server action o escribe en la API y a quien no es propietario en
    `/usuarios` y `/auditoria`; cada una de las 45 server actions empieza por `guard(acción, rol mínimo, argumentos)`, que vuelve a leer el usuario
    en la BD (desactivarlo corta el acceso al instante) y registra el evento **OK o DENIED** con la sala, la IP y un resumen de los argumentos
    (contraseñas, claves y tokens como «[oculto]», textos cortados a 80). También se registran entradas (OK y fallidas) y salidas (`POST /salir`,
    que un lector puede usar). Las decisiones del Command Center guardan el nombre de quien decide. Salas `/usuarios` (crear, cambiar rol,
    activar/desactivar, cambiar contraseña; nadie se quita a sí mismo el rol de propietario) y `/auditoria` (200 últimos, filtros por persona,
    acción y resultado). Sin contraseña configurada (SANDBOX local) el acceso sigue abierto y se registra como «Acceso abierto». 549 tests.

- **IA de OpenAI y Hostalia** (2026-12-09; el CEO: «adáptalo todo al hosting de Hostalia y a la IA de la API de OpenAI»):
  - **Proveedor LIVE por defecto = OpenAI** (`OpenAIProvider`, Chat Completions con llamadas a funciones, `fetch` inyectable sin SDK). El resto
    del sistema sigue hablando un único formato interno (bloques texto / `tool_use` / `tool_result`): el adaptador lo traduce (herramientas →
    funciones, resultados → mensajes `tool` justo después de la llamada, errores con prefijo `ERROR:`, bloques de pensamiento descartados) y
    vuelve (llamadas → `tool_use`, `finish_reason` → `end_turn`/`tool_use`/`max_tokens`/`refusal`, uso con tokens en caché). Así el bucle de
    agente, la evidencia por `tool_use` id, los briefs y Jarvis no cambian. Jarvis transmite por SSE (texto en directo y llamadas a funciones
    montadas por fragmentos). Reintentos 429/5xx con `Retry-After` (tope 30 s); los errores nunca muestran la clave (`sk-…`).
  - Selección: `EVOLVIX_LLM_PROVIDER` (`openai` | `anthropic`); sin él, OpenAI salvo que solo haya credenciales de Claude (servidores antiguos).
    El modelo sale siempre de `EVOLVIX_LLM_MODEL` (el código no fija ninguno); `EVOLVIX_LLM_REASONING=on` envía el esfuerzo de cada agente
    (`reasoning_effort`, xhigh/max → high) para modelos de razonamiento. Opcionales `OPENAI_PROJECT_ID`, `OPENAI_ORG_ID`, `OPENAI_BASE_URL`.
  - **Memoria de Jarvis**: `OpenAIEmbedder` con la misma clave y `EVOLVIX_EMBEDDING_MODEL` (pide `dimensions` = 1024, la columna); sin modelo
    de embeddings la memoria sigue léxica (no es un error: la clave también sirve a los agentes). Voyage sigue disponible.
  - Conexiones: `ANTHROPIC` → **`OPENAI`** («API de OpenAI», prueba gratuita `GET /models/{id}` del modelo de chat y del de embeddings, sin
    prompt; con `EVOLVIX_LLM_PROVIDER=anthropic` prueba Claude) y `VOYAGE` → **`EMBEDDINGS`**. Puesta en marcha: «Agentes y Jarvis (OpenAI)»
    exige `OPENAI_API_KEY` + modelo. Textos de gasto y piloto: «la IA» en lugar de «Claude» (el agente de código sigue siendo Claude Code).
  - **Hostalia**: `deploy/hostalia/ia.sh` pide la clave **sin mostrarla** (`read -s`), los ids de los modelos y si es de razonamiento; escribe
    `.env.production` sin pasar la clave por `sed` (600), aplica con `actualizar.sh --sin-git`, prueba `ops:connections --probe OPENAI EMBEDDINGS`
    y, si cambia el modelo de embeddings, re-embebe los criterios (`db:seed --essentials`). `instalar.sh` y la guía (paso 6) lo indican.
    `ops:connections --probe` acepta claves concretas.
  - 556 tests (… · 65 agents · 45 jarvis · …): traducción de la conversación, llamada y respuesta, reintentos y rechazos, streaming con llamadas
    por fragmentos, prueba sin prompt, embeddings y un turno LIVE de Jarvis completo sobre el formato de OpenAI.

- **Director de Proyecto** (2026-12-10; el CEO: «un director que haga un plan de acción para invertir 6.000 € en producto inicial más PPC aparte,
  en China, que calcule costes, tiempo y beneficio y cuya misión sea el éxito del proyecto»):
  - **Motor puro** `directorPlan` (política `evolvix-director-2026.12`): candidatos = PASS, no duplicados, etapa activa; el preferido supera los
    filtros del Top 5 de hoy, cumple el MOQ y tiene el mejor ROI **conservador** (el caso malo decide, no el bueno).
  - **Lote** (`lotForBudget`, búsqueda binaria): del presupuesto salen una reserva del 5 %, muestras (150 €) e inspección (250 €); el resto paga el
    mayor lote cuyo coste en caja (aterrizado con `computeUnitEconomics` al tamaño real del envío, fijos repartidos, + IVA de importación) cabe.
  - **Calendario**: muestras 10 d + revisión 4 + negociación 3 → pedido (día 17) → fabricación y tránsito de la evaluación → recepción → venta.
  - **PPC aparte**: CPC mediano de las keywords del nicho, puja tope al ACOS objetivo (80 % del de equilibrio) → coste por pedido; 30 días de
    lanzamiento con presupuesto diario fijo (70 % de las ventas por PPC) y después un TACoS del 10 %; reparto Auto 20 / Broad 30 / Exact 50.
  - **3 escenarios** (conservador 25 % del ritmo de un vendedor típico del top 10 con −5 % de precio o el sesgo real de precio si es peor, base 40 %,
    optimista 60 %; rampa de 30 días al 50 %): caja día a día con depósito 30 %, saldo, aduana, IVA recuperado a 60 días, liquidaciones con el
    desfase del canal y almacenaje extra si se vende lento → beneficio tras PPC, ROI, fecha de recuperación, caja máxima, fecha de reposición.
  - **Éxito** = ROI tras PPC ≥ 30 % en base, caja recuperada en ≤ 240 días, sin pérdidas en el conservador y supera el Top 5. Si algo falla, el
    plan sale CONDICIONAL con la condición (p. ej. negociar el MOQ) o ESPERAR; KPI con qué hacer si no se cumplen; riesgos; alternativas.
  - **Plan de acción** con fechas y coste: SISTEMA (cotizaciones, validación de muestras, listing, revisión de 30 días) o **CEO** (pagar muestras,
    depósito, inspección, saldo, aduana, registrar la marca, publicar y lanzar el PPC, segundo lote).
  - `createDirectorRuntime` + `DirectorPlan`; el piloto lo recalcula tras el Top 5; nodo `PROJECT_DIRECTOR` en el organigrama (24/7); sala
    `/director` (presupuesto editable solo por el propietario, curva de caja con tabla, plan de acción); `pnpm ops:director`.
  - En los datos de demostración: «Contenedores plegables», 936 uds (MOQ 1000 → negociar), 9.639 € en total (6.000 producto + 2.489 PPC + 1.150
    lanzamiento), beneficio base 3.833 € (ROI 41 %), conservador 2.727 €, caja recuperada en 166 días.
  - **Error corregido**: la fecha de la lista de misiones (Sala de Juntas) y la de la decisión del Kanban se formateaban sin zona horaria en el
    navegador → diferencia servidor/cliente (error de hidratación) con el servidor en UTC y el CEO en Madrid. Ahora Europe/Madrid.
  - 568 tests (123 gatekeeper · 61 connectors · 42 marketplaces · 65 agents · 51 intelligence · 45 jarvis · 129 ops · 31 integración Postgres/Redis ·
    21 web) + smoke E2E sin errores (incluye `/director` con 6.000 €).
  - **El equipo trabaja para el Director 24/7** (2026-12-10; el CEO: «¿elige solo? Que tenga a todos los agentes trabajando para él 24/7»;
    política `evolvix-director-2026.12.1`):
    - **Veto del equipo** (`teamVerdict`): Jarvis propone REJECT, un Head da NO_GO en su brief o un agente da NO_GO en la última evaluación → el
      Director planifica el siguiente candidato (los vetados van al final; si todos lo están, ESPERAR). Sin revisión del equipo → CONDICIONAL;
      Jarvis HOLD → condición «pide más datos».
    - **Encargos** (`directorOrders`, el piloto los ejecuta primero y dentro de sus topes de IA y scrapers): revisión completa de su producto por
      Jarvis + 2 Heads + 6 agentes en cada evaluación nueva y al menos cada 3 días; misión de los scouts sobre su mercado cada 24 h (LIVE: el propio
      producto; SANDBOX: el nicho grabado de su categoría), nunca dos misiones a la vez y sin mover la rotación de temas. Tras la revisión, re-planifica.
    - **Equipo** (`directorTeam`): los 20 nodos del organigrama con su estado (hecho, en curso, encargado, veta, falló, vigila 24/7, en espera), lo que
      dicen y su enlace. Sala `/director`: tabla «Equipo del Director · 24/7», encargos del próximo ciclo y «Poner al equipo a trabajar ahora»
      (un ciclo del piloto, operador); `pnpm ops:director` lista el equipo.
    - **Error corregido**: el cronómetro de los agentes de la Sala de Juntas arrancaba con el reloj del servidor y del navegador por separado: con una
      misión en marcha al cargar (ahora frecuente, por los encargos del Director), error de hidratación. Arranca solo en el navegador.
    - 573 tests (… · 134 ops · 31 integración · …) + smoke E2E sin errores (20 miembros, ciclo desde la sala).
  - **Se vende en EE. UU.** (2026-12-10; el CEO: «En USA venderemos»; política `evolvix-director-2026.12.2`): `targetMarketplace: "AMAZON_US"`. El plan
    usa siempre la economía de Amazon US (aunque el marketplace principal del candidato sea otro); un candidato sin Amazon US en su evaluación no se
    planifica y lo dice. La marca se solicita en la oficina del país donde se vende (Brand Registry pide esa marca): **USPTO 350 $** (tasa oficial base,
    1 clase), EUIPO 850 €, UK IPO 170 £; sin abogado ni GS1. Con `targetMarketplace: null` cada candidato se planifica en su marketplace principal.
    Datos de demostración: lanzamiento 622 € (antes 1.150 €), beneficio base 4.361 € (ROI 49,5 %), conservador 3.255 €. 574 tests.

  - **Mesa de lanzamiento** (2026-12-10; el CEO: «quiero agentes en cada uno de los puntos: aranceles, aduanas y trámites de importación, la
    marca, impuestos y agentes especiales en cada sector, con departamentos en cada área»; política `evolvix-launchdesk-2026.12`, `launchDesk`, puro):
    - **Importación y Aduanas** (`HEAD_IMPORT`): **Agente de Aranceles** (valor en aduana FOB, arancel + adicional + MPF/HMF por unidad y por lote;
      estrés +10/+25/+50 pp recalculando `computeUnitEconomics` al tamaño del lote; colchón = subida que deja el escenario conservador en 0 €; bloquea
      con < 5 pp, vigila con < 25 pp; si el caso malo ya pierde, avisa: es condición del Director), **Agente de Aduanas y Trámites** (importador de
      registro, agente de aduanas y fianza al pedir, ISF 3 días antes de zarpar en marítimo, documentos y etiquetas FBA 5 días antes) y **Agente de
      Compras** (si el lote no llega al MOQ, borrador en inglés al proveedor y paso fechado).
    - **Marca y Legal** (`HEAD_LEGAL`): **Agente de Marca** (búsqueda del nombre el día 0, clase de Niza del sector, USPTO con abogado colegiado en
      EE. UU. — obligatorio para solicitantes extranjeros —, base 1(b), Brand Registry con el número de solicitud a los 7 días; un conflicto de marca bloquea).
    - **Impuestos** (`HEAD_TAX`): **Agente Fiscal** (sales tax lo recauda Amazon, W-8BEN-E, convenio España–EE. UU. y establecimiento permanente a
      confirmar con el asesor, sin IVA español en la venta en EE. UU., beneficio tras un IS del 25 % de referencia en cada escenario).
    - **Sectores** (`HEAD_SECTORS`): un **especialista por sector** del pipeline (`SECTOR_<SLUG>`, dinámico): el del producto elegido lista los
      controles de su playbook y los requisitos de compliance de EE. UU. (`deriveComplianceRequirements`: NOT_FEASIBLE bloquea, pendiente vigila y
      fecha los certificados al pedir; categoría restringida vigila); los demás vigilan sus productos.
    - Los pasos de la mesa entran en el plan de acción con su agente («Lo prepara: …»); sus bloqueos son condiciones del plan y vetan al producto como
      el equipo (el Director planifica el siguiente o espera). El equipo del Director pasa a 29 nodos + especialistas (32 en los datos de demostración).
    - Datos de demostración: 4 departamentos, 8 agentes, 3 puntos a vigilar (MOQ 936/1000, marca USPTO con abogado, certificado FDA de contacto con
      alimentos), 10 trámites con fecha; colchón arancelario 124 pp (+25 pp cuestan 654 € de beneficio); base tras impuestos 3.271 €, conservador 2.442 €.
    - 583 tests (… · 51 intelligence · 144 ops · 31 integración · …) + smoke E2E sin errores (mesa con sus 4 departamentos, 32 miembros del equipo).
  - **Logística, Calidad y Jarvis sobre el proyecto** (2026-12-10; el CEO: «Dale caña»):
    - **Logística** (`HEAD_LOGISTICS` + **Agente de Flete**): m³ y peso del lote, peso facturable (W/M en marítimo, ÷6000 en aéreo), flete + seguro en €,
      propuesta de FCL desde 15 m³ en LCL (un 20' ≈ 28 m³), mercancía peligrosa (litio, aerosol, químicos) o frágil → vigilar, sin cotización de flete →
      vigilar; paso «Reservar el flete con el transitario» 10 días antes de zarpar (salvo DDP).
    - **Calidad** (`HEAD_QUALITY` + **Agente de Calidad**): muestra AQL (nivel II, 2,5 graves / 4,0 leves, tabla de referencia en la política) según el lote;
      los defectos de las reseñas 1-3★ con ≥ 15 % de las negativas: si tienen arreglo se exigen en la muestra, si no se vigilan (no se promete corregirlos);
      sin reseñas minadas → vigilar. Pasos: lista a las fábricas el día 0 y criterios al inspector 3 días antes de la inspección.
    - **Jarvis** `project_plan` (intención `PROJECT`, sin delegar en agentes ni proponer): lee el último `DirectorPlan` (`JarvisData.projectPlan`) y responde
      con la inversión, el beneficio por escenario antes y después de impuestos, condiciones, lo que vigila la mesa y los próximos pasos del CEO con fecha.
    - Datos de demostración: 6 departamentos, 2,25 m³, 515 kg, flete ~260 € en LCL; muestra de 80 (graves ≤ 5, leves ≤ 7), exigir «Tapas que gotean»,
      vigilar «Grietas tras lavavajillas» (sin arreglo); 13 trámites con fecha. 33 nodos en el organigrama.
    - 586 tests (… · 46 jarvis · 146 ops · 31 integración · …) + smoke E2E sin errores (6 departamentos, Jarvis responde con el plan del Director).
    - **Pendiente**: una agenda semanal de lo que vence necesita una fecha de arranque fija del proyecto (hoy el plan se recalcula cada día desde hoy).
  - **Control de riesgo estricto e informe del nicho con fotos** (2026-12-11; el CEO: «que se vuelvan muy estrictos y garanticen o afinen mucho los
    números y minimicen el riesgo, y los informes con fotos y avanzados de por qué sí este nicho y sus sub-nichos creados»):
    - **Control de riesgo** (`rigorReview`, puro, política `evolvix-rigor-2026.12`; Director `evolvix-director-2026.12.3`): el plan completo
      (`planProject`, inyectado) se recalcula con cada imprevisto en su valor adverso (precio −10 %, coste de fábrica +15 %, flete y fijos del envío
      +50 %, arancel +10 pp, ventas −30 %, CPC +30 %, conversión PPC −25 %), con todos a la vez (caso pésimo) y en las 128 combinaciones (los 4 mejores
      candidatos; sin azar). Calidad de los 9 datos que mueven el dinero (MEDIDO 1 · DECLARADO 0,6 · REFERENCIA 0,3 · FALTA 0; el coste cuenta como
      medido con ≥ 2 cotizaciones pegadas) con cómo afinar cada uno. Bloquea (un imprevisto hace perder el base, caso pésimo > 25 % de pérdida,
      < 60 % de combinaciones con beneficio, caja que no vuelve) o avisa (> 10 %, < 90 %, caja después de 365 días, ACOS al CPC de mercado sobre el de
      equilibrio, dato < 70 %). Los bloqueos vetan como el equipo; avisos y bloqueos entran en las condiciones y el éxito exige superarlo.
    - **Informe del nicho** (`nicheDossier`, puro, `evolvix-dossier-2026.12`; `createDirectorRuntime().dossier()`; sala `/director/informe`, imprimible):
      fotos del producto (estudio de mercado), por qué este nicho (12 métricas a favor ≥ 0,7 / vigilar / en contra < 0,4, de más a menos peso), mercado
      del Xray orgánico (sin patrocinados ni duplicados: facturación, banda de precio, top 3, recién llegados < 100 reseñas, tendencia, búsquedas y CPC),
      competencia con fotos (`gateway.catalogImages`, catálogo de SP-API; sin foto → vacío con el motivo), defectos de las reseñas ≥ 15 %, escenarios y
      control de riesgo, marcas que contienen el producto y las de su sector con sus sub-nichos, por qué no los otros, riesgos y fuentes.
    - Datos de demostración: control «con avisos» (376 € en el caso pésimo, base 4.361 €, 128/128 combinaciones, dato 74 %, ACOS de mercado con estrés
      49,1 % frente a 36,6 % de equilibrio); el ventilador de cuello queda bloqueado (precio −10 % → pierde 903 €). Informe: 10 competidores, 1 con foto
      (solo hay grabación del primero), marca EVX-HOGA en observación.
    - **Hallazgo del modelo**: la puja del PPC está topada al ACOS objetivo, así que CPC y conversión apenas mueven el beneficio (−26 €) y las ventas
      lentas mueven la caja, no el beneficio del lote; por eso el control mira también la fecha de recuperación y el ACOS al CPC de mercado.
    - **Error corregido** en un test: la BD de tests compartida pasó de 500 evaluaciones y la del test de F1 quedaba fuera de la lista; se comprueba por id.
    - 600 tests (123 gatekeeper · 61 connectors · 42 marketplaces · 65 agents · 51 intelligence · 46 jarvis · 160 ops · 31 integración · 21 web) + smoke E2E
      (7 imprevistos, informe con sus secciones y fotos).

- **Centro de mando en vivo y estudio creativo** (2026-12-12; el CEO: «quiero algo espectacular… paneles en tiempo real y datos exactos» con una
  captura de ejemplo, y «quiero directores de marketing y diseño, los mejores, creándolo todo»):
  - **Diseño claro de Evolvix** (el CEO eligió claro entre los dos ejemplos: «lo quiero todo en claro y diseñado al milímetro»): fondo `#f4f7fa`,
    paneles blancos con sombra suave, texto `#0f1d2b`, acento turquesa (`#0f766e` para texto, 5,5:1 sobre blanco; `#0d9488` solo decoración),
    marca «E» propia en SVG, barra lateral por grupos (Mando, War Room, Operación, Sistema) con la sala activa, barra superior con estado y reloj
    de Madrid (arranca solo en el navegador), saludo con el nombre de quien entra. Series validadas sobre `#ffffff`: `#0f8f84`, `#c26a00`, `#6d5ae6`.
    Todo color sale de variables CSS: `data-theme="dark"` en `<html>` activa el War Room oscuro (series validadas sobre `#0f1d2e`: `#12b0a4`,
    `#d9840a`, `#8b7cf6`). Las terminales de la Sala de Juntas siguen oscuras a propósito. Organigrama en rejilla adaptable (≥ 250 px por departamento),
    en el orden del código; Marketing y Diseño marcados 24/7. El flujo de actividad agrupa líneas idénticas seguidas (×n).
  - **Centro de mando en vivo** (`/`): `liveBoard` (puro) sobre `createLiveRuntime().snapshot()` (ventanas acotadas: 2 h de eventos, 24 h de
    ejecuciones, 14 días de evaluaciones); SSE `/api/live` cada 4 s (solo si cambia, con latido). KPI con curvas y tooltip, barras cada 5 min,
    flujo de actividad (enjambre, agentes, alertas, piloto, decisiones), radar de los agentes en curso (posición derivada del nombre, sin azar) y
    estado de la plataforma. Cada cifra es un recuento de filas.
  - **Estudio creativo** (`creativeStudio`, puro; `/director/estudio`): Director de Marketing (Estratega de marca, Copywriter, Agente de creadores
    y UGC) y Director de Diseño (Diseñador de marca, de listing, de packaging), nivel 2 bajo el Director. Promesas = defectos ≥ 10 % de las
    negativas **con arreglo** (glosario ES→EN de la política; sin traducción → al copywriter; sin arreglo → no se promete); listing en inglés
    (título ≤ 200 con las 2 keywords de más volumen, 5 bullets ≤ 250, backend ≤ 249 bytes sin repetir palabras); claims solo con el certificado
    `OBTAINED`; canales con los números del plan (PPC) y referencias marcadas (Vine 200 $, cupón 10 %); paleta por sector; 7 imágenes con las
    medidas reales; A+; caja +1 cm con «Made in China» y FNSKU; vídeo de 30 s; 6 pasos fechados antes del lanzamiento (CEO / persona / sistema).
    Sus 8 nodos entran en el equipo del Director (`TeamFacts.studio`). Organigrama: 41 nodos.
  - 610 tests (… · 51 intelligence · 169 ops · 32 integración · 21 web) + smoke E2E (centro de mando «En directo», estudio con 6 agentes y 7 imágenes).

- **Contacto con proveedores y empresa en movimiento** (2026-12-12; el CEO: «es todo muy básico, nada en movimiento… sistema autodidacta y
  autoindependiente sin humanos… contacta con proveedores por AliExpress y Alibaba, busca fábricas, observa anuncios 24 h»):
  - **Agente de Contacto con Proveedores** (`planOutreach`, puro, `evolvix-outreach-2026.12`; nodo `SUPPLIER_OUTREACH` bajo Importación):
    - productos: el del Director y el Top 5 de hoy (máx. 3); fábricas: las del radar de Alibaba/1688 de los últimos 30 días (`factoryLeads`);
    - coincidencia = cuota de los términos del nombre (o de una de las 3 keywords de más volumen del nicho) en el anuncio: ≥ 0,4 parecido (se
      pregunta si fabrican el nuestro), ≥ 0,8 el mismo; filtros: verificada o Trade Assurance, ≥ 2 años, MOQ ≤ 2× el lote, coste ≤ 1,15× el de la
      evaluación; ranking 35 % radar · 25 % coincidencia · 20 % coste · 10 % MOQ · 10 % confianza; 5 por producto;
    - RFQ en inglés con lote del Director, medidas y peso, marca blanca + FNSKU + «Made in China», mejoras de las reseñas (glosario del estudio),
      certificados de EE. UU. y 6 preguntas (FOB a 1× y 2× el lote, muestras, plazo, pago 30/70, cartón, informes); 1688 → agente de compras en China;
    - 10 mensajes nuevos al día como mucho; recordatorio a los 3 días (2 como mucho) y cierre 4 días después del último;
    - `parseSupplierReply`: precio, MOQ, plazo y muestra solo con su unidad (US$/USD/$, pcs, días), con la frase como evidencia; una respuesta con
      precio pasa a las cotizaciones del producto (`SUPPLIER_QUOTES`: Sourcing, agentes y control de riesgo del Director la leen);
    - muestras rápidas: anuncios de AliExpress del scout de arbitraje (3 uds, las compra una persona).
  - **Sin humanos, con honestidad**: en LIVE envía por `EVOLVIX_OUTREACH_WEBHOOK_URL` (buzón o automatización del CEO) y recibe por
    `POST /api/proveedores/respuesta` con `EVOLVIX_OUTREACH_INBOUND_TOKEN` (≥ 24, comparación en tiempo constante; única escritura sin sesión);
    sin canal o en SANDBOX los mensajes quedan «Preparada» y nada se envía. El piloto lo ejecuta en cada ciclo (`OUTREACH`).
  - **Movimiento**: paneles que entran, barras que crecen, contadores que cuentan hasta la cifra exacta (`CountUp`), borde de gradiente giratorio,
    auroras, teletipo con los últimos movimientos, red de la empresa (fuentes → departamentos → JARVIS → resultados) con partículas por cada enlace
    (más rápidas en los departamentos con agentes trabajando) y «Empresa autónoma · 24/7» con lo hecho en 24 h (misiones, anuncios, fábricas,
    proveedores, decisiones, cotizaciones; recuentos de las tablas). Todo se detiene con `prefers-reduced-motion`.
  - El panel de evaluaciones de `/` muestra los 12 mejores (uno por nombre) y las 10 últimas: antes listaba cientos de filas de pruebas.
  - Tests: 4 del motor + 1 de integración; smoke: red del enjambre, ejecutar el agente, solicitud con precio FOB y respuesta leída como cotización.

- **El Cerebro** (2026-12-12; el CEO: «queremos una máquina que piense sola… un cerebro que piense solo y mande y haga que actúen con el
  objetivo de hacer rentable el proyecto»):
  - **Motor puro** `brainThink` (`evolvix-brain-2026.12`): percibe 8 resultados clave del plan del Director, el Top 5, proveedores y misiones;
    diagnostica el cuello de botella (máx. peso × (1 − progreso)); recuerda la tasa de acierto de cada tipo de orden (una orden «acierta» si su
    resultado clave sube en el ciclo siguiente o se mantiene en el objetivo; contracción `(aciertos + 1,5) / (intentos + 3)`); decide por reglas
    (MOQ → negociar con fábricas, dato débil → reseñas/cotizaciones/persona, reserva → misión, evaluación antigua → re-evaluar, plan
    vetado/condicional → replan) con prioridad = tirón × tasa; ordena como mucho 4 por ciclo y espera lo que no toca (misión y replan cada 6 h,
    gasto, pausa).
  - **Manda**: `commandPlan` convierte las órdenes en acciones del ciclo del piloto (marcadas `brain`), quita las que chocan con el mismo
    producto y deja una misión como mucho. Cada ciclo se guarda en `BrainCycle` con qué orden corrió de verdad.
  - Sala `/cerebro` (primera del menú): cerebro animado (núcleo con el progreso, 8 resultados clave, sinapsis de percepción y de órdenes,
    cuello de botella pulsando), razonamiento por etapas, órdenes en 3 columnas (ordenadas, en espera, persona), lo aprendido y la memoria;
    «Pensar y actuar ahora». `pnpm ops:brain`.
  - Datos de demostración: 75,1/100, cuello de botella «producto elegido y listo» (plan CONDICIONAL por el MOQ) → negociar el MOQ con fábricas;
    5 cosas para una persona (canal de envío, HTS, SP-API, flete, datos que pide Jarvis).
  - **Error corregido**: el plan del Director guardaba `createdAt` con la hora real en vez del reloj inyectado (los tests con reloj fijo veían
    el plan como antiguo).
  - 622 tests (… · 179 ops · 34 integración · 21 web) + smoke E2E (sala del cerebro, ciclo desde la sala).

- **Tienda multi-sub-nicho** (2026-12-12; el CEO: «6.000 euros para compra de stock creando un nicho y cogiendo varios subnichos en una misma tienda
  online en los marketplaces que decidamos»):
  - **Motor puro** `storePlan` (`evolvix-store-2026.12`, dentro de cada plan del Director): sub-nicho = último nivel de la categoría (o el primer
    término del nombre); un líder por sector × sub-nicho entre los PASS (primero los que superan el Top 5, después el mejor ROI conservador).
  - **Reparto**: cada sub-nicho financia su MOQ con su parte de un **envío consolidado** (fijos del envío ÷ k) y se completa hasta 150 días de
    ventas base; de k = 4 a 1 se elige el mayor k en el que **todos** ganan dinero en el caso conservador (si ninguno, el de mejor conservador).
    La tabla «¿Cuántos sub-nichos?» enseña lo que cuesta o gana diversificar; lo que sobra queda para el siguiente sub-nicho.
  - **Marketplaces**: el CEO los marca en la sala (propietario); el primero recibe el stock y el resto se comprueba con la economía de la
    evaluación (PRINCIPAL / rentable / no rentable / sin evaluar; mismo stock si comparten aduana).
  - **Una marca** (`EVX-…`) para toda la tienda: el registro se paga una vez. Curva de caja combinada base/conservador por semanas.
  - **Pendientes**: productos REVIEW de sub-nichos nuevos, los que esperan al 2.º lote (con el motivo) e ideas de la política (hipótesis, no datos)
    → misiones de los scouts en LIVE.
  - Datos de demostración: «Hogar y cocina», 1 sub-nicho (Contenedores, 6.000 €); Food Storage necesita ~6.298 € por su MOQ de 1000 y espera al
    2.º lote; 3 ideas para los scouts. Con productos de MOQ pequeño (test) reparte entre 3 sub-nichos con un tercio del envío cada uno.
  - 628 tests (… · 185 ops · 34 integración · 21 web) + smoke E2E (tienda con Walmart US marcado).


- **Diseño v3 «Precision»** (2026-12-12; el CEO: «quiero llevarlo al siguiente nivel, el sistema parece hecho con Claude, algo básico»):
  - Diagnóstico: sin tipografía real cargada (se nombraba Inter y caía en la del sistema), degradados y texto brillante, píldoras turquesa por
    todas partes, menú largo y párrafos explicativos bajo cada título.
  - **Tipografía Geist** (sans y mono, servida por la propia web) con cifras tabulares; tokens nuevos: fondo `#f6f7f9`, tinta `#0b1220`,
    primario tinta (los botones principales ya no son turquesa; el acento queda para estado y foco), bordes finos y paneles planos;
    **tema grafito oscuro** con series validadas sobre `#111316` (`#12b0a4`, `#d9840a`, `#8b7cf6`, `#e0609c`).
  - **Armazón**: barra lateral de 248 px por áreas (Mando, Proyecto, Inteligencia, Operación, Sistema) con las sub-salas del Director anidadas,
    contadores monoespaciados, persona y salida abajo; barra superior con migas de pan, estado, reloj de Madrid y cambio de tema (cookie
    `evx-theme`, se pinta en el servidor); **paleta de órdenes ⌘K** (o «/») para ir a cualquier sala o cambiar el tema. Una sola fuente:
    `lib/nav.ts`. `NavLink` desaparece.
  - **Cabecera de sala** (`PageHeader`): título, una línea, acciones a la derecha con la misma geometría y el método plegado en «Cómo funciona».
    Aplicada en Centro de mando, Cerebro, Jarvis, Director, Top 5 y Proveedores; el resto hereda la gramática por CSS (h1 + párrafo).
  - Smoke: la página ya tiene dos `<header>` (barra superior y cabecera de sala) → los selectores usan `main header`.
  - 628 tests (sin cambios de lógica) + smoke E2E sin errores.

- **Escáner de catálogo** (2026-12-12; el CEO: «análisis avanzados de todos los productos de Amazon, Walmart, eBay, Etsy y otros marketplaces, uno a uno»):
  - **Honestidad**: ninguna API entrega el catálogo entero (Amazon tiene cientos de millones de fichas); el escáner barre por palabra clave (hasta 10 por
    barrido) la primera página de cada marketplace y dice cuántos resultados declara cada uno.
  - **Conectores oficiales nuevos**: eBay Browse API (token de aplicación, solo lectura; precio, envío, país de origen y vendedor) y Etsy Open API v3
    (precio, favoritos, personalizable). Fuentes `EBAY` y `ETSY` en Conexiones (15) con prueba de solo lectura (token / `openapi-ping`).
  - **Motor** `analyzeCatalog` (puro): une la misma ficha en los 12 marketplaces (ASIN o similitud con el título ancla, prioridad Amazon US → … → Etsy)
    y analiza cada producto: demanda ponderada con su confianza, techo de precio en EE. UU. (Amazon, Walmart, TikTok, eBay desde EE. UU.), suelo de origen
    (Temu, AliExpress, eBay desde China; techo del coste de fábrica), margen de cribado (tarifas SP-API a la Buy Box o comisión por defecto, coste aterrizado
    ≈ suelo × 1,55), competencia (ofertas, fichas, Amazon Retail × 0,5), arbitraje, amplitud, huecos en Amazon UE, versión personalizable de Etsy,
    avisos, puntuación, veredicto con motivos y siguiente paso. Un dato que falta puntúa 0, como en el Gatekeeper.
  - Sala `/escaner` (barrido con progreso en vivo, KPI, cobertura por marketplace, tabla filtrable de todos los productos) y `/escaner/[id]` (puntuación por
    componente, escalera de precios, margen con supuestos, oportunidades y todas las fichas con enlace); `pnpm ops:catalog`. No crea evaluaciones.
  - Datos de demostración: 167 fichas → 53 productos (17 en varios marketplaces): 3 candidatos (alfombrilla lamedora, limpiador de patas, juguete de plumas),
    12 a vigilar, 38 descartados.
  - 635 tests (123 gatekeeper · 61 connectors · 42 marketplaces · 65 agents · 55 intelligence · 46 jarvis · 186 ops · 36 integración · 21 web) + smoke E2E.

- **Analista de vendedores** (2026-12-12; el CEO: «otro agente que analice vendedores, nuevos vendedores, en qué invierten, qué les funciona y qué no,
  qué productos tienen más competencia, tenerlo todo muy atado»):
  - **Motor puro** `sellerIntel` (`evolvix-sellers-2026.12`): cada Xray del nicho es una foto fechada de la primera página; el vendedor es la marca
    normalizada (o el vendedor, o el ASIN; Amazon aparte). Nuevo = ficha o vendedor de < 12 meses o recién llegado al top 10. Fichas que salen de la
    primera página cuentan como «no le funciona».
  - **Inversión** por canal con evidencia: PPC (patrocinado), Meta (anuncios activos y días; emparejado por marca o dominio), TikTok (creadores, vídeos,
    comisión), precio frente a la mediana (por debajo o premium) y reseñas al mes. Un canal sin cobertura dice «sin dato», nunca «no invierte».
  - **Resultado**: señales a favor (ingresos +15 %, sube en el ranking, cuota ≥ 5 % siendo nuevo, valoración ≥ 4) y en contra (ingresos −15 %, baja,
    bajó el precio sin vender más, valoración < 4, salió del top) → FUNCIONA / NO_FUNCIONA / ESTABLE / SIN_SEÑAL.
  - **Lecciones**: 11 rasgos comparan la tasa de FUNCIONA con y sin el rasgo (grupos ≥ 2, diferencia ≥ 20 pp; confianza por el grupo menor: 8 media, 20 alta).
  - **Competencia por nicho** (0-100, 7 componentes con peso; el que falta se dice y no puntúa) con la «puerta abierta» (un nuevo que entra) y **productos
    disputados** (pipeline por la competencia de su nicho y los 15 más disputados del escáner).
  - Nichos con la misma primera página (solapamiento de ASIN ≥ 0,6) se fusionan: los datos de demostración tenían decenas de copias de pruebas.
  - `createSellerIntelRuntime` (Xray de todos los nichos, Meta y TikTok de 60 días, último escáner) + `SellerIntelReport`; corre en la acción `WINNERS` del
    piloto y tras cada subida de Xray. Nodo `SELLER_ANALYST` bajo el Head of Market Intelligence (43 nodos). Salas `/vendedores` y `/vendedores/[key]`.
  - Datos de demostración: 21 vendedores, 2 nichos (mascotas 89,3 ALTA; contenedores 17,2 BAJA con la puerta abierta de Plegaly), 2 nuevos (Plegaly le
    funciona con el 10 % de los ingresos, Foldly salió del top), FoldEat bajó el precio un 15 % sin vender más.
  - 642 tests (123 gatekeeper · 61 connectors · 42 marketplaces · 65 agents · 55 intelligence · 46 jarvis · 191 ops · 38 integración · 21 web) + smoke E2E.

- **Despliegue en AWS** (2026-12-12; el CEO: «es mejor idea usar el hosting de AWS»): `deploy/aws/README.md` (Lightsail con el mismo instalador
  de Hostalia, región us-east-1; después RDS PostgreSQL 16 por emparejamiento de VPC, sin acceso público) y `deploy/aws/migrar-a-rds.sh` (exige una
  base vacía con pgvector, copia de seguridad antes, copia, compara filas de 10 tablas y vuelve sola a Docker si la aplicación no arranca).
  `deploy/hostalia/db.sh` (funciones compartidas) y `copia.sh` copia también una base de datos externa. Probado contra un Postgres con TLS y una
  contraseña con `#@/ñ`: camino bueno (mismas filas, preflight listo) y camino de fallo (vuelve a Docker con la web arriba).

- **Cerebro de anuncios** (2026-12-19; el CEO, con un vídeo sobre cómo hacer 450 anuncios: «Añade un cerebro así»):
  - **Método** (genérico, sin nombres ni marcas del vídeo): 50 ganchos de ≤ 5 s con ángulos distintos × 3 cuerpos «con chicha» (enseñar, romper una
    creencia, demostrar) × 3 llamadas a la acción = 450 anuncios; se publican, se buscan los 5 mejores ganchos, el mejor cuerpo y la mejor llamada; los
    ganchos ganadores vuelven con otro fondo y se escriben ganchos nuevos para batir al control.
  - **Motor puro** (`evolvix-adbrain-2026.12`): los textos (inglés, EE. UU.) salen solo de datos medidos: keywords con su volumen, defectos de la
    competencia **con arreglo** (sin arreglo no se promete), medidas reales, precio del plan y cupón del estudio; sin defectos, cuerpos con medidas y
    precio. Gancho = vistas de 3 s / impresiones, cuerpo = retención / vistas de 3 s, llamada = clics (y compras cuando las hay); cada tasa se contrae
    hacia la media (no gana un gancho por suerte) y solo se juzga con muestra mínima. Control = el de la ronda anterior, si no el anuncio con más compras
    por impresión (≥ 3), si no mejor gancho × cuerpo × llamada; un retador solo lo sustituye con z ≥ 1,96 en compras. CPA frente al beneficio por unidad
    antes de publicidad (lo que escala). Ronda siguiente: control + top 5 con 2 fondos nuevos + 20 ganchos nuevos (primero de los 2 mejores ángulos), todos
    con el mejor cuerpo y la mejor llamada.
  - Lee el export de Meta Ads Manager o TikTok Ads Manager (alias de columnas ES/EN, filas repetidas por día se suman); una fila sin código en el nombre
    se informa, nunca se adivina. Hoja CSV para el editor con cada anuncio y sus tres piezas.
  - Datos de demostración: «Contenedores», 450 anuncios con 56 clips, coste máximo por compra 9,14 $; con los resultados de demostración (aritmética
    fija, solo SANDBOX) gana el ángulo Problema, cuerpo Demostración, llamada Oferta; la ronda 2 tiene 18 ganchos (control + 10 con otro fondo + 7 nuevos).
  - 647 tests (… · 196 ops · 39 integración · …) y la sala probada en el navegador.

- **Servidor potente en AWS** (2026-12-19; el CEO: «adaptarlo para sacarle el máximo rendimiento… a su hosting que tiene mucho y muy potente»):
  - `capacityPlan` (puro) dimensiona por vCPU y memoria: 16 vCPU / 64 GB → 8 copias de la web, 32 agentes, 8 misiones, 4 análisis y 4 trabajos de
    operaciones a la vez, Postgres con 6,4 GB de `shared_buffers` y 278 conexiones; 2 vCPU / 4 GB → los valores de siempre.
  - La web corre en varias réplicas tras Caddy (DNS dinámico, menos conexiones primero, SSE sin búfer, compresión, HTTP/3, caché inmutable de
    `/_next/static`); el worker lee la concurrencia de `EVOLVIX_CONCURRENCY_*`; cada proceso limita su pool de Prisma. Redis en `noeviction`
    (BullMQ no puede perder trabajos).
  - `deploy/aws/potencia.sh` lo detecta y aplica (`--ver` solo enseña); el instalador lo ejecuta. Con RDS no toca Postgres e indica `max_connections`.
  - No sube los topes diarios de IA y scrapers: eso es dinero, no hardware.
  - Probado con la pila de producción completa (imagen Docker, HTTPS con Caddy) simulando 16 vCPU / 64 GB: 8 copias sanas, Caddy con 8 destinos,
    Postgres con 278 conexiones y 6,4 GB de `shared_buffers`, worker con 32 agentes a la vez, acceso con contraseña, salas y directo (SSE) por Caddy.
  - 653 tests (… · 201 ops · 40 integración · …).

- **Servidor de AWS en un comando** (2026-12-20; el CEO: «Haz todo lo que falta»): `deploy/aws/lanzar.sh` se ejecuta en AWS CloudShell con el zip
  subido y crea todo en su cuenta (idempotente): bucket S3 privado con el paquete, rol `evolvix-servidor` (Session Manager + S3 + `/evolvix/*`),
  Elastic IP, grupo de seguridad con solo 80/443, EC2 Ubuntu 24.04 (IMDSv2, gp3 cifrado) cuyo arranque espera a la IP fija y ejecuta `instalar.sh`
  e `ia.sh` sin preguntas (`IA_NO_INTERACTIVO=1`), copia diaria del disco con DLM, y muestra la contraseña al terminar (`--estado` la repite).
  Clave de OpenAI y contraseña cifradas en Parameter Store, nunca en la línea de comandos ni en los registros. Queda fuera de AWS solo el registro
  A en Hostalia. **Error corregido**: `ia.sh` salía en silencio en un servidor nuevo (`current` con `pipefail` cuando aún no había modelo guardado).
  Probado con la AWS CLI simulada (flujo completo y arranque del servidor con `ia.sh` real); no se puede probar contra una cuenta real desde aquí.

- **Mercados por país** (2026-12-20; el CEO: «diferentes usuarios y pantallas tipo GHL que cambias agencias en el menú a golpe de click… yo quiero
  poner mercados países»):
  - **Selector en el menú** (arriba de la barra lateral y en ⌘K): Todos los mercados, EE. UU., Reino Unido, Unión Europea, España, Alemania, Francia
    e Italia, cada uno con sus marketplaces (España = Amazon ES + TikTok Shop ES; UE = los 4 países). Se recuerda en la cookie `evx-market`.
  - **Salas filtradas**: Nichos (y el formulario de nicho nuevo solo ofrece los marketplaces del país), Productos, Alertas y Top 5 (y sus marcas); el
    detalle de un nicho o producto de otro país da 404. Una etiqueta «Mercado: X · n de otros mercados ocultos» lo dice en cada sala.
  - **`/mercados`**: una tarjeta por país con nichos, productos, PASS, alertas, críticas, mejor puntuación y estado; clic = entrar en ese mercado.
  - **Usuarios por país** (`/usuarios`, solo el propietario): casillas de países al crear y en cada usuario. Sin ninguna, ve todos; el propietario los
    ve siempre todos. El servidor valida la cookie contra los países permitidos (quien edita la cookie cae en su primer país).
  - **Contador de alertas del menú** por país (`OpsRepo.alertCounts(marketplaces)`, mismo criterio que la sala Alertas); el título dice el país.
  - 3 tests de integración + 4 del motor.
  - **Director y Cerebro por país** (2026-12-20; el CEO: «Que el Director y el Cerebro también trabajen por país»):
    - Cada país tiene su **plan del Director**: solo productos evaluados en su Amazon (EE. UU. → Amazon US, Reino Unido → Amazon UK, España, Alemania,
      Francia, Italia → su Amazon; la UE, el Amazon de la UE con más candidatos evaluados), con la economía, la aduana, el IVA y la oficina de marcas de
      ese país (USPTO 350 $, UK IPO 170 £, EUIPO 850 €), su propio presupuesto (si no lo cambia nadie, el del plan global) y una tienda que vende solo en
      los marketplaces de ese país. Sin productos evaluados allí, el plan lo dice y pide evaluar un nicho de ese país.
    - El piloto, tras el Top 5, calcula el plan global y el de cada país con productos evaluados en su Amazon (`runAll`, una lectura del pipeline).
    - **El Cerebro** de un país lee su plan y cuenta solo sus productos; misiones, gasto y memoria son de la empresa (no muestra «cambio» frente a la memoria
      global). Las salas `/director` (y tienda, informe y estudio) y `/cerebro` siguen el selector con la etiqueta del mercado; la tienda solo ofrece los
      marketplaces del país.
    - **Error corregido**: dos planes con el mismo instante salían en orden arbitrario en «último plan» (ahora desempata por id).
    - El test del piloto (F15) contaba todos los planes del ciclo; ahora cuenta el global. 1 test del motor + 1 de integración.
  - **Llevar productos a otro país** (2026-12-21; el CEO: «Mejóralo y hazlo», tras ver España sin plan):
    - `expansionOption` (puro, `evolvix-expand-2026.12`): un producto se evalúa en otro Amazon solo si el **estudio de mercado** (≤ 30 días) lo vende allí
      sin Amazon Retail, con tarifas de SP-API (comisión y FBA a ese precio), la evaluación tiene un mercado de la **misma aduana** (arancel, devoluciones,
      almacenaje) y el estudio lo da **VIABLE**. Comisión = tarifa / precio cotizado; IVA del país (nunca el de otro). Si no, el motivo: sin estudio, estudio
      antiguo, no se vende allí, Amazon Retail, sin tarifas, sin arancel de la región, no rentable, economía incompleta. Nada se estima.
    - `createExpansionRuntime`: una evaluación nueva por producto con todos los mercados listos (`market:<KEY>:<origen>`, sin mover la etapa; crea el listing
      del país), un producto por nombre, 12 por pasada. El piloto lo ejecuta en la acción `WINNERS` antes del Top 5 (sin coste: no llama a ninguna API).
    - `/director` con un país: tarjeta «Llevar productos a …» con cada producto, su estado, margen, ROI y motivo, y «Evaluar n producto(s) en …» (operador),
      que vuelve a planificar el país. `pnpm ops:expand [--mercado=ES] [--ver]`.
    - Datos de demostración: los contenedores de silicona pasan a Amazon España (25,99 €, margen 38,5 %, ROI 189 %; PASS 77,7). El plan de España sale
      «Esperar»: en el caso pésimo la caja no vuelve dentro del horizonte (precio 1 € menor que en Alemania). Es el resultado, no un fallo.
    - 2 tests del motor + 1 de integración.
  - **Foco en EE. UU. y Portugal** (2026-12-21; el CEO: «Céntrate en USA y Portugal que va ser un nuevo mercado»):
    - Mercado nuevo **Portugal** (`PT`, EUR, aduana de la UE) con el marketplace `AMAZON_PT` (Gatekeeper: perfil de amazon.es con IVA 23 %; enum
      `Marketplace` + migración `amazon_pt`; SP-API con el id de España). Entra en la Unión Europea, en el estudio de mercado (7 Amazon; Portugal reutiliza
      la lectura de España, sin llamadas extra), en la Market Matrix, en la tienda y en «Llevar productos a otro país».
    - `MARKETS_POLICY.focus = ["US", "PT"]` + `isFocusMarket` / `sortByFocus`: el selector agrupa «Foco» y «Otros mercados»; `/mercados` marca «Foco».
    - Mesa de lanzamiento: en Portugal, el Agente de Impuestos explica la venta a distancia desde el stock de España (IVA portugués por OSS > 10.000 €/año).
    - Datos de demostración: los contenedores de silicona pasan a Portugal (margen 37,5 %, un punto menos que España por el IVA; PASS 77,7). El plan de
      Portugal sale «Esperar» por el caso pésimo de caja (base 3.448 €), como España.
    - 1 test del motor de mercados; estudio, matriz, expansión y formulario actualizados (7 Amazon). 666 tests.

- **Prudencia y mesa de responsables** (2026-12-21; el CEO: «Poco riesgo al principio ya que nos jugamos la estabilidad de la empresa. Pero que los
  responsables también propongan, por tener guardados y por ir analizando cada hora sin parar qué sí y qué no»):
  - **Prudencia** (`prudenceReview`, puro, `evolvix-prudence-2026.12`): el plan completo del Director (`planProject`, inyectado) se recalcula en 400 futuros
    con hipercubo latino y semilla fija (mulberry32 sobre el producto y la fecha: mismo plan, mismos futuros). 7 factores triangulares sesgados en contra
    (precio ×0,85…1,03, fábrica ×0,97…1,2, flete ×0,85…1,8, arancel +0…15 pp, ventas ×0,35…1,4 con moda 0,9, CPC ×0,85…1,5, conversión ×0,6…1,15) y un
    **15 % de futuros de fracaso** (ventas al 5–25 %; lo no vendido en el horizonte se pierde). Resultado: P(pérdida), P(ROI ≥ 30 %), P(caja a tiempo),
    percentiles 5/50/95, **CVaR 95 %** (pérdida media del 5 % de futuros peores), histograma y sensibilidad (Spearman).
  - **Riesgo aceptado** (etapa «INICIO»): CVaR ≤ 20 % del presupuesto de producto (1.200 € de 6.000 €) o la cifra que ponga el propietario en `/director`
    («Pérdida máxima aceptable»). Bloquea (veta como el equipo: el Director planifica el siguiente) si no cabe o si > 20 % de los futuros pierden; avisa
    > 10 %, P(ROI ≥ 30 %) < 50 % o caja a tiempo < 80 %.
  - **Inversión por etapas**: lote de prueba = 45 días del ritmo conservador (100–300 uds), +15 % de fábrica por pedido pequeño y por avión (referencia
    7 $/kg y 250 $ fijos). Solo se escalona si el lote de prueba arriesga menos que el completo; si no, un solo lote y la nota dice por qué. Con
    escalonado, el plan de acción lleva «Etapa 1: pedir solo el lote de prueba» y «Etapa 2: decidir el lote completo» a los 30 días del lanzamiento.
  - **Hallazgos del modelo** (datos de demostración, contenedores): el lote completo pierde en el 4 % de los futuros y su CVaR es 1.108 €; el de prueba
    arriesgaría 1.885 € porque marca, fotos y PPC de lanzamiento cuestan lo mismo con 244 uds → **un solo lote**. Un futuro que pierde en cada unidad ya no
    cuenta como pérdida de todo lo invertido (`allowUnitLoss`): se vende a pérdida y se calcula.
  - **Mesa de responsables** (`headsRound`, puro, `evolvix-heads-2026.12`): cada hora, 24/7 (el worker, aunque el piloto esté en pausa), Mercado (M01, M02),
    Producto y compras (M03, M12, colchón de coste, knockouts, informe a Jarvis), Crecimiento (M09, M08), Marca y legal (M07), Logística (M06), Plataforma
    (filtros del Top 5) y Riesgo (estrés, colchón de precio y la prudencia del plan) votan SÍ / NO / DUDA con motivo y datos. Mesa: NO con un veto de
    Producto, Legal o Riesgo, 3 noes o Gatekeeper REJECT; SÍ con ≥ 5 síes, ningún no y PASS; DUDA el resto (dice a quién falta convencer). Cada ronda se
    guarda (`HeadsRound`) con los cambios frente a la anterior. El CEO delegado (`2026.12.3`) no aprueba un producto al que la mesa dice no.
  - Sala `/responsables` (votos por producto con los 7 motivos, cambios, por responsable, 24 rondas guardadas; vota al abrirse si no hay worker y pasó una
    hora), tarjeta «Prudencia» en `/director`, `pnpm ops:heads`.
  - Datos de demostración: 8 productos → 4 sí, 0 no, 4 en duda (Producto y compras pide 2 cotizaciones reales; el Top 5 de hoy sin calcular).

- **Control de misión** (2026-12-21; el CEO: «una pantalla tipo la NASA con datos reales en tiempo real, métricas en movimiento subiendo y bajando,
  todo súper controlado: los agentes, lo que hacen, los números»):
  - **Motor puro** `missionBoard` (`evolvix-mission-2026.12`): 10 canales de telemetría (eventos del enjambre, pasos de los agentes, ejecuciones, tokens,
    datos de los scouts, evaluaciones, observaciones de mercado, decisiones, alertas nuevas y fallos) minuto a minuto en la última hora y su total frente a
    la hora anterior; 8 lecturas (Cerebro, beneficio base, probabilidad de perder, dinero en riesgo, síes y noes de la mesa, PASS en 24 h, productos en
    estudio) frente a su valor anterior, con si el cambio es mejor o peor; cada puesto del organigrama y 6 sistemas 24/7 con su estado (en curso, activo en la
    última hora, de guardia en 24 h, falló, en espera), lo hecho por hora en 24 h y su último movimiento. La mesa de lanzamiento, Marketing y Diseño cuentan
    cada plan del Director (calculan dentro de él). Estado general como un director de vuelo: ALERTA si el worker no late o hay ≥ 3 fallos en la hora;
    ATENCIÓN con 1-2 fallos, alertas críticas, worker con retraso o piloto en pausa.
  - **Votación GO / NO-GO**: los 7 responsables sobre el producto del Director (la última ronda de la mesa). Cuentas atrás del piloto, la mesa y el auditor
    desde su última ejecución; MET = tiempo desde que arrancó el worker.
  - `createMissionRuntime` lee 24 h de actividad y 2 h de telemetría; varias pantallas comparten una foto (1,5 s). «Este servidor» mide la latencia de la BD
    (`SELECT 1`), la carga y la memoria en cada envío; el navegador guarda los últimos 3 min para dibujarlas.
  - Sala `/mision` (oscura siempre, pantalla completa); SSE `/api/mision` cada 2 s.
  - Probado con un ciclo del piloto en marcha: 207 eventos, 55 pasos y 15 ejecuciones en la hora, 43 puestos activos; un fallo real del Agente Listing
    (nicho sin keywords de Cerebro/Magnet: no inventa el listing).
  - 689 tests (… · 230 ops · 46 integración · …).
  - **Ventas y dinero en directo** (2026-12-21; el CEO: «Que se vean también las ventas y el dinero en directo»):
    - La lectura de ventas (`launch-sales`) pasa de cada lunes a **cada 2 h** (`53 */2 * * *`); la recalibración que dispara el trabajo programado
      se hace como mucho una vez cada 24 h (`OPS_POLICY.salesCalibrationEveryHours`; «Leer ventas ahora» y la CLI no esperan).
    - `moneyBoard` (puro): por lanzamiento, ventas, unidades, pedidos, precio medio, unidades al día, margen y beneficio antes de publicidad
      (economía real por unidad × unidades), publicidad y TACoS, beneficio tras publicidad **solo si la ventana de anuncios cubre todo el
      lanzamiento**, lo vendido desde la lectura anterior (las lecturas son acumuladas), evolución de las últimas 30 lecturas y stock FBA con su
      valor a coste y la caja del pedido sugerido. Totales **por divisa**. Al lado, el plan global del Director (inversión, beneficio base y
      conservador, caja máxima, fecha de recuperación y la curva de caja del escenario base). Cuenta atrás «Próxima lectura de ventas».
    - En SANDBOX las lecturas repiten las grabaciones: lo vendido desde la anterior sale +0 (es lo real de las grabaciones, no un fallo).
    - 3 tests del motor + integración ampliada.

- **Panel de claves, mantenimiento y equipos por mercado** (2026-12-21; el CEO: «Un panel donde se pongan todas las claves, actualizar APIs y demás,
  todo manual desde allí, y luego un agente vaya actualizando todo; quiero agentes de mantenimiento constante y muchos por mercados investigando 24/7»):
  - **Panel de claves** (`/claves`, solo propietario): todas las variables que leen los conectores (56, agrupadas por fuente, «Obligatoria» cuando sin ella la
    fuente no funciona) y los ajustes (modelo, webhooks, topes de gasto). Se guardan con AES-256-GCM (IV nuevo por valor, clave derivada con scrypt de
    `EVOLVIX_VAULT_KEY`; el instalador y `actualizar.sh` la generan una vez). Un secreto nunca se vuelve a mostrar (ni en la página ni en el registro de
    auditoría, que guarda solo el nombre); un ajuste no secreto sí. Una clave del panel sustituye a la del servidor; quitarla devuelve la del servidor.
    No se editan la base de datos, Redis, el modo, la contraseña de acceso ni las claves de sesión y del panel. Web (`instrumentation.ts`), worker y CLI
    aplican las claves cada 30 s sobre su entorno: los conectores las leen al usarlas, sin reiniciar.
  - **Equipo de mantenimiento** (departamento `MAINTENANCE`, ronda cada 5 min en el worker o al abrir la sala sin worker): Agente de Claves (aplica y avisa de
    las ilegibles si cambia la clave maestra), Agente de Conexiones (comprueba cada fuente en cuanto cambian sus claves, cada 6 h y reintenta cada hora las
    que fallan; 4 por ronda), Agente de Arranque (muestra real y formato cada 24 h; 2 por ronda), Vigía del worker y el auditor de mejora continua. Nunca
    cambia una clave. Cada ronda en `MaintenanceRun`; las comprobaciones en `ConnectionCheck` / `ReadinessCheck` como siempre.
  - **Equipos por mercado** (departamento `MARKETS`): 7 equipos (EE. UU., Portugal, Reino Unido, España, Alemania, Francia, Italia; jefe + 4 scouts, 35
    agentes). Cada ciclo del piloto sale como mucho uno con una misión del enjambre restringida a su país sobre el siguiente tema (cada equipo empieza la
    rotación en un tema distinto): foco cada 2 h, resto cada 8 h; nunca con otra misión en marcha ni pasado el tope de scrapers; el Cerebro no se la apropia
    (si ordena otra misión, el equipo espera). Portugal mira amazon.es (España). Tabla en `/mercados`; el control de misión los cuenta (56 puestos).
  - **Error corregido**: el notificador guardaba el webhook al arrancar el worker; ahora lo lee en cada envío (un webhook nuevo del panel llega sin reiniciar).
  - Tests: 9 de los motores, cifrado (ida y vuelta, IV, clave equivocada, manipulación) e integración del panel y la ronda de mantenimiento sobre Postgres.

- **Permisos por área y alta de usuarios desde el servidor** (2026-12-25; el CEO: «un login con opciones a crear usuarios y permisos»):
  - El login con correo y contraseña, los roles y los mercados por usuario ya existían (mejora 10, mercados). Nuevo: **áreas del menú** por usuario
    (`User.areas`, migración `user_areas`; Mando, Proyecto, Inteligencia, Operación, Sistema; ninguna marcada = todas las de su rol; el propietario
    las abre todas). El menú y ⌘K enseñan solo sus áreas; el layout (con la ruta que pasa el middleware en `x-evx-path`) muestra «Sin permiso» en una
    sala de otra área y `guard` deniega (y registra) una acción lanzada desde ella. `areaOf`/`areaAllowed` en `lib/nav.ts`; `USER_AREAS` en `@evolvix/db`
    (un test comprueba que coinciden con los grupos del menú).
  - **Alta desde el servidor** sin dejar la contraseña en el código ni en la línea de comandos: `deploy/hostalia/usuario.sh` (pide la contraseña oculta y la
    pasa por variable de entorno al contenedor `tools`) → `pnpm ops:user` → `ensureUser` (crea, o con `--cambiar` pone contraseña y rol nuevos).
  - Tests: áreas (web) e integración del alta y las áreas sobre Postgres; probado en el navegador (propietario entra, contraseña mala no, un operador
    con Mando + Proyecto no abre Inteligencia).

- **Render** (2026-12-28; el CEO: «el más sencillo, en AWS no soy capaz»): `render.yaml` (Blueprint: web, worker, Postgres 16, Redis en Frankfurt; migra y
  siembra antes de cada versión; cada push de la rama se publica solo) y guía `deploy/render/README.md`. **Primer propietario desde el entorno**: con
  `EVOLVIX_OWNER_EMAIL` + `EVOLVIX_OWNER_PASSWORD` (variables del servicio, nunca en git) el seed crea la cuenta una vez y no la vuelve a tocar.

- **Consola de claves** (2026-12-28; el CEO: «que se pueda ver la API y guardar individual, que cargue probando de una en una»): `/claves` es una
  tarjeta por API (qué desbloquea, estado, latencia, última prueba, guía con enlace al proveedor). Cada variable se guarda sola (Guardando… → Probando…
  con la prueba de solo lectura de su fuente justo después), el propietario puede **ver** y copiar el valor en vigor (`revealCredentialAction`, queda en
  la auditoría con el nombre, nunca el valor) y «Probar todas, una a una» las prueba en fila con barra de progreso. Filtros y búsqueda. La prueba de
  OpenAI, ante un 404 del modelo, lista los ids de chat que la clave puede usar (`rankModelIds`).

### Estado del sistema (2026-12-12)

- **Software terminado** (fases 1-17): investigación (enjambre de 5 scouts y 3 managers), evaluación de 12 puntos, análisis masivo, 6 agentes,
  Jarvis, conectores oficiales, ventas y publicidad reales, aprendizaje, mejora continua 24/7, piloto automático, CEO delegado y el
  departamento Plataforma y Resultados (Top 5 diario que aprende de los lanzamientos reales y marcas por sector), y el Director de Proyecto
  (plan de la primera inversión de 6.000 € + PPC, con todo el equipo trabajando para él 24/7 y la mesa de lanzamiento: aranceles, aduanas, compras, logística, calidad, marca, impuestos y sectores; control de riesgo estricto e informe del nicho con fotos; estudio creativo de Marketing y Diseño) y el centro de mando en vivo con el diseño War Room. IA de OpenAI por defecto y servidor en Hostalia (`deploy/hostalia/`). 642 tests, barrido de estrés
  de 672 variantes sin problemas, smoke E2E de las 21 salas sin errores. **Las 10 mejoras de la lista hechas** (usuarios con roles y
  registro de auditoría, la última).
- **Lo único externo**: la clave de OpenAI en el servidor (`bash deploy/hostalia/ia.sh`), el resto de claves reales y la primera captura (`deploy/hostalia/captura.sh`), y lo que nunca hace una máquina
  (pagar el lote, publicar el listing). Con la captura se ajustan los mapeos que difieran sin pedir nada más.
- El agente de código (cada 6 h) sigue proponiendo mejoras en sus ramas `claude/mejora-continua-*`.

## 10. Decisiones y deuda conocida

- **Tarifas de referencia:** la tabla FBA US y los defaults de referral (TikTok 8 % US / 9 % EU,
  Walmart 15 %, Amazon 15 %) y MPF FY2025 son *referencias* para candidatos sin sincronizar; al
  sincronizar se sustituyen por SP-API `getMyFeesEstimate`, liquidaciones TikTok o rate cards.
  FBA de referencia solo aplica la banda de precio $10–$50.
- **Precedencia de tarifas** (`applyFeeQuotes`): una tarifa real (SP-API, liquidaciones) sustituye al
  input; una tabla publicada solo rellena huecos o refresca lo que otra tabla rellenó. Nunca pisa un
  valor tecleado por una persona (sin `feeSource`) ni una tarifa real. Diferencias < 1e-9 no cuentan
  (JSONB/Decimal) → sin re-evaluaciones fantasma.
- **SP-API fees**: se usa `FeeAmount` (antes de promociones y del Digital Services Fee, que el
  Gatekeeper añade desde el perfil) → sin doble conteo. `referralRate` = comisión / precio.
- **TikTok Shop**: no hay API de tarifas para productos no vendidos → tabla; con ≥ 20 unidades
  liquidadas en 30 días se usan las tasas efectivas. Los nombres de campo de Finance 202309
  (`referral_fee_amount`, `transaction_fee_amount`, `affiliate_commission_amount`,
  `fbt_fulfillment_fee_amount`) **deben verificarse con la primera tienda real**: si difieren, solo
  cambia `tiktok/map.ts`.
- **Walmart**: sin API de tarifas → rate card versionada (`walmart-us-referral-2025.1`,
  `walmart-wfs-2025.1`): **verificar los importes en Seller Center** y subir la versión si cambian.
  La observación es el artículo de referencia (item id) en la búsqueda del nombre del producto.
- **ID de Amazon Retail** por marketplace (`AMAZON_MARKETPLACES.retailSellerId`): configuración;
  verificar los de EU (el de US es `ATVPDKIKX0DER`).
- **LIVE sin credenciales de un canal → «sin configurar»** (error explícito por listing); nunca se
  mezclan respuestas SANDBOX con datos reales.
- **Re-evaluación por sincronización** guarda una evaluación nueva (`triggeredBy: sync:<run>`) pero
  **no cambia la etapa** del producto: eso es decisión del CEO; las alertas le avisan.
- **Productos REJECTED/ARCHIVED no se sincronizan** (`OPS_POLICY.sync.excludeStages`).
- **Alertas**: de estado (Amazon Retail, precio por debajo, margen bajo mínimo, sync fallida) se cierran
  solas si la condición desaparece; de evento (caída de precio, BSR, vendedores, tarifas, veredicto,
  erosión) esperan al CEO. «Vista» = ACKNOWLEDGED (sigue activa); un evento repetido la reabre.
  Una sola alerta activa por clave: índice único parcial `Alert_active_key` creado a mano en la
  migración `ops_alerts` (Prisma no lo modela: **quitar su DROP** de futuras migraciones, igual que HNSW).
- **Notificaciones**: webhook (`EVOLVIX_ALERT_WEBHOOK_URL`, formato Slack) solo en LIVE, solo alertas
  nuevas CRITICAL/WARNING y el briefing. En SANDBOX todo queda en la app.
- **Seed**: replays del 05-12 (línea base) y de hoy → el entorno arranca con historial de alertas.
  `createOpsRuntime({ marketClock })` separa el reloj de los conectores del de las evaluaciones.
- **Fulfilment fuera de Amazon US** (FBA EU, WFS, FBT) es obligatorio como input; si falta, el
  marketplace queda `complete: false` y no cuenta como viable en M11.
- **Size tier** se clasifica siempre con las reglas de Amazon US (también para M06 en EU).
- **IVA sobre comisiones Amazon EU** e IVA de importación: recuperables → no afectan margen.
- **M05 demoability** y **M07 patentRisk** son juicios (analista/agente) — en Fase 3 los
  producirán los agentes Hunter y Compliance con evidencia almacenada en `AgentRun`.
- **Veredicto PASS** exige: score ≥ 70, cero knockouts, cero flags `WARN`, datos completos.
- **Índice HNSW de pgvector** (`MemoryEntry_embedding_hnsw`, coseno) creado a mano en la migración
  `jarvis_core`: Prisma no lo modela, así que `migrate diff` propondrá `DROP INDEX`; **quitar esa
  línea** de cualquier migración futura.
- Prisma fijado en 6.19 (estable); migrar a Prisma 7 (`prisma.config.ts`) cuando se estabilice.
- **Helium 10 API:** sin contrato público → `ApiHelium10Client` falla explícitamente; la vía
  principal es la subida manual. **XLSX no soportado** (exportar en CSV).
- **Re-subida** de un informe: la anterior queda `supersededAt` (auditoría), solo cuenta la activa.
- **Marcas establecidas** (M02) son una lista manual por nicho; Xray no lo indica.
- **Formulario de evaluación multimercado (F13)**: el marketplace principal del nicho usa los campos de siempre; «Otros mercados»
  añade cualquier otro (Amazon UK/DE/FR/IT/ES, TikTok Shop US/UK/DE/FR/IT/ES, Walmart US). Por mercado: precio (con IVA en UE/UK),
  devoluciones, no revendibles, meses en almacén y fulfilment (obligatorio salvo Amazon US); comisión, inbound y almacenaje opcionales
  (vacío = referencia); afiliados TikTok en pareja (comisión + cuota). El arancel vacío se **hereda solo de la misma aduana**
  (EE. UU., UE o Reino Unido; primero el principal, luego en el orden de `MARKETPLACES`), nunca de otra región; sin ninguno, error.
  El nicho SANDBOX llega prerrellenado con TikTok US, Walmart US, Amazon DE y Amazon UK (mismo resultado que el candidato SANDBOX).
- El formulario se envía sin el reseteo automático de React 19 (`onSubmit` + `startTransition`)
  para no perder valores (sobre todo `<select>`) cuando hay errores de validación.
- `prisma migrate reset` está bloqueado para agentes de IA: los tests de BD usan `migrate deploy`
  sobre `TEST_DATABASE_URL` y acotan sus aserciones a los datos que crean.
- **Colas**: BullMQ para operaciones, misiones, análisis masivo y (F9) ejecuciones de agentes. Las subidas manuales siguen
  síncronas (< 20 MB). Sin `REDIS_URL` el `InlineQueue` ejecuta el mismo handler en la petición.
- **Agentes en TypeScript, no Python** (cambio respecto al plan inicial): comparten tipos con el
  Gatekeeper y los conectores y los llaman en proceso — sin endpoint intermedio ni riesgo de
  re-implementar el scoring. LangGraph no aporta nada que el bucle propio no cubra hoy.
- **Bucle de agente propio** (no tool runner): valida cada input con zod (errores vuelven como
  `tool_result` con `is_error`), registra cada paso, limita turnos (`maxTurns` 12) y
  profundidad de consulta (`maxConsultDepth` 1: un agente consultado no puede consultar).
  Sin `tool_choice` forzado (incompatible con thinking); un recordatorio si no llama a
  herramientas y después falla. `stop_reason` `refusal`/`max_tokens` → run `FAILED`.
- **LIVE** exige `EVOLVIX_MODE=LIVE`, `EVOLVIX_LLM_MODEL` (sin valor por defecto en el código)
  y la clave del proveedor: `OPENAI_API_KEY` (por defecto) o, con `EVOLVIX_LLM_PROVIDER=anthropic`, `ANTHROPIC_API_KEY` / `ant auth login`
  (con Claude, fallback de rechazo en servidor activo).
- **OpenAI**: Chat Completions (no la API Responses) porque es la que admite cualquier modelo de chat con funciones y pasarelas compatibles
  (`OPENAI_BASE_URL`). Sin caché explícita del prompt (OpenAI la aplica sola a prefijos largos) ni pensamiento reproducible: los bloques de
  pensamiento de Claude no se envían. Un JSON de argumentos roto llega a la herramienta como `_invalid_json` y la validación zod lo devuelve
  como error al modelo.
- **SANDBOX** de agentes: playbook fijo por agente sobre las herramientas reales; el informe se
  compone solo con salidas de herramientas → mismo input, mismo informe.
- **Ejecuciones de agentes en cola (F9)**:
  - Se crean `QUEUED`; con Redis las ejecuta `pnpm worker` (cola `agents`) y sin Redis el proceso web, desacopladas.
    Nunca dentro de la petición.
  - Sin reintentos automáticos (repetiría llamadas al LLM): «Reintentar» crea una ejecución nueva.
  - Un turno de Jarvis que agota la espera informa de las ejecuciones pendientes como fallidas para esa propuesta. Siguen
    corriendo y su informe queda en `/agentes/<id>`.
  - Las consultas entre agentes (Hunter → Compliance) corren dentro de la ejecución del padre, en el mismo worker.
  - El barrido no toca los turnos de Jarvis (viven en la petición que los transmite).
  - `LlmNotConfiguredError` se lanza al encolar (LIVE sin modelo o sin credenciales): el formulario lo muestra y no se crea nada.
- **Jarvis nunca decide**: `propose_decision` solo registra una propuesta (regla: Gatekeeper REJECT o
  algún NO_GO → REJECT; PASS y todos GO/INFO → APPROVE; si no, HOLD). La decisión la toma el CEO en
  el Command Center y queda en `Decision`, en la etapa del producto y en la memoria (`DECISION`).
- **Embeddings**: LIVE usa OpenAI (`OPENAI_API_KEY` + `EVOLVIX_EMBEDDING_MODEL`, `dimensions` 1024) o Voyage AI (`VOYAGE_API_KEY`,
  o `EVOLVIX_EMBEDDING_PROVIDER=voyage`); sin modelo por defecto en código, salida 1024. SANDBOX usa
  `evolvix-hash-v1` (feature hashing de palabras, raíces, bigramas y trigramas): solo similitud
  léxica. Cada vector guarda su `embeddingModel` y nunca se comparan modelos distintos; al cambiar
  de embedder hay que re-embeber (los criterios se re-siembran con `pnpm db:seed`).
- **Criterios que el CEO dicta** («recuerda que el margen mínimo es 35 %») van a memoria y guían
  las recomendaciones, pero **no cambian** los umbrales del Gatekeeper: eso exige versionar la política.
- **SANDBOX de Jarvis**: plan fijo (memoria → intención → producto → delegación paralela →
  propuesta) sobre las herramientas reales; la respuesta se compone solo con sus salidas y se
  emite en trozos fijos. En LIVE el modelo enruta con las mismas herramientas.
- **Streaming**: `POST /api/jarvis` devuelve NDJSON; el turno sigue y se persiste aunque el cliente
  se desconecte. Con Redis los agentes delegados corren en el worker (F9); sin Redis, en el mismo proceso.
- **Historial de conversación**: se reenvían como texto los últimos 6 turnos (pregunta + respuesta);
  las llamadas a herramientas de turnos anteriores no se reenvían (están en la traza).
- **Datasets de agentes**: las reseñas y cotizaciones pegadas en el lanzador se guardan como
  `ProductDataset` (dedupe por hash) y Jarvis las reutiliza al delegar.
- **Cash flow del lote**: depósito 30 % al pedir, IVA de importación recuperado a 60 días,
  liquidaciones con desfase por canal (Amazon/Walmart 14 d, TikTok 8 d) — política, no código.
- **Estudio de mercado Amazon**:
  - **Precio:** el de la Buy Box de cada marketplace; si no hay, la oferta nueva más barata. Las tarifas de SP-API
    se piden a ese precio.
  - **Costes de importación** (arancel, devoluciones, almacenaje, inbound): se toman de la evaluación, del mismo
    marketplace o, si no, de otro de la misma región (EU = DE/FR/IT/ES; UK y US van aparte).
  - **Nunca se cruzan regiones** (aranceles distintos): sin plantilla, la fila queda «Faltan costes».
  - **IVA y tarifas** de otro marketplace no se heredan.
  - El estudio **no** crea evaluaciones, ni mueve etapas, ni genera alertas: informa.
  - Se estudian también los productos rechazados (los mercados cambian); los archivados no.
- **Imágenes**:
  - En LIVE son URLs del CDN de Amazon.
  - En SANDBOX son SVG deterministas servidos por la web (`/sandbox/amazon/<ASIN>-<VARIANTE>.svg`).
  - Se muestran con `<img>`, sin `next/image`, para no tener que declarar dominios remotos.
- **Grabaciones de tarifas a precio concreto** (`amazon-global.json`):
  - casan por marketplace + precio (`bodyIncludes`);
  - van después de `amazon.json`, así que ganan los empates de `recordedAt`;
  - al cambiar un precio grabado, regenerar con `python3 packages/marketplaces/scripts/build-amazon-global.py`.

- **Enjambre (F6)**:
  - `ReplayTransport`: un valor `null` en `query` exige que el parámetro **no** esté (p. ej. la primera página de Graph
    `ads_archive` sin `after`).
  - Cola propia `swarm` (trabajo `swarm-mission`, `jobId mission-<id>`, **sin reintentos**: repetir una misión duplicaría
    eventos e informes; se relanza desde la Sala de Juntas). Concurrencia 2 en el worker.
  - Sin `REDIS_URL` la web crea la misión y la ejecuta desacoplada en su proceso; la página solo lee eventos (SSE por sondeo).
  - El nicho de demostración del enjambre se llama «Accesorios para mascotas (demo del enjambre)», sin «SANDBOX», para que no
    active el prerrelleno del candidato de silicona del formulario.
  - «Enviar a validación de 12 puntos» crea/reutiliza el nicho `Radar · <producto>` (Amazon US) y abre su formulario con
    `?prefill=<misión>:<oportunidad>`. **No** se rellena el crecimiento TikTok 30 d (el scout mide 7 d frente a 7 d, otra
    magnitud); sí engagement y demostrabilidad (base + hooks visuales, política). El Gatekeeper sigue exigiendo el export de
    Xray del nicho para evaluar.
  - El Radar agrupa los anuncios por anunciante (una tarjeta con su mejor anuncio y el número de variantes).
- **Head of Product & Supply Chain (F6·E2)**:
  - Política `supply` (`evolvix-intel-2026.12`): tolerancia de margen 3 pp entre CFO y Gatekeeper, plazo de cotización máximo
    45 días, colchón FX mínimo 5 %, orden de veto GATEKEEPER → COMPLIANCE → CFO → SOURCING.
  - Veto (Gatekeeper REJECT o NO_GO de un analista) → NO_GO; condición o hallazgo marcado → REVIEW; si no, GO.
  - Cifras clave = las **más conservadoras** (margen y ROI mínimos entre el CFO y el Gatekeeper).
  - Es por producto (no por misión): se genera cuando Jarvis delega en Sourcing, CFO o Compliance.
  - Regla de propuesta de Jarvis: REJECT si Gatekeeper REJECT, algún NO_GO o brief NO_GO; APPROVE si PASS, todos GO/INFO y
    brief GO (si hay); si no, HOLD.
- **Kanban del Command Center**: una tarjeta está en la columna de la decisión del CEO o, si no la hay, en la de la propuesta
  de Jarvis (oportunidad VALIDATE → Aprobar; producto HOLD → Más datos, REJECT → Descartar). Primero las no decididas, por
  puntuación. Se muestran las oportunidades de las 4 últimas misiones con brief (la más reciente por clave). Aprobar una
  oportunidad crea/reutiliza el nicho `Radar · <producto>` y enlaza su formulario prerrellenado; cada decisión va a memoria.
  Las decisiones de producto siguen siendo `Decision` (MORE_DATA = HOLD, DISCARD = REJECT).
- **Head of Growth & Launch (F6·E3)**:
  - Política `growth`: colchón mínimo de 5 pp bajo el ACOS de equilibrio (por debajo → marcado; ACOS esperado > equilibrio →
    condición), cobertura de keywords ≥ 60 %, comisión de afiliado ≥ 15 % si el producto vende en TikTok, presupuesto de
    lanzamiento ≤ 50 % del coste del lote (landed × unidades del envío); vetos GATEKEEPER → LISTING → MEDIA_BUYER.
  - La clave del Manager es `HEAD_GROWTH` (la del organigrama). Los artefactos de los analistas (borrador de listing, plan PPC)
    siguen visibles para el CEO aunque Jarvis solo lea el brief.
  - `ProductBrief = SupplyBrief | GrowthBrief` (discriminado por `managerKey`); los briefs antiguos sin Growth se leen como Supply.
- **Sourcing (Pantalla 3)**:
  - Una cotización DDP solo vale para la región a la que entrega (`ddpRegion`, por defecto la del marketplace principal): un DDP
    US incluye aranceles US y no se aplica a la UE ni a UK. El Agente Sourcing aplica la misma regla.
  - EXW se costea como FOB pero avisa de los gastos en origen; MOQ > unidades por envío avisa de la caja inmovilizada.
  - Evidencia de certificados = patrones de la política en las notas de la cotización (`cs:` = sensible a mayúsculas, p. ej.
    REACH frente a «reach out»). Un requisito queda cubierto si está obtenido o si un proveedor lo cita: **sigue siendo
    responsabilidad de Compliance verificar el documento**.
  - El landed de las fábricas del radar es FOB × factor de la política: solo para cribar; la cifra de decisión sale al pegar la
    cotización (lanzador de agentes de la evaluación).
- **Market Matrix (Pantalla 5)**: no estima nada. Amazon = estudio a precio de Buy Box; Walmart/TikTok = observación del
  conector y su tarifa, con la economía de la evaluación **a nuestro precio** (etiquetado). Una columna sin datos dice «Sin
  medir» y qué falta. Por defecto se muestra el producto con el estudio más completo y su nicho.
- **Misiones desde el chat**: la intención MISSION («investiga…», «busca productos…») lanza la misión con el mismo motor
  que la Sala de Juntas (`MissionPort` inyectado: cola o proceso web) y **no** delega en agentes; el turno termina al
  desplegarla y el chat la sigue en directo. «¿Cómo va el enjambre?» (SWARM) resume las últimas misiones.

- **Análisis masivo (F7)**:
  - **Informa, no decide**: no crea evaluaciones ni mueve etapas. «Pasar al pipeline» (botón por finalista) crea el nicho
    `Lote · <análisis>` y una evaluación completa del Gatekeeper (`triggeredBy: portfolio:<run>`); el CEO decide después.
  - Un escenario es una evaluación completa del Gatekeeper sobre el input alterado; «aguanta» = sin knockouts económicos
    (margen ≥ 30 % y ROI ≥ 100 %). Robustez = escenarios que aguanta / escenarios. La robustez mediana de los KPI se calcula
    sobre los que superan la ronda 1 (los eliminados valen 0 por construcción).
  - Puntos de ruptura en el marketplace principal, por bisección (32 iteraciones) con topes de la política; el precio mínimo
    viable del ventilador de cuello ($36,19) coincide con el suelo del Agente CFO (validación cruzada).
  - Duplicados = mismo contenido sin el id (hash): solo pasa el primero.
  - CSV: una fila por candidato × marketplace; un valor de nivel candidato distinto entre filas es error. Tasas como fracción tal
    cual o con «%»: **sin heurística** (un arancel de 1,45 = 145 %, Sección 301). La validación final es `candidateSchema`.
  - Máximo 2000 candidatos por análisis (política). La cola `portfolio` tiene concurrencia 1 y sin reintentos (repetir un
    análisis es una ronda nueva).
  - Una ronda nueva re-evalúa los mismos candidatos con la fecha y la política de hoy (o el pipeline actual si el origen era el
    pipeline) y se compara con la anterior.
- **Vigilancia de cartera (F8)**:
  - En una ronda del pipeline el id del candidato es el **id del producto** (las rondas se comparan producto a producto y las
    alertas apuntan al producto). Las rondas del pipeline anteriores a F8 usaban el id del input: la primera comparación con una
    de ellas no encuentra parejas y no genera alertas de evento.
  - La primera ronda solo puede dar alertas de estado (no hay con qué comparar).
  - Un finalista que cae genera solo `FINALIST_LOST` (con las cifras de colchón y robustez), no además erosión ni escenario roto.
  - Cada trabajo reconcilia solo sus alertas: la sincronización ignora las de la vigilancia y viceversa.
  - El trabajo evalúa en línea dentro del job (no re-encola en la cola `portfolio`); la ronda queda como `PortfolioRun`
    (`trigger: watch:<origen>`) y se puede abrir en la sala.
  - No mueve productos ni crea evaluaciones: informa.
- **Conexiones y contratos (F10)**:
  - Las claves viven solo en variables de entorno del servidor (gestor de secretos en producción). La sala y el CLI leen sus
    nombres, nunca sus valores. `ConnectionCheck` no guarda secretos (test).
  - Una comprobación demuestra credenciales y permisos, no la calidad de los datos: esa la garantiza el contrato con la primera
    respuesta real. Las fuentes sin configurar no se comprueban ni se guardan.
  - Contratos = alias del normalizador. Si un actor real nombra distinto un campo, se añade el alias en `normalize.ts` **y** en
    `contracts.ts`; el test sobre las grabaciones los mantiene alineados.
  - Lote vacío = respuesta válida (sin resultados), no incumplimiento.
  - Los incumplimientos se leen de las tareas del enjambre fallidas («Contrato de datos…»); los de la sincronización quedan en sus
    errores por paso.
  - Helium 10 cuenta como lista con al menos un informe activo de un nicho real (los nombres con sandbox/demo/e2e/prueba no cuentan).
- **Aprendizaje (F10·E2)**:
  - La calibración **propone, nunca aplica**. La política en vigor es la última `PolicyActivation` mientras se calibró sobre la versión
    actual de `DEFAULT_POLICY`; si el código sube la versión de la política, las calibradas dejan de aplicarse (pisarían los valores
    nuevos) y la sala pide recalibrar. Las versiones calibradas se guardan completas en la BD: es configuración versionada y auditable,
    no constantes en la lógica.
  - Cada trabajo lee la política al empezar (`activeGatekeeperPolicy`): una aceptación vale desde el siguiente trabajo o petición.
  - La comprobación es **dentro de la muestra** (los mismos lanzamientos que generan la propuesta): orienta, no garantiza. La
    contracción λ y los topes evitan sobreajustar con pocos lanzamientos. Desde `2026.12.1` hay además una **validación cruzada de 5
    particiones** (fuera de muestra); es la que decide el CEO delegado.
  - Sesgo de selección: casi todo lo lanzado tuvo PASS o REVIEW, así que el umbral de revisión (55) no se calibra.
  - Recalibrar una política calibrada vuelve a nombrarla desde la versión raíz del código (un solo sufijo `-cal.`).
  - El TACoS se registra sobre ingresos sin IVA (misma base que el margen); margen tras publicidad = margen neto − TACoS.
  - Registrar cifras nuevas del mismo producto y marketplace sustituye a las anteriores (`updatedAt`); la calibración guarda el
    resultado completo de cada ejecución.
- **Ventas reales (F11·E1)**:
  - La lectura **informa y propone, no registra**: el resultado del lanzamiento solo existe cuando el CEO confirma con su TACoS.
    Seguir un lanzamiento no cambia la etapa del producto.
  - El periodo va del lanzamiento a la lectura (acumulado); confirmar una lectura nueva sustituye el resultado del mismo producto y
    marketplace. La previsión con la que se compara es la de la evaluación en la que se basó la decisión.
  - Amazon Sales API cuenta pedidos (incluidos pendientes) y en UE/UK las ventas llevan IVA (igual que nuestro precio). TikTok cuenta
    pedidos liquidados: los más recientes aún no aparecen. Verificar ambos con la primera cuenta real.
  - El margen real solo recoge el error de precio, tarifas y afiliados: el coste aterrizado y las devoluciones siguen siendo la
    previsión hasta que el CEO introduzca los reales.
  - Los topes de lectura (`MARKETPLACES_POLICY.sales`) y la hora del trabajo (`OPS_POLICY.schedule.launchSalesCron`) son política.
- **Publicidad real (F11·E2)**:
  - El TACoS de Amazon Ads es una **sugerencia**: se registra solo cuando el CEO confirma. El ACOS va en el borrador (el CEO puede
    cambiarlo); un campo vacío al confirmar conserva el leído.
  - Solo Sponsored Products (`spAdvertisedProduct` es el informe por ASIN). Sponsored Brands y Display no se atribuyen a un ASIN de la
    misma forma: si se usan, el TACoS real es mayor y se corrige a mano al confirmar.
  - La ventana del TACoS (≤ 90 días) puede no coincidir con el periodo acumulado de las ventas: se indica en la lectura. El gasto de
    Amazon Ads no lleva IVA; la base son las ventas sin IVA de los mismos días.
  - Ventana, tramo por informe y sondeo (`MARKETPLACES_POLICY.ads`) son política. En el worker un informe lento espera como mucho
    `maxPolls × pollMs` (2 min); sin Redis la espera ocurre dentro de la petición «Leer ventas ahora».
  - **Verificar con la primera cuenta real**: los nombres de columnas del informe v3, la zona horaria del perfil y el formato del
    detalle del 425. Si difieren, solo cambian `amazon/ads.ts` y el generador SANDBOX.
- **Comprobación de arranque (F12·E1)**:
  - Es de solo lectura y no toca el pipeline: no crea evaluaciones, ni alertas, ni mueve etapas. Una diferencia no bloquea la fuente
    automáticamente: la sala la marca y el CEO no debe decidir con ella hasta ajustar el mapeo (Etapa 2).
  - Los nombres de campo que se guardan son los de la respuesta cruda en TikTok, Walmart y Amazon Ads; en SP-API y los scrapers son los
    del objeto ya normalizado (sus fallos se ven en la cobertura de cada campo del contrato).
  - Amazon Ads: sin lanzamientos en seguimiento basta una región con gasto; con lanzamientos, deciden las regiones donde los hay.
  - Umbrales, rangos plausibles y tamaños de muestra en `READINESS_POLICY` (`@evolvix/ops`).
- **Capturas anonimizadas (F12·E2)**:
  - Se escriben solo desde el CLI (borde de E/S), nunca desde la web; `captures/` está en `.gitignore`: compartir una captura es una
    decisión del CEO tras revisarla.
  - El factor de escala se deriva del hash de los cuerpos privados y no se guarda; es determinista (misma respuesta, misma captura), sin
    aleatoriedad. Escala igual importes y recuentos, así que los ratios sobreviven; los importes por unidad (`price`, `rate`…) no se tocan.
  - Un POST que se repite con cuerpos distintos (informes de Ads por tramos, actores de Apify) guarda su cuerpo anonimizado como
    `bodyIncludes`; un parámetro presente solo en algunas páginas queda como `null` en las demás (primera página frente a cursor).
  - En SP-API y los scrapers los nombres observados son los del objeto normalizado; la captura sí guarda la respuesta cruda, que es la que
    se usa para ajustar el mapeo.
- **Acceso y servidor (F12·E3)**:
  - Una contraseña compartida, no usuarios: el equipo es pequeño y las decisiones quedan como «CEO». Si hacen falta usuarios con
    permisos, se sustituye `lib/session.ts` sin tocar el resto (el middleware es el único punto de control).
  - El límite de intentos vive en memoria del proceso web (se reinicia con él); detrás de Caddy el cliente sale de `X-Forwarded-For`.
  - La web escucha en 127.0.0.1 por defecto: se publica por Caddy (`--profile https`) u otro proxy con HTTPS.
  - La imagen lleva el monorepo completo (los paquetes son fuentes TS y el worker corre con `tsx`): más grande, pero un único artefacto.
  - **AWS** (`deploy/aws/`, 2026-12-12): Lightsail (mismo instalador; vale cualquier Ubuntu/Debian) y, después, RDS PostgreSQL 16 por
    emparejamiento de VPC, sin acceso público. `migrar-a-rds.sh` exige una base de datos vacía con pgvector, para la web durante la copia, compara
    filas y vuelve sola a Docker si la aplicación no arranca; deja `DATABASE_URL_DOCKER_ANTERIOR` para volver atrás. `copia.sh` copia contra
    `DATABASE_URL` cuando es externa (cliente Postgres 16 en un contenedor; la URL viaja por variable de entorno) y rechaza una copia sin tablas.
    Las URL de Prisma llevan parámetros propios (`connection_limit`, `schema`…) que `db.sh` quita antes de psql/pg_dump. Probado con un Postgres
    con TLS y contraseña con `#@/ñ`: 10 tablas con las mismas filas, preflight listo, y el camino de fallo vuelve a Docker con la web arriba.
  - **Hostalia** (`deploy/hostalia/`): VPS sin panel (Ubuntu/Debian, root). El repositorio se clona con una deploy key de solo lectura;
    `instalar.sh` genera `.env`/`.env.production` (600) con `openssl rand` solo si no existen (nunca los pisa) y muestra la contraseña de
    acceso una vez. Copia diaria `pg_dump` a `backups/` (14 días, en el mismo servidor: descargarla o contratar backup externo).
- **Mejora continua (F14)**:
  - El auditor solo lee tablas propias: no llama a fuentes externas ni al LLM, no crea evaluaciones ni mueve etapas. Sin aleatoriedad: los
    mismos hechos dan la misma lista (orden por prioridad y clave). Umbrales en `IMPROVEMENT_POLICY`.
  - Los errores que muestra se recortan a una línea sin cadenas de conexión ni valores de `token=`/`key=`/`secret=`.
  - El agente de código trabaja en ramas propias a partir de `claude/evolvix-phase-1-foundation-4jwt6z`; el CEO revisa y decide qué se
    fusiona. Una pasada sin mejora que valga la pena no hace commit. Coste: cada pasada consume uso de Claude (4 al día).
  - Primera pasada (2026-12-08): encontró que la serie de ventas de 12 meses leía «10.100» como 10,1 (distorsionaba M04 y M12); los
    permisos de su sesión bloquearon el commit y el arreglo se aplicó en la rama principal (los puntos con grupos completos de 3 = miles).
  - Un campo de formulario llamado `action` o `id` tapa propiedades del `<form>` en el navegador: en las salas, los botones con varias
    decisiones usan `formAction` con la decisión ligada (`action.bind(null, …)`).
- **Piloto automático (F15)**:
  - **Propone, nunca decide**: no aprueba, no pide inventario, no publica y no cambia la política; tampoco mueve etapas (las re-evaluaciones usan
    `keepStage`). La regla de propuesta de Jarvis es la de siempre; el CEO decide en el Command Center, Aprendizaje o el Kanban.
  - Una oportunidad del enjambre **no** se evalúa sola: la validación de 12 puntos exige datos que no se inventan (Xray, flete, aranceles).
  - Coste en LIVE: misiones (créditos de scrapers) y revisiones (Claude) tienen topes de política; la pausa los corta en el acto.
  - Sin Redis (`runner: web`) la misión del ciclo corre desacoplada en el proceso web y las revisiones dentro de la petición «Ejecutar un ciclo ahora».
  - Las revisiones corren los 6 agentes en el proceso del ciclo (no por la cola `agents`): el turno espera sus informes como en el chat sin Redis.
  - El agente de código (tarea programada de Claude Code, `11 */6 * * *` UTC) se lista en Configuración desde `CODE_AGENT_CRON`; su estado real se ve en
    sus ramas `claude/mejora-continua-*`.
- **Alertas de estado y el auditor**: `Alert.occurrences` de una alerta de estado = sincronizaciones que la vieron activa (no recurrencias);
  la recurrencia es el número de filas de su clave (`episodes`).
- **CEO delegado (F16)**:
  - Son reglas deterministas, no el LLM: **Jarvis sigue proponiendo**; el CEO delegado aplica la delegación del CEO con topes prudentes.
  - Nunca paga, ni publica, ni pide inventario, ni toca claves: el sistema no tiene medios para hacerlo, y eso queda en «Lo que el sistema no puede hacer por ti».
  - Aprobar un producto lo pasa a `APPROVED` (compras): por eso el tope diario y el PASS con margen. Una calibración aceptada se revierte con
    «Volver a la política del código» en `/aprendizaje`.
  - Umbrales en `DELEGATION_POLICY` (versionada); el CEO puede quitar la delegación en cualquier momento (Configuración o CLI).
  - Desde `2026.12.1` una aprobación exige superar todos los filtros del Top 5 del día (`WinnersReport.picks.screened`): el dinero solo va a lo
    que aguanta estrés, colchón, competencia y el sesgo de los lanzamientos reales. Un informe sin `screened` (anterior) cuenta como no calculado.
- **Reseñas de la competencia (mejora 3)**: solo productos sin reseñas en su evaluación; nunca sustituye defectos que puso una persona o un
  agente. La clasificación es léxica (temas de `AGENT_POLICY.reviews`, pensados para cocina/hogar): en otras categorías muchas reseñas quedan
  sin clasificar y M08 puntúa con lo que encuentra. **Verificar con el primer actor real** los nombres de campos (alias en `reviews.ts` y en el
  contrato) y su input (`APIFY_AMAZON_REVIEWS_INPUT`).
- **Segunda fuente de demanda (mejora 4)**: la curva sale del Xray (Helium 10 estima las ventas a partir del BSR), así que no es una
  medida independiente de las ventas: lo que aporta es el **BSR de hoy** frente al del export. Compara el producto (su listing o ASIN de
  referencia) con el vendedor típico del top 10: orienta el orden de magnitud. Solo en el marketplace del Xray (las curvas no se trasladan entre
  marketplaces ni categorías).
- **Vigilancia de competidores (mejora 5)**: sin API de Helium 10, la serie temporal es la de los exports que sube el CEO (o el agente): la
  frecuencia de la vigilancia es la de los exports. Informa, no decide: no crea evaluaciones ni mueve etapas. Solo compara el mismo nicho
  (mismo marketplace del Xray); un competidor que sale del top 10 no genera alerta (puede ser ruido de la primera página).
- **Inventario (mejora 6)**: propone, nunca pide ni paga. El stock es el de FBA (`fulfillable` + en camino; lo reservado ya está vendido); el
  ritmo es una media (ventana de Amazon Ads o lanzamiento completo), no una previsión estacional. Coste aterrizado y depósito salen de la
  evaluación (estimados). **Verificar con la primera cuenta real** los campos de `getInventorySummaries` (solo cambian `sp-api.ts` y el gateway).
- **TikTok Ads (mejora 7)**: la atribución por producto es por **nombre de campaña** (TikTok no reparte el gasto por producto en el informe
  básico): una campaña sin el id no cuenta y una con varios productos se atribuye entera a cada uno (no mezclar productos en una campaña o
  corregir al confirmar). **Verificar con la primera cuenta real** los nombres de métricas (`total_onsite_shopping_value`, `onsite_shopping`) y el
  formato de `timezone`; si difieren, solo cambian `tiktok/ads.ts` y el generador SANDBOX. Una sola cuenta publicitaria (US); para la UE, otra
  variable cuando haga falta.
- **Control de gasto (mejora 8)**: mide lo que el sistema registra (tokens por ejecución, resultados por informe), no la factura del
  proveedor: los topes son un freno prudente, no contabilidad. Un turno ya empezado termina aunque cruce el tope; el freno actúa en el
  siguiente ciclo. Los procesos que lanza el CEO a mano (chat, Sala de Juntas) no se bloquean: el tope es del piloto automático.
- **Latido del worker (mejora 9)**: `/api/health` es la única ruta que el middleware deja sin sesión; no devuelve datos ni nombres. El
  cron del servidor usa el servicio `tools` (una ejecución corta cada 5 min). Si el webhook no está configurado, el aviso queda solo en la app.
- **Usuarios y auditoría (mejora 10)**: el middleware corre en el edge y no escribe en la BD, así que sus 403 no quedan en el registro; las
  server actions (donde ocurre todo cambio) sí, también las denegadas. Cambiar la contraseña de un usuario no cierra sus sesiones abiertas
  (desactivarlo sí). Una server action no puede usar `arguments`: `guard` recibe la lista explícita de parámetros. El registro no se edita ni
  se borra desde la app. La salida es una ruta `POST /salir` (no una server action) para que un lector también pueda salir.
- **Top 5 y marcas (F17)**:
  - **Informa, no decide**: no crea evaluaciones ni mueve etapas; aprobar sigue siendo del CEO delegado (o del CEO). Filtros, pesos y mapa de
    sectores en `WINNERS_POLICY` (versionada); el informe guarda la versión de la política y la del Gatekeeper con que se calculó.
  - El sesgo de previsión sale de la **última** calibración (`CalibrationRun.result.forecast`), aunque no se aceptara: mide la previsión, no la
    política. Los knockouts con los que se compara son los de la política en vigor (`activeGatekeeperPolicy`).
  - Robustez y colchones salen de `evaluatePortfolio` (mismas reglas que el análisis masivo). Con datos de demostración casi nada pasa: no se
    relajan los filtros para llenar la lista.
  - El código `EVX-XXXX` de una marca es provisional; el nombre y su registro son de una persona.
- **Director de Proyecto**:
  - **Planifica, nunca paga, compra ni publica**: no crea evaluaciones ni mueve etapas. Los pasos con dinero o irreversibles son del CEO.
  - Muestras, inspección, fotos y registro de marca son **referencias** de la política (marcadas así en la sala); la tasa EUIPO es la oficial de
    1 clase. Con cotizaciones reales se sustituyen (la evaluación lleva el coste de fábrica, flete y aranceles).
  - El ritmo de ventas es una fracción del vendedor típico del top 10 (Xray), no una previsión: por eso tres escenarios y elige el conservador.
  - El PPC se calcula aparte y no sale del presupuesto de producto; el tope del CEO es opcional y solo se compara (marca la condición si se supera).
  - Ningún sistema garantiza el éxito: el plan fija qué tiene que pasar (KPI) y qué hacer si no pasa.
  - El equipo informa y veta; no aprueba por el Director ni por el CEO. Aprobar el producto sigue siendo del CEO delegado (reglas F16 + Top 5).
  - Los encargos gastan IA y scrapers en LIVE: van primero pero cuentan en los topes del piloto (revisiones por ciclo y por día, gasto diario).
    Las misiones del Director no cuentan en `AutopilotCycle.missions` (la rotación de temas sigue igual); se reconocen por `director: true` en los resultados.
- **Mesa de lanzamiento**: la tabla AQL (ISO 2859-1, nivel II, 2,5/4,0), el umbral FCL (15 m³) y los plazos de flete e inspección son referencias de la
  política; el transitario y el inspector los confirman. Jarvis solo lee el plan (`project_plan`): no delega ni propone. Calcula y fecha; nunca contrata, presenta ni firma. Los gastos del agente de aduanas ya están en los costes fijos del
  envío de la evaluación (no se suman otra vez). La evaluación no trae el código HTS: el tipo es el del formulario y lo confirma un agente de aduanas
  con licencia. El tipo del IS (25 %) y el resto de importes fiscales son referencias etiquetadas, no asesoramiento. Las cabezas de la mesa son el
  único nivel 2 que reporta a otro nivel 2 (el Director); los especialistas por sector no están en `AgentHierarchy` (salen del pipeline cada día).
- **Control de riesgo**: los valores adversos y los topes son política (`RIGOR_POLICY`), no previsiones. La rejilla solo corre en los 4 mejores
  candidatos (128 planes cada uno, ~1 ms por plan). Un plan que no se puede calcular bajo estrés cuenta como pérdida de todo lo invertido. La calidad
  del dato no se inventa: el arancel siempre es DECLARADO hasta que un agente de aduanas confirme el HTS (la evaluación no trae el código).
- **Estudio creativo**: prepara y fecha; nunca publica, encarga ni registra. El copy es una plantilla determinista sobre datos medidos (en LIVE
  el Copywriter puede pulirlo con el Agente Listing); lo marcado «Persona» lo hace un diseñador o fotógrafo. Paletas, Vine y cupón son referencias.
- **Centro de mando en vivo**: SSE por sondeo de la BD (como el enjambre); con muchas pestañas abiertas cada una hace una ronda de consultas
  cada 4 s (deuda: compartir la foto entre conexiones si pesa). Tema claro por defecto; el oscuro es opcional (`data-theme="dark"`).
- **El Cerebro**: reglas deterministas y aprendizaje medido sobre sus propios ciclos, no el LLM (los agentes LLM actúan dentro de sus órdenes).
  Manda solo sobre lo que el piloto ya sabe hacer y dentro de sus topes; nunca paga, compra, publica ni cambia la política. «Acierto» es
  correlación ciclo a ciclo, no causalidad: por eso la contracción y la prioridad acotada.
- **Escáner de catálogo**: informa, no decide (ni evaluaciones, ni etapas, ni alertas). El suelo de origen es un precio de venta al público en China:
  tomado como coste de fábrica es **prudente** (la cotización real suele ser menor). eBay `feedbackScore` es del vendedor, no de la ficha: no cuenta como
  reseñas. Precios de UE/UK con IVA al cambio de la política (`fxPerUsd`), solo para comparar. En Amazon UE se pone precio solo a los ASIN que también
  salieron en Amazon US (una llamada por ficha). El barrido corre desacoplado en el proceso web (sin cola): uno de más de 1 h se da por perdido.
  **Verificar con la primera cuenta real** los campos de eBay (`itemLocation`, `shippingOptions`) y Etsy (`price.divisor`, `num_favorers`, `includes=Images`).
- **Analista de vendedores**: solo lee e informa (ni evaluaciones, ni etapas, ni alertas). Las cifras de ventas son las estimaciones del Xray. Las lecciones
  son correlación entre los vendedores del pipeline, no causa: orientan, no prometen. Con un solo Xray por nicho no hay tendencia (casi todo SIN_SEÑAL);
  sin la columna de patrocinado no hay PPC; sin misiones del enjambre no hay Meta ni TikTok. El emparejamiento con anuncios y tiendas es por nombre o
  dominio: una marca con otro nombre comercial queda en «anunciantes de fuera del top».
- **Diseño v3**: el turquesa es señal (estado, foco, sala activa), nunca relleno de botones; el texto nunca usa colores de serie. Una sala nueva
  se añade en `lib/nav.ts` (menú, migas y ⌘K a la vez) y usa `PageHeader`. Los efectos antiguos (`.aurora`, `.shimmer-text`, `.glow-ring`) quedan
  como clases neutras para no romper salas antiguas; no usarlas en salas nuevas.
- **Capacidad**: el plan es de reglas fijas (proporciones habituales de Postgres y Node), no una medición de carga; si una sala pesa, se mide antes de
  subir números. Las réplicas de la web no comparten memoria: los límites de intentos de acceso y las cachés en proceso son por réplica (deuda: Redis
  si hiciera falta). Sin Caddy, cada réplica publica su propio puerto del rango `EVOLVIX_WEB_PORTS`.
- **Mercados por país**: filtran lo que se **ve**, no lo que el sistema hace: el piloto, el enjambre y el resto de salas trabajan para toda la
  empresa. **Excepción: Director y Cerebro** tienen un plan y un pensamiento por país, pero **solo el plan global manda**: los encargos del equipo
  (revisiones de Jarvis y los agentes, misiones de los scouts), el contacto con proveedores y las órdenes del Cerebro siguen el plan global, porque
  gastan IA y scrapers y hay un único piloto. Los planes por país son cálculos puros sobre lo ya evaluado. El estudio creativo sigue en inglés. Un producto está en un mercado si su marketplace principal o uno de sus listings está allí; una alerta, por su
  marketplace o el del producto. El cambio de mercado es una cookie del navegador (no una server action) para que también un lector pueda cambiar;
  el servidor la valida en cada página. La restricción es de visualización en esas salas, no un aislamiento de datos por país en la BD.
- **Llevar a otro país**: solo dentro de la misma aduana (el arancel no se cruza entre regiones, como en el estudio de mercado). El precio es la Buy Box de
  hoy, no el nuestro: con el primer listing propio la sincronización lo sustituye. Una evaluación nueva hace que el equipo del Director vuelva a revisar su
  producto (en LIVE gasta IA una vez por producto y país). Productos con el mismo nombre cuentan una vez.
- **Portugal (`AMAZON_PT`)**: es amazon.es vendiendo a direcciones portuguesas, no una tienda aparte. SP-API usa el id de España; el estudio de mercado
  reutiliza la lectura de España (ninguna llamada más) y solo cambia el IVA (23 %, OSS; el seguro es tomar el precio de la Buy Box de amazon.es como lo que
  paga el portugués: si el vendedor activa precios sin IVA, cobraría algo más). **La demanda es la de amazon.es** (Helium 10 y Amazon no separan a los
  compradores portugueses): el plan de Portugal planifica con el ritmo de amazon.es, y lo vendido a Portugal será una parte. El stock en España sirve a los
  dos. Un marketplace portugués propio (Worten, Mirakl) sería un conector nuevo con su clave.
- **Panel de claves**: el panel no sustituye al gestor de secretos del servidor; lo complementa. La clave maestra vive solo en el servidor
  (`EVOLVIX_VAULT_KEY`); sin ella, en SANDBOX se usa una de desarrollo (avisado) y en LIVE no se guarda nada. Cambiarla deja ilegibles las claves guardadas
  (el Agente de Claves lo dice; hay que volver a ponerlas). Un proceso que leyó una variable al arrancar (p. ej. el modo) no ve cambios: por eso el modo
  y el acceso están reservados. Borrar una clave del panel no fuerza una comprobación inmediata si el servidor tiene otra: la ronda de 6 h la cubre.
- **Equipos por mercado**: gastan créditos de scrapers en LIVE (hasta ~39 misiones al día con la cadencia por defecto): el tope diario de scrapers manda.
  El texto del tema puede nombrar otros países; los mercados de la misión son los del equipo. En SANDBOX solo responden los nichos grabados.
- **Ventas y dinero en directo**: «en directo» = cada lectura nueva (cada 2 h) aparece en la pantalla en 2 s; entre lecturas las cifras no cambian:
  la Sales API se consulta en la lectura, no por minuto. TikTok cuenta pedidos liquidados (llegan días después). Los pagos reales al proveedor no
  están en el sistema (los hace una persona): el dinero del plan es lo previsto, no lo pagado.
- **Control de misión**: solo lee; cada cifra es un recuento, una suma o una lectura guardada. «Activo» es haber terminado algo en la última hora, no
  estar pensando. Las cuentas atrás vencidas lo dicen («T+», vencido) en vez de suponer que algo corre. Ventanas acotadas (500 filas por fuente en 24 h).
- **Prudencia**: las distribuciones y la probabilidad de fracaso (15 %) son referencias de la política hasta que los lanzamientos reales las calibren; los
  factores se sortean por separado (el caso en que todo va mal a la vez lo cubre el control de riesgo). 400 futuros dan P(pérdida) con ±2 pp; se simulan
  solo los mejores candidatos (hasta 4 rondas hasta encontrar uno que quepa en el riesgo). Un plan escalonado no cambia los números del plan principal
  (son los del lote completo): las etapas dicen cuánto se compra primero y cuándo se libera el resto. El tope de pérdida es dinero del propietario.
- **Mesa de responsables**: reglas fijas sobre los mismos datos que el Director (no el LLM); proponen, no deciden ni mueven etapas. Las rondas se guardan
  todas (una por hora: ~8.800 filas al año con el JSON de la ronda); borrar las antiguas sería una decisión del CEO.
- **Cerebro de anuncios**: prepara, lee y decide qué probar; nunca graba, publica ni paga anuncios. Los ganchos son plantillas deterministas sobre datos
  medidos (un redactor puede escribir más de los ángulos ganadores); el CPM de 10 $ es una referencia, no un precio medido. Las ganancias de una ronda son
  correlación medida, no ley: por eso cada ronda se prueba contra el control. Los resultados de demostración existen solo en SANDBOX.
- **Tienda multi-sub-nicho**: planifica, nunca compra. Diversificar en lotes pequeños suele **bajar** el beneficio (cada lote paga MOQ y
  fijos): por eso el envío consolidado, la regla de supervivencia en el caso malo y la comparación por k. El stock se importa para el
  marketplace principal; otro marketplace de la misma aduana vende del mismo stock y el de otra aduana necesita su propio lote. Las ideas de
  sub-nicho de la política son hipótesis para los scouts, nunca productos.
- **Informe del nicho**: solo ensambla lo medido o calculado. Fotos del producto = estudio de mercado de su ASIN; de la competencia = catálogo de
  SP-API, una llamada por ASIN al abrir el informe (en SANDBOX solo los ASIN grabados tienen foto, dibujos SVG). Ninguna foto de archivo.
- **Enrutado de productos de Jarvis**: glosario ES→EN y modificadores (`plegable`, `recargable`, `portátil`…) en la política de Jarvis.

## 11. Arquitectura V2 — Enjambre de inteligencia, jerarquía y War Room (Fase 6)

### 11.1 Jerarquía de mando (3 niveles)

Cada informe sube un nivel. Jarvis **nunca** ve los informes de los Scouts directamente, solo los Executive Briefs.

| Nivel | Agente | Supervisa / reporta a |
|---|---|---|
| 3 | **JARVIS** (CEO Orchestrator) | Recibe los Executive Briefs de los Managers; propone al CEO |
| 2 | **Head of Market Intelligence & Viral Trends** | TikTok Shop & Viral Spy · Meta Ads Library Spy · Alibaba & 1688 Radar · Cross-Marketplace Arbitrage · Hunter (Helium 10) |
| 2 | **Head of Product & Supply Chain** | Sourcing · CFO (unit economics) · Compliance US/EU |
| 2 | **Head of Growth & Launch** | Listing/CRO · Media Buyer |
| 1 | Scouts y analistas | Su Manager |

- **Fuente de verdad:** el organigrama se define en código (`intelligence/src/hierarchy.ts`). La tabla
  `AgentHierarchy` es su espejo para consultas y para la UI (`pnpm db:seed`).
- **Nivel 1 → `IntelligenceReport`:** JSON validado con zod que incluye:
  - items normalizados de la fuente;
  - hallazgos que citan los ids de esos items (evidencia);
  - estadísticas de filtrado de ruido;
  - traza de llamadas (host, ruta, estado, ms);
  - hash SHA-256 de los items.
- **Nivel 2 → `ManagerBrief` (Executive Brief):** el Manager hace cuatro cosas:
  1. resuelve entidades entre fuentes (similitud coseno IDF entre títulos, anclada en los productos de TikTok y de los marketplaces);
  2. puntúa cada oportunidad con curvas por tramos de la política;
  3. detecta contradicciones y las resuelve con reglas fijas, de modo que el «debate» queda registrado;
  4. descarta el ruido indicando el motivo.
- **Nivel 3 → revisión de Jarvis:** propone por oportunidad **VALIDAR** (pasa a la validación de 12 puntos),
  **PEDIR MÁS DATOS** o **DESCARTAR**. La regla está en la política. Decide el CEO.

### 11.2 Scouts de investigación (nivel 1)

Corren en paralelo (`Promise.allSettled`): un fallo no detiene a los demás y el Manager lo registra como fuente ausente.

1. **TikTok Shop & Viral Spy** (US, UK, ES, DE)
   - Datos: productos con ventas diarias, crecimiento 7 d frente a los 7 d previos, comisión de afiliado, creadores y
     vídeos; patrones de hook de los primeros 3 s (léxico: problema, demostración, antes/después, POV, pregunta,
     choque, oferta).
   - Puntuación: velocidad, crecimiento, creadores, colchón de comisión 15-25 % y engagement.
2. **Meta Ads Library Spy** (US + EU)
   - Datos: anuncios activos; longevidad (días activos = señal de rentabilidad), variantes por página, ángulo del copy,
     oferta o bundle, dominio de aterrizaje y tipo de embudo.
   - Fuentes: en EU, la Graph API oficial `ads_archive` con `ad_type=ALL` (DSA). En US la API solo devuelve anuncios
     políticos, así que **los comerciales de US llegan por scraper** (Apify).
3. **Alibaba & 1688 Factory Radar**
   - Datos: novedades con demanda B2B, MOQ, precio EXW/FOB por tramos, OEM/ODM y private label, días de producción,
     años del proveedor, verificación y Trade Assurance, medidas y peso del paquete.
   - Fuente: Apify o Bright Data (`INTEL_FACTORY_PROVIDER`).
4. **Cross-Marketplace Arbitrage** (Amazon US/EU, Walmart, Temu, AliExpress, TikTok Shop US)
   - Detecta brechas: producto fuerte en US (TikTok, Amazon US, Walmart) sin competencia fuerte en Amazon EU, o al revés.
   - Fuentes: Amazon por SP-API `searchCatalogItems` + `getItemOffers` (los mismos clientes de F5); Walmart con su
     cliente; Temu y AliExpress por scraper.
5. **Hunter (Helium 10):** si la misión tiene nicho con exports, aporta la competencia del top 10 de Amazon US y las
   keywords (`buildSignals`). Sin nicho la tarea queda `SKIPPED` con su motivo.

### 11.3 SwarmEngine (concurrencia y estado en tiempo real)

- **Plan** (`planMission`, puro): de la orden («Investiga el nicho de accesorios para mascotas en USA y Europa»)
  salen los mercados y las palabras clave en inglés (glosario versionado en la política). El CEO puede corregirlas en el
  formulario.
- **Ejecución:**
  1. `SwarmMission` y una `SwarmTask` por agente;
  2. nivel 1 en paralelo;
  3. el Manager cuando terminan todos (`allSettled`);
  4. Jarvis.
- **Eventos:** cada paso emite un `SwarmEvent` persistido: `task.queued|started|progress|log|completed|failed|skipped`,
  `manager.conflict|filtered`, `brief.ready`, `jarvis.proposal`, `mission.completed`.
- **Stream:** el SSE sondea `SwarmEvent` por id serial (cursor `Last-Event-ID`). Funciona igual si el motor corre en
  el proceso web (sin Redis) o en `pnpm worker` (trabajo BullMQ `swarm-mission`).
  - Deuda: Redis pub/sub si el sondeo pesa.
  - Deuda: BullMQ Flows (padre = Manager, hijos = Scouts) si hace falta repartir scouts entre workers.
- **Estado:** misión `SUCCEEDED` (todo bien), `PARTIAL` (algún scout falló pero hay brief) o `FAILED` (sin brief).

### 11.4 War Room (5 salas + Live Swarm Feed)

| Sala | Ruta | Etapa |
|---|---|---|
| 1. Command Center (despacho de Jarvis): chat, resumen de Managers, alertas, estado del enjambre, Kanban de decisiones | `/jarvis` | **2** |
| 2. Radar Viral & Ad Spy: grid de productos virales y anuncios ganadores, desglose de hooks, «Enviar a validación de 12 puntos» | `/radar` | **1** |
| 3. Sourcing & Factory Intelligence: proveedores lado a lado, landed cost US vs EU, alertas FDA/CE | `/sourcing` | **3** |
| 4. Sala de Juntas: organigrama vivo, terminales paralelas por agente, debate del Manager, entrega a Jarvis | `/sala-de-juntas` | **1** |
| 5. Laboratorio Helium 10 & Market Matrix | `/laboratorio` | **3** |

- **«Enviar a validación de 12 puntos»** abre el formulario de evaluación de un nicho `Radar · <producto>`,
  prerrellenado con lo que el enjambre sabe:
  - nombre, medidas y peso del paquete, coste y MOQ de fábrica, días de producción;
  - precio de mercado, crecimiento TikTok y engagement;
  - demostrabilidad derivada de los hooks;
  - atributos de compliance.
- **Lo que no se conoce se deja vacío** (flete, aranceles…): se rellena a mano y el Gatekeeper lo valida como siempre.

### 11.5 Reglas V2

- **Zero Mock:** las puntuaciones, la resolución de entidades, los conflictos y las propuestas son funciones puras
  sobre los items, con curvas, pesos y léxicos versionados (`evolvix-intel-2026.12`). Nada aleatorio.
- **SANDBOX** = las mismas fuentes LIVE sobre respuestas grabadas (`ReplayTransport`) de los nichos SANDBOX
  (accesorios para mascotas, utensilios de cocina).
  - Las grabaciones guardan la **latencia medida** (`latencyMs`). El replay la reproduce para que la UI muestre el
    trabajo simultáneo; se desactiva con `EVOLVIX_SANDBOX_LATENCY=off` (los tests no esperan).
  - Una palabra clave sin grabación falla con un error explícito: nunca se inventan datos.
- **LIVE** (`EVOLVIX_MODE=LIVE`), credenciales y configuración:
  - `APIFY_TOKEN` + actor por fuente (`APIFY_TIKTOK_SHOP_ACTOR`, `APIFY_META_ADS_ACTOR`, `APIFY_ALIBABA_ACTOR`,
    `APIFY_1688_ACTOR`, `APIFY_TEMU_ACTOR`, `APIFY_ALIEXPRESS_ACTOR`), con plantilla de input opcional
    (`APIFY_<FUENTE>_INPUT`, marcadores `{{query}}`, `{{country}}`, `{{maxItems}}`);
  - `META_ADS_ACCESS_TOKEN` (Graph `ads_archive`, EU);
  - `BRIGHTDATA_TOKEN` + `BRIGHTDATA_ALIBABA_DATASET`;
  - SP-API y Walmart como en F5.
  - Una fuente sin credenciales queda «sin configurar»: la tarea falla con ese motivo y el resto sigue.
- **Mapeo de campos de los scrapers:** los normalizadores aceptan alias de campos (como las columnas de Helium 10).
  Con el primer actor real **hay que verificar el mapeo**; si difiere, solo cambia el normalizador de esa fuente.
- **Margen de cribado** del Manager:
  - Se calcula con la tarifa real de SP-API cuando existe; si no, con la comisión por defecto de la política.
  - El coste aterrizado sale del FOB × un factor por región de la política, marcado como **estimado**.
  - Es solo para ordenar oportunidades: la decisión exige la validación de 12 puntos con el cálculo completo del Gatekeeper.


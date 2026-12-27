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

## Interfaz (diseño v3 «Precision»)

- Menú por áreas (Mando, Proyecto, Inteligencia, Operación, Sistema); las salas del Director cuelgan de él.
- **⌘K** (o «/») abre el buscador: escribe el nombre de una sala y pulsa Intro. También cambia el tema.
- Tema claro por defecto y oscuro con el botón de la luna (se recuerda en este navegador).
- Cada sala abre con una línea de lo que hace; el método completo está en «Cómo funciona».
- Para añadir una sala: `apps/web/lib/nav.ts` (menú, migas de pan y ⌘K salen de ahí) y `PageHeader` en la página.

## Mercados por país (selector tipo agencia)

- Arriba del menú lateral está el **selector de mercado**. Primero el **foco**: EE. UU. y Portugal (mercado nuevo); después Reino Unido, Unión
  Europea, España, Alemania, Francia e Italia.
  Un clic (o ⌘K → «Mercado: …») y Nichos, Productos, Alertas y Top 5 muestran solo ese país. El contador de alertas del menú también.
- **Mercados** (`/mercados`): una tarjeta por país con sus cifras; pulsa una para entrar.
- **Usuarios por país**: en «Usuarios» marca los países que ve cada persona (ninguno = todos). El propietario los ve todos.
- **Director y Cerebro por país**: con un país elegido, el Director planifica la primera inversión en ese país (su Amazon, aduana, IVA y oficina de
  marcas; solo productos evaluados allí; presupuesto y tienda propios) y el Cerebro piensa con ese plan. «Todos los mercados» es el plan del CEO en
  EE. UU. y el único que manda al piloto. En la terminal: `pnpm ops:director --mercado=DE`, `pnpm ops:brain --mercado=UK`.
- **Llevar productos a otro país**: en `/director` con un país elegido, la tarjeta «Llevar productos a …» dice qué productos se pueden evaluar en ese
  Amazon con datos medidos (precio de la Buy Box y tarifas de SP-API del estudio de mercado, arancel de la misma aduana) y por qué los demás no. Un clic
  los evalúa y planifica el país; el piloto lo hace solo cada día. En la terminal: `pnpm ops:expand --mercado=ES` (`--ver` solo enseña).
- **Portugal** no tiene Amazon propio: los portugueses compran en amazon.es. Su marketplace es «Amazon.es · Portugal» (tarifas de amazon.es, IVA
  portugués del 23 %, mismo stock que España, marca EUIPO). La demanda es la de amazon.es: lo vendido a Portugal será una parte. TikTok Shop aún no
  vende allí.
- El resto de salas (enjambre, piloto, escáner…) trabajan para toda la empresa.

## Control de misión

`/mision` es la pantalla de mando en directo: cada 2 segundos, sacado de las tablas del sistema (nada estimado ni aleatorio):

- **Telemetría** de la última hora minuto a minuto (eventos del enjambre, pasos y ejecuciones de los agentes, tokens, datos de los scouts, evaluaciones,
  observaciones de mercado, decisiones, alertas y fallos), con lo que sube o baja frente a la hora anterior.
- **Lecturas clave** con su cambio: progreso del Cerebro, beneficio base, probabilidad de perder, dinero en riesgo, votos de la mesa, PASS.
- **Todos los puestos** del organigrama y los sistemas 24/7: en curso, activo, de guardia, falló o en espera, con lo que hicieron hora a hora y su último movimiento.
- **Votación GO / NO-GO** de los 7 responsables sobre el producto del Director, **cuentas atrás** del piloto, la mesa y el auditor, y **la salud del servidor**.
- Botón de pantalla completa para dejarla en un monitor.


**La forma más sencilla de publicarlo: Render** (`render.yaml`, guía en `deploy/render/README.md`). Se crea una vez desde GitHub y después cada versión se publica sola, sin subir archivos.

**Usuarios y permisos.** Cada persona entra en `/acceso` con su correo y su contraseña. En `/usuarios` el propietario crea usuarios, elige su rol
(propietario, operador, lector), los países que ve y las áreas del menú que puede abrir. El primer usuario se puede crear desde el servidor con
`sudo bash deploy/hostalia/usuario.sh` (pide la contraseña sin mostrarla).

**Claves, mantenimiento y equipos por mercado.** En `/claves` (solo el propietario) se ponen y cambian todas las claves de las APIs: se guardan cifradas
(AES-256-GCM con `EVOLVIX_VAULT_KEY`, que el instalador genera), nunca se vuelven a mostrar y se aplican en la web y el worker en 30 s. Un equipo de
mantenimiento comprueba cada fuente en cuanto cambian sus claves, cada 6 h, reintenta las que fallan y compara el formato de los datos cada día
(`pnpm ops:maintenance`). Siete equipos de investigación por país (35 agentes) salen por turnos con misiones del enjambre solo en su mercado; EE. UU. y
Portugal cada 2 h (tabla en `/mercados`).

**Ventas y dinero en directo.** Debajo de las lecturas clave, el panel «Ventas y dinero» enseña, con las lecturas reales de ventas (que ahora se
hacen cada 2 horas): ventas acumuladas, lo vendido desde la lectura anterior, beneficio antes y después de publicidad, stock en Amazon y la caja
para reponer, por lanzamiento y en total (cada divisa aparte), junto al dinero del plan del Director y su curva de caja.

## Prudencia y mesa de responsables

- **Prudencia (sala `/director`)**: el plan de la primera inversión se simula en 400 futuros posibles, con un 15 % de futuros en los que el producto no se
  vende. Dice la probabilidad de perder dinero, la de ganar un 30 % o más y el **dinero en riesgo**: la pérdida media del 5 % de futuros peores. Si no
  cabe en lo que la empresa acepta perder (por defecto el 20 % del presupuesto; pon tu cifra en «Pérdida máxima aceptable»), el Director no invierte en ese
  producto y pasa al siguiente. Cuando un lote de prueba arriesga menos que el completo, el plan se hace por etapas: primero la prueba y el resto solo si se
  cumplen los KPI a los 30 días.
- **Mesa de responsables (sala `/responsables`)**: cada hora, día y noche, 7 jefes de departamento votan sí, no o duda sobre cada producto, con su motivo
  y sus datos. Cada ronda se guarda y se ve qué cambió desde la anterior. El CEO delegado no aprueba un producto al que la mesa dice no.
- Terminal: `pnpm ops:heads` (una ronda ahora) y `pnpm ops:director` (incluye la prudencia).

## Escáner de catálogo (Amazon, Walmart, eBay, Etsy y más)

`/escaner` barre por palabra clave Amazon US y los 5 de Europa, Walmart, eBay, Etsy, TikTok Shop, Temu y AliExpress, une la misma ficha en todos y
analiza cada producto uno a uno: demanda, precio en cada marketplace, precio de origen en China, margen de cribado, competencia, arbitraje, huecos en
Europa, diferenciación, avisos, puntuación (0-100), veredicto (candidato / vigilar / descartar) y el siguiente paso. `/escaner/<id>` abre el análisis
de un producto con todas sus fichas.

- Ningún marketplace entrega su catálogo entero: el escáner lee la primera página de cada búsqueda y dice cuántos resultados declara cada uno.
- El margen es una **estimación para ordenar**; decidir exige la validación de 12 puntos con el Xray y una cotización real.
- Claves nuevas (LIVE): `EBAY_CLIENT_ID` + `EBAY_CLIENT_SECRET` (eBay Developers, Browse API) y `ETSY_API_KEY` (Etsy Open API v3). Sin ellas el
  marketplace sale «sin configurar» y el resto sigue.
- Terminal: `pnpm ops:catalog "pet accessories, kitchen gadgets" [--mp=AMAZON_US,EBAY_US] [--json]`.

## Analista de vendedores

`/vendedores` responde quién vende en cada nicho, quién es nuevo, en qué invierte (PPC, Meta, creadores de TikTok, precio, reseñas), qué le funciona
y qué no, qué rasgos separan a los que ganan de los que pierden, cómo entran los nuevos, cuánta competencia tiene cada nicho y qué productos están
más disputados. `/vendedores/<clave>` abre un vendedor con su evidencia y sus fichas.

- Lee los Xray de cada nicho (cada export es una foto de la primera página), los anuncios de Meta y las tiendas de TikTok de las misiones y el último
  escáner. Se recalcula cada día con el piloto automático y tras cada subida de Xray; «Analizar ahora» lo rehace.
- Para afinarlo: un segundo Xray del mismo nicho (sin él no hay tendencia), la columna de patrocinado y misiones del enjambre sobre el nicho.
- Las lecciones son correlación, no causa; «sin dato» no significa «no invierte».
- Terminal: `pnpm ops:sellers [--json]`.

## Cerebro de anuncios

Sala **Director → Cerebro de anuncios** (`/director/anuncios`), para el producto de la primera inversión:

1. «Preparar la ronda 1»: 50 ganchos (8 ángulos) × 3 cuerpos × 3 llamadas = **450 anuncios con 56 clips**. Los textos salen de datos medidos: keywords, defectos de la competencia que la fábrica corrige, medidas y precio.
2. «Hoja para el editor»: CSV con cada anuncio y su código (`H07-M2-C1`). **El nombre del anuncio en Meta o TikTok debe llevar ese código.**
3. Se publican con el mismo presupuesto por anuncio (referencia: 1.000 impresiones cada uno) y se sube el export de Meta Ads Manager o TikTok Ads Manager (CSV, nivel de anuncio).
4. El sistema da los 5 mejores ganchos, el mejor cuerpo, la mejor llamada, los ángulos que ganan, el coste por compra frente al beneficio por unidad y el **control**.
5. «Preparar la ronda 2»: el control frente a los ganchos ganadores con otro fondo y ganchos nuevos de los ángulos ganadores. Un retador solo sustituye al control si lo supera con significación.

Terminal: `pnpm ops:ads [export.csv] [--demo] [--next]`. Grabar, montar y publicar lo hace una persona.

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
4. **Otros mercados** (Fase 13): marca dónde más venderías (Amazon UK/DE/FR/IT/ES, TikTok Shop, Walmart US) y rellena su
   precio (con IVA en UE/UK), devoluciones y fulfilment. El arancel puede quedar vacío: se toma del otro mercado de la misma
   aduana (EE. UU., UE o Reino Unido), nunca de otra. El Gatekeeper calcula la economía de cada mercado y la métrica 11
   (escalabilidad) deja de marcar «un solo mercado».

## Agentes departamentales (Fase 3)

Desde una evaluación, **Enviar a un agente** (Hunter, Sourcing, Compliance, Listing,
Media Buyer, CFO). Opcionalmente pega reseñas de la competencia (`estrellas; texto`) y
presupuestos de proveedores (`proveedor; coste; FOB|EXW|DDP; MOQ; días fabricación[; días tránsito DDP]`).
Cada agente trabaja solo con sus herramientas deterministas (unit economics, cash flow del
lote, keywords, review mining, compliance, PPC…), puede consultar a otro agente y entrega un
informe JSON validado en el que **cada hallazgo cita las llamadas de herramienta** que lo
prueban. Toda la traza queda en **Agentes** (`/agentes`).

```bash
pnpm agents:demo             # los 6 agentes en SANDBOX sobre el candidato de ejemplo
pnpm agents:demo CFO --json  # un agente, informe completo
```

Modo **LIVE** (IA de **OpenAI** por defecto): `EVOLVIX_MODE=LIVE`, `OPENAI_API_KEY` y `EVOLVIX_LLM_MODEL=<id del modelo
de chat con llamadas a funciones>` (`EVOLVIX_LLM_REASONING=on` si es de razonamiento). En el servidor de Hostalia,
`bash deploy/hostalia/ia.sh` lo configura pidiendo la clave sin mostrarla. Claude sigue disponible con
`EVOLVIX_LLM_PROVIDER=anthropic` + `ANTHROPIC_API_KEY`. Sin claves se usa **SANDBOX**: playbooks deterministas sobre las mismas
herramientas reales.

## Jarvis · Command Center (Fase 4)

Abre **Jarvis · Command Center** (`/jarvis`) y da órdenes en lenguaje natural, p. ej.
*«Analiza los contenedores de silicona para USA y Europa, dime si pasa nuestros 12 filtros y
prepárame el escandallo»*. Jarvis consulta su memoria, identifica el producto (o usa el
**producto en foco**), delega **en paralelo** en los agentes —verás cada uno trabajar en vivo—,
te responde en streaming y te **propone** aprobar, rechazar o dejar en espera. **Tú decides** con
los botones: la decisión cambia la etapa del producto y Jarvis la recuerda.

También: *«¿qué hay hoy?»* (briefing diario), *«¿cómo está el pipeline?»*,
*«recuerda que el margen mínimo para suplementos es 35 %»*, *«¿qué decidimos sobre…?»*.

```bash
pnpm jarvis:demo "Buenos días, ¿qué hay hoy?"
pnpm jarvis:briefing
```

Memoria vectorial en pgvector. Embeddings LIVE con OpenAI (la misma `OPENAI_API_KEY` + `EVOLVIX_EMBEDDING_MODEL`, un modelo que
admita 1024 dimensiones) o Voyage AI (`VOYAGE_API_KEY`); sin ellos, embedder determinista.

## Conectores, tarifas reales y alertas (Fase 5)

- **Amazon SP-API** (LWA, `x-amz-access-token`): catálogo (BSR, marca), ofertas (Buy Box, precio mínimo, nº de
  ofertas, Amazon Retail) y **tarifas reales** `getMyFeesEstimate` a nuestro precio, en NA y EU.
- **TikTok Shop** (Partner API 202309, firma HMAC-SHA256): producto propio y **tarifas efectivas de las
  liquidaciones** (comisión, FBT); con menos de 20 unidades liquidadas se usa la tabla publicada.
- **Walmart Marketplace** (client credentials): artículo de referencia en la búsqueda; tarifas con la tabla
  publicada de comisiones y WFS (Walmart no ofrece API de tarifas).
- Cada sincronización guarda la observación y la tarifa, **re-evalúa** el producto si las tarifas cambian
  (sin moverlo en el pipeline) y genera **alertas**: Amazon Retail, precio por debajo del nuestro, caída de
  precio, BSR, más vendedores, subida de tarifas, margen bajo el mínimo, veredicto que baja, erosión de margen.
- **Colas BullMQ** (`REDIS_URL`): `pnpm worker` registra el **briefing diario** (06:40 Madrid) y la
  sincronización cada 6 h. Sin Redis los trabajos se ejecutan al momento desde *Operaciones*.

```bash
pnpm marketplaces:demo --at=2026-12-06T08:00:00Z   # conectores sobre los listings SANDBOX
pnpm ops:sync                                      # sincronizar ahora (o --queue para el worker)
pnpm ops:briefing                                  # briefing ahora
pnpm worker                                        # BullMQ: trabajos y tareas programadas
```

### Imágenes y estudio de mercado en los 6 Amazon

- **Productos y mercados** (`/productos`): cada producto con las **imágenes del catálogo** de Amazon
  (SP-API Catalog Items, `includedData=images`, MAIN primero) y un **estudio de mercado** en Amazon US, UK, DE,
  FR, IT y ES:
  - presencia del ASIN;
  - Buy Box y precio mínimo, también en US$;
  - BSR, número de ofertas y si vende Amazon Retail;
  - tarifas de SP-API **al precio de cada marketplace**;
  - margen, ROI y ACOS de equilibrio que calcula el Gatekeeper.
- **Costes del estudio:** se toman de la última evaluación del producto, del mismo marketplace o de otro de la
  misma región. Lo que falta no se inventa:
  - un ASIN que no se vende en un marketplace queda «No se vende»;
  - una región sin aranceles en la evaluación queda «Faltan costes», con lo que hay que añadir.
- **Clasificación por marketplace:** Viable · Margen insuficiente · Amazon Retail · No se vende · Faltan costes ·
  Sin datos. El estudio recomienda el mercado con más beneficio por unidad.
- **ASIN de referencia:** si un producto no tiene ASIN, se vincula desde su ficha (propio o del competidor a
  comparar) y se estudia en el momento.
- **Periodicidad:** cada lunes a las 07:23 (Madrid) con el worker, o manualmente.

```bash
pnpm ops:study [--queue] [productId…]   # estudio de mercado Amazon ahora
```

## War Room V2: enjambre de inteligencia de mercado (Fase 6, etapas 1 a 3)

El sistema trabaja como una organización de 3 niveles: los **Scouts** investigan en paralelo, el **Head of Market
Intelligence** cruza, filtra y resuelve contradicciones, y **JARVIS** solo lee su Executive Brief y propone al CEO
(Validar · Pedir más datos · Descartar).

- **Scouts:** TikTok Shop & Viral Spy (US, UK, ES, DE) · Meta Ads Library Spy (Graph `ads_archive` en la UE, scraper en
  US/UK) · Alibaba & 1688 Factory Radar · Cross-Marketplace Arbitrage (6 Amazon, Walmart, Temu, AliExpress, TikTok US) ·
  Agente Hunter con los exports de Helium 10 del nicho.
- **Sala de Juntas** (`/sala-de-juntas`): escribe la orden («Investiga el nicho de accesorios para mascotas en USA y
  Europa»), corrige palabras clave y mercados si quieres, y sigue en directo el organigrama, una terminal por agente con
  cada llamada a las fuentes, el debate del Manager y las propuestas de Jarvis.
- **Radar Viral & Ad Spy** (`/radar`): oportunidades consolidadas, productos virales de TikTok (ventas diarias,
  crecimiento, creadores, comisión, hooks de los 3 primeros segundos) y anunciantes ganadores de Meta (longevidad,
  variantes, ángulos, ofertas, embudo). **«Enviar a validación de 12 puntos»** abre el formulario del Gatekeeper en un
  nicho `Radar · <producto>` con lo que el enjambre sabe; lo que no sabe (flete, aranceles…) se rellena a mano.
- **Command Center** (`/jarvis`, Pantalla 1): resumen de los Managers, estado del enjambre en directo y un **Kanban
  Aprobar · Más datos · Descartar** con las oportunidades del enjambre y los productos evaluados. Pídele a Jarvis
  «Investiga el nicho de…» y desplegará la misión desde el chat; pídele el escandallo, el sourcing o el compliance de un
  producto y el **Head of Product & Supply Chain** consolidará a Sourcing, CFO y Compliance en un único brief.
- **Head of Growth & Launch:** pídele a Jarvis «prepara el lanzamiento de…» y consolidará Listing y Media Buyer en un brief
  (listing publicable, keywords cubiertas, colchón bajo el ACOS de equilibrio, afiliados TikTok, presupuesto frente al lote).
- **Sourcing & Fábricas** (`/sourcing`, Pantalla 3): cotizaciones lado a lado con el landed cost, margen, ROI y plazo que calcula
  el Gatekeeper en cada marketplace, landed US frente a UE, alertas FDA/CE con los certificados que cita cada proveedor y las
  fábricas del radar Alibaba/1688.
- **Laboratorio H10 & Matriz** (`/laboratorio`, Pantalla 5): los exports de Helium 10 del nicho (Xray top 10, Black Box,
  keywords) y la matriz del producto en Amazon US/UK/DE/FR/IT/ES, Walmart y TikTok Shop, con la procedencia de cada cifra.
- **SANDBOX:** las mismas fuentes sobre respuestas grabadas, con su latencia real (desactívala con
  `EVOLVIX_SANDBOX_LATENCY=off`). **LIVE:** `APIFY_TOKEN` + actores, `META_ADS_ACCESS_TOKEN`, `BRIGHTDATA_TOKEN`, SP-API y
  Walmart (ver `.env.example`); una fuente sin credenciales falla sola y el resto sigue.

```bash
pnpm swarm:demo ["orden"] [--json] [--fast]   # enjambre en memoria, en la terminal
pnpm ops:swarm ["orden"] [--queue]            # misión sobre Postgres (o encolada para pnpm worker)
```

## Análisis masivo por rondas (Fase 7)

Para cribar cientos de productos de golpe, abre **Análisis masivo** (`/analisis-masivo`):

1. **Carga** un CSV con la plantilla descargable (una fila por candidato × marketplace; acepta formato US o EU y cabeceras en
   español), analiza todo el **pipeline**, o prueba el **lote SANDBOX** (63 candidatos, 3 con errores a propósito).
2. Cada candidato pasa por el **Gatekeeper real** y por **7 escenarios de estrés**: guerra de precios, coste +15 %, flete ×2,
   arancel US +10 pp, dólar +8 %, devoluciones ×1,5 y el combinado severo.
3. Se calculan sus **puntos de ruptura**: cuánto puede bajar el precio o subir el coste antes de romper los suelos de margen y
   ROI, y el precio mínimo viable.
4. **Embudo de 4 rondas:** filtro duro (knockouts y duplicados) → calidad (≥ 55 puntos) → estrés (aguanta ≥ 60 % de los
   escenarios) → colchón (precio ≥ 8 %, coste ≥ 15 %). Los que pasan las 4 son los **finalistas**, ordenados por un ranking ponderado.
5. **Nueva ronda:** re-evalúa el mismo lote con la fecha y la política de hoy y muestra qué ha cambiado. **Pasar al pipeline**
   convierte un finalista en producto con su evaluación auditable; la decisión sigue siendo tuya.

Jarvis también lo hace desde el chat: «¿qué productos del pipeline aguantan una guerra de precios?».

**Vigilancia semanal (Fase 8):** cada lunes a las 07:41 (Madrid) el pipeline completo vuelve a pasar por el análisis masivo y
se compara con la semana anterior. Te avisa si un finalista deja de serlo, si su colchón de precio o de coste se estrecha, si
rompe un escenario que antes aguantaba o si queda a menos de un 8 % de bajada de precio de romper margen o ROI. Lo ves en la
tarjeta «Vigilancia semanal bajo estrés» de la sala, en **Alertas** y en el briefing diario; también puedes lanzarla con
«Vigilar cartera ahora».

```bash
pnpm ops:portfolio [lote.csv | --pipeline | --round=<id>] [--queue]   # sin archivo: el lote SANDBOX
pnpm ops:watch [--queue]                                               # vigilancia de la cartera ahora
pnpm --filter @evolvix/gatekeeper stress                               # barrido de estrés del Gatekeeper
```

## Agentes en la cola de trabajos (Fase 9)

Al enviar una evaluación a un agente, la web ya no espera: la ejecución queda **en cola** y abres su página al momento.
- **Con Redis**, la ejecuta `pnpm worker` (cola `agents`, 3 a la vez).
- **Sin Redis**, la ejecuta el propio servidor web en segundo plano.

La página se actualiza sola hasta que el informe está listo y tiene **Reintentar** para relanzar la misma tarea.

Cuando Jarvis delega con Redis, sus agentes también van a la cola. El chat sigue mostrando en directo cada agente y sus
herramientas.

Si un worker se cae, el barrido marca como fallidas las ejecuciones que nadie tomó en 30 min o que llevan más de 20 min en
curso, con el motivo, para que puedas reintentarlas.

## Conexiones con el mercado real (Fase 10 · etapa 1)

La sala **Conexiones** muestra las 13 fuentes de datos por orden de impacto, qué le falta a cada una y la guía para abrirla.
Las claves van solo en las variables de entorno del servidor: la sala ve sus nombres, nunca sus valores.
- **Probar conexión** hace una llamada de solo lectura para confirmar que las claves funcionan, también en modo demostración.
- **Contratos de datos**: antes de puntuar, la primera respuesta real de cada scraper se valida campo a campo. Si el proveedor
  cambia el nombre del precio, de las ventas o de la comisión, la fuente falla con el campo exacto en vez de colar productos a 0 $.

En la terminal: `pnpm ops:connections --probe`.

## Aprender de los lanzamientos (Fase 10 · etapa 2)

La sala **Aprendizaje** compara lo que predijo el Gatekeeper con lo que pasó de verdad en cada producto lanzado. Muestra qué
métricas separan a los ganadores de los perdedores y cuánto se equivocó la previsión de margen, ROI, precio, ACOS, devoluciones
y coste. Con eso propone una nueva versión de la política: más peso a lo que predice, knockouts más prudentes si la previsión fue
optimista, sin rechazar nunca a un ganador real. Incluye qué cambiaría en el pipeline. **Nada se aplica hasta que el CEO acepta.**

En la terminal: `pnpm ops:calibrate [resultados.csv | --sandbox]`.

## Ventas reales sin teclear (Fase 11 · etapa 1)

En **Aprendizaje → Ventas reales de los lanzamientos** se elige qué lanzamientos seguir (Amazon o TikTok Shop). Cada lunes el
sistema lee lo que vendieron (Amazon por la Sales API de SP-API, TikTok por sus liquidaciones), calcula el margen con las tarifas
reales al precio que pagaron los compradores y deja el resultado preparado. Solo falta el **TACoS**, que pone el CEO: sin él no se
registra nada. Si los resultados cambian, el sistema recalibra y avisa (Jarvis, la navegación y el webhook en LIVE).

En la terminal: `pnpm ops:sales`.

## Publicidad real (Fase 11 · etapa 2)

Con la **Amazon Ads API** conectada (variables `AMAZON_ADS_CLIENT_ID`, `AMAZON_ADS_CLIENT_SECRET` y `AMAZON_ADS_REFRESH_TOKEN_NA` /
`_EU`; la guía está en **Conexiones**), cada lectura de un lanzamiento en Amazon trae el gasto y las ventas de Sponsored Products
de los últimos 90 días completos (o desde el lanzamiento). El ACOS y el TACoS llegan precargados en el formulario y el CEO solo
confirma (o los sube si también invierte en Sponsored Brands o Display). Nada se registra sin su confirmación. En TikTok Shop el
TACoS sigue siendo manual.

## Comprobación de arranque (Fase 12 · etapa 1)

Cuando pongas las claves de una fuente, pulsa **Comprobar datos** en su tarjeta de **Conexiones** (o **Comprobar arranque** para
todas, o `pnpm ops:readiness`). El sistema pide una muestra real de solo lectura (un ASIN, una búsqueda, las liquidaciones de
30 días, un día del informe de anuncios, una palabra clave en los scrapers) y comprueba que los campos llegan con el nombre y el
formato que espera. Cada fuente queda como **lista para producción** o **difiere, hay que ajustar** (con el campo exacto y dónde se
corrige). Solo se guardan los nombres de los campos, nunca valores ni claves.

Para ajustar el sistema a tu formato real sin compartir nada sensible, ejecuta `pnpm ops:readiness --record`: guarda en
`captures/<instante>/` una captura anonimizada por fuente (sin claves, sin ids de tu cuenta ni datos de clientes, con los volúmenes
privados escalados). Si quedara cualquier clave en el resultado, no se escribe nada. `pnpm ops:readiness --replay=captures/<instante>`
repite la comprobación sobre esa captura.

## Mejora continua 24/7 (Fase 14)

- **Auditor interno**: el worker revisa el sistema cada 15 minutos (agentes y scouts que fallan, datos reales con otro formato,
  previsiones optimistas frente a los resultados, decisiones esperando, alertas que vuelven, trabajos que fallan, datos que faltan) y deja
  una lista priorizada en **Mejora continua** (`/mejora-continua`). Acepta, descarta con nota o reabre cada mejora; las que dejan de
  ocurrir se resuelven solas. En la terminal: `pnpm ops:improve`.
- **Agente de código**: cada 6 horas trabaja sobre el repositorio según `docs/mejora-continua.md`: una mejora por pasada, con su test, en
  una rama aparte. Nunca fusiona ni cambia la política del Gatekeeper: lo revisas y decides.

## Empresa en piloto automático (Fase 15)

La empresa trabaja sola y te deja las decisiones de dinero:

- **Cada hora** (`pnpm worker`) un ciclo del piloto automático:
  - lanza una misión del enjambre (una cada 24 h) sobre el siguiente tema de investigación, en rotación;
  - vuelve a evaluar con el Gatekeeper los productos activos cuya evaluación tiene más de 7 días (fecha y política de hoy; no mueve etapas);
  - pide a Jarvis que revise los productos evaluados (PASS/REVIEW) con los 6 agentes, que dejan una propuesta (máx. 2 por ciclo y 8 al día).
- **Bandeja del CEO** en **Configuración** (`/configuracion`): aprobar productos, pedir inventario y publicar, cambiar la política, validar
  oportunidades del enjambre y confirmar resultados. El sistema nunca hace nada de eso solo; el contador de la navegación dice cuántas esperan.
- **Informe diario** a partir de las 07:00 (Madrid): qué hizo la empresa en 24 h y qué te espera (webhook en LIVE).
- **Configuración** reúne además el interruptor del piloto automático, los temas de investigación, todas las tareas automáticas (cuándo,
  qué hacen y qué gastan) y las 13 conexiones con los nombres de sus variables (nunca los valores).
- En la terminal: `pnpm ops:autopilot` (un ciclo ahora), `--plan` (qué haría y la bandeja), `--pause` / `--resume`.

## Vigilancia del worker (latido)

El worker (`pnpm worker` o el servicio `worker` de Docker) escribe un latido cada minuto. Como un proceso caído no puede avisar de
sí mismo, la comprobación corre fuera de él:

- **Cron del servidor** cada 5 minutos (`pnpm ops:heartbeat`, lo instala `deploy/hostalia/instalar.sh`): si el worker lleva 10 minutos
  sin latir, avisa por el webhook (`EVOLVIX_ALERT_WEBHOOK_URL`, solo en LIVE) una vez, y otra cuando vuelve.
- **`GET /api/health`**: público y sin datos (solo `ok`, `web`, `database`, `worker`). Responde 503 si algo cae; sirve para un monitor
  externo como UptimeRobot o Better Stack.
- **Configuración**: indicador «Worker (latido)».

## Reseñas de la competencia (métrica 8, automática)

La métrica 8 (diferenciación) necesita las reseñas de 1 a 3 estrellas de la competencia. Ya no hace falta pegarlas:

- Cuando un producto activo se evalúa sin reseñas, el piloto automático toma los 5 competidores con más ingresos de su Xray.
- Pide sus reseñas a Apify (`APIFY_TOKEN` + `APIFY_AMAZON_REVIEWS_ACTOR`) y las clasifica en defectos (fugas, tapa, rotura, olor…).
- Con los defectos encontrados, vuelve a evaluar el producto. La etapa no cambia.
- Va un producto por ciclo, y el tope diario de scrapers lo frena.
- A mano: `pnpm ops:reviews [productId…]`.
- Las reseñas quedan guardadas en el producto, y los agentes y Jarvis las usan.

## Segunda fuente de demanda

Helium 10 da la demanda del nicho en el momento en que se exportó el Xray. Para comprobarla:

- La sincronización lee el BSR real de SP-API cada 6 horas.
- El sistema ajusta una curva BSR → unidades con las filas del propio Xray del nicho y la aplica al BSR de hoy. El resultado es una estimación.
- Si la estimación difiere más de ×1,5 de la cifra de Helium 10, conviene volver a exportar el Xray: la demanda se ha movido o el export no
  es representativo.
- Dónde verlo: tarjeta «Segunda fuente de demanda» en el Laboratorio, y `pnpm ops:demand`.

## Vigilancia de competidores

Cada export de Xray que se sube a un nicho queda como una foto fechada de la primera página de Amazon. Al subir el siguiente:

- Se compara el top 10 orgánico con el anterior.
- Se avisa en «Alertas» de cada producto activo del nicho cuando: entra un competidor nuevo con ≥ 5 % de los ingresos del top, alguien baja el
  precio ≥ 10 %, otro gana muchas reseñas de golpe (+30 % y al menos 100) o su BSR mejora a la mitad o menos.
- Dónde verlo: aviso en la casilla de subida, tarjeta «Vigilancia de competidores» en el Laboratorio y `pnpm ops:competitors`.
- Cuanto más a menudo se exporte el Xray (por ejemplo, cada semana), antes se detectan los movimientos.

## Inventario y caja tras el lanzamiento

La lectura semanal de ventas también lee el stock FBA de cada lanzamiento en Amazon (FBA Inventory API) y lo cruza con el ritmo real de ventas
y el plazo de reposición de la evaluación:

- Cobertura en días, fecha en que se agota, punto de pedido y último día para pedir.
- «Reponer ya» o «Riesgo de rotura» (si el lote nuevo no llegaría a tiempo aunque pidas hoy) avisan en «Alertas».
- Pedido sugerido (unidades, coste aterrizado y depósito al proveedor) en «Lo que el sistema no puede hacer por ti»: **el pago es tuyo**.
- Dónde verlo: columna «Stock» en Aprendizaje y `pnpm ops:sales`. TikTok Shop y Walmart aún no tienen lectura de stock.

## TACoS de TikTok Shop sin teclear

Con `TIKTOK_ADS_ACCESS_TOKEN` y `TIKTOK_ADS_ADVERTISER_ID` (TikTok API for Business), la lectura semanal de ventas suma el gasto de las campañas
de cada producto de TikTok Shop y lo divide entre sus ingresos liquidados: TACoS y ACOS llegan precargados en Aprendizaje, como con Amazon Ads.

- Para que el sistema sepa qué gasto es de cada producto, **pon el id del producto de TikTok Shop en el nombre de sus campañas**.
- Sin campañas con el id, o sin las claves, el TACoS de TikTok se sigue poniendo a mano. Comprueba la conexión en «Conexiones» (13 fuentes).

## Control de gasto (topes diarios)

Con un ciclo cada 30 minutos, el uso de la IA y de los scrapers crece solo. Cada día (hora de Madrid) el sistema suma lo gastado en LIVE
(tokens de la IA y resultados de scrapers) y lo compara con un tope diario:

- Topes por defecto: 2.000.000 tokens y 3000 resultados. Se cambian con `EVOLVIX_DAILY_CAP_LLM_TOKENS` y `EVOLVIX_DAILY_CAP_SCRAPER_ITEMS`.
- Euros: solo si pones los precios de tu plan (`EVOLVIX_LLM_EUR_PER_MTOK_IN`, `EVOLVIX_LLM_EUR_PER_MTOK_OUT`,
  `EVOLVIX_SCRAPER_EUR_PER_1000_ITEMS`). Con los tres, `EVOLVIX_DAILY_CAP_EUR` limita el total. El sistema no inventa precios.
- Al llegar al tope, el piloto automático deja de lanzar misiones o revisiones hasta el día siguiente; todo lo demás sigue funcionando.
- Dónde verlo: tarjeta «Gasto de hoy» en Configuración y `pnpm ops:spend`. En SANDBOX el gasto es cero.

## Usuarios con roles y registro de auditoría

Con el acceso protegido (`EVOLVIX_ACCESS_PASSWORD` + `EVOLVIX_SESSION_SECRET`), el propietario crea en **Usuarios y roles** (`/usuarios`) una
cuenta por persona: nombre, correo, rol y contraseña (≥ 12 caracteres, guardada con scrypt). Cada uno entra con su correo; la contraseña
compartida (correo vacío) sigue entrando como propietario.

| Rol | Puede |
|---|---|
| Propietario | Todo: usuarios, registro de auditoría, decisiones de producto, política, piloto automático y delegación |
| Operador | El día a día: nichos, subidas, evaluaciones, agentes, enjambre, análisis, alertas, ventas |
| Lector | Mirar; ninguna acción que cambie datos |

**Registro de auditoría** (`/auditoria`): quién hizo qué, cuándo y desde dónde, también lo denegado, las entradas y las salidas. Contraseñas y
claves aparecen como «[oculto]». Desactivar un usuario le corta el acceso en su siguiente acción.

## CEO delegado (Fase 16)

El CEO ha delegado las decisiones. En cada ciclo del piloto automático, después de que Jarvis revise los productos con los 6 agentes,
el **CEO delegado** decide lo que antes esperaba en la bandeja. Lo hace con reglas fijas y prudentes (`evolvix-delegation-2026.12.2`,
en `packages/ops/src/delegation.ts`):

| Qué | Regla |
|---|---|
| Producto | Sigue a Jarvis cuando descarta o pide datos. Aprueba solo con PASS ≥ 72, **si supera todos los filtros del Top 5 de hoy** (estrés, colchones, competencia, alertas y sesgo real) y, como mucho, 2 productos nuevos al día (los mejores primero). Si falla un filtro, «más datos» con el filtro nombrado; antes del Top 5 del día (06:00), espera. |
| Política | Acepta una calibración solo si no pierde ganadores, no deja pasar más perdedores y la AUC no empeora, **también con lanzamientos que no ha visto** (validación cruzada de 5 particiones) y si las particiones reproducen el cambio. |
| Oportunidad del enjambre | Si Jarvis dice VALIDAR y el cribado es ≥ 60/100, abre el nicho `Radar · …` para la validación de 12 puntos. |
| Resultado de lanzamiento | Confirma la lectura de ventas con el TACoS leído de Amazon Ads. Sin ese dato, espera. |

Cada decisión guarda su motivo y queda en la sala **Configuración → CEO delegado**. Las decisiones de producto se deshacen con
«Deshacer». El interruptor «Volver a decidir yo» devuelve las decisiones a la bandeja.

El sistema **no puede** pagar al proveedor, publicar el listing ni poner las claves en el servidor. Eso aparece en «Lo que el sistema
no puede hacer por ti».

```bash
pnpm ops:autopilot --delegate      # delegar (por defecto)
pnpm ops:autopilot --no-delegate   # volver a decidir tú
pnpm ops:autopilot --plan          # plan del próximo ciclo, últimas decisiones delegadas y lo aplazado
```

## Top 5 diario y marcas por sector (Fase 17)

Un cuarto departamento, **Plataforma y Resultados** (Head of Platform & Results), trabaja día y noche dentro del piloto automático:

| Agente | Qué hace |
|---|---|
| Analista Top 5 | Cada día desde las 06:00 (Madrid) pasa todo el pipeline por los 7 escenarios de estrés y elige **como mucho 5** productos que superan todos los filtros |
| Arquitecto de marcas | Agrupa los ganadores de hoy y los productos aprobados con PASS en marcas por sector y sub-nicho; los huecos se convierten en misiones del enjambre |
| Auditor de plataforma | La mejora continua de la Fase 14 (cada 15 min) |
| Vigía de competencia | La sincronización cada 6 h y la vigilancia semanal bajo estrés |

**Nadie puede garantizar el éxito de un producto.** Lo que el sistema sí garantiza es que ningún producto entra en el Top 5 sin superar
cada filtro (`evolvix-winners-2026.12`, en `packages/ops/src/winners.ts`): PASS del Gatekeeper sin knockouts ni datos que falten,
puntuación ≥ 72, aguanta ≥ 71 % del estrés, colchón de precio ≥ 12 % y de coste ≥ 20 %, competencia batible (M02 ≥ 0,5), sin Amazon Retail
ni precio por debajo, sin repetir producto y como mucho 2 por categoría. **Si no hay 5 buenos, la lista sale más corta** y dice por qué.
Cada elegido lleva su confianza (alta o media), por qué entra y sus riesgos.

**Aprende de los lanzamientos reales:** con 5 o más lanzamientos medidos, si la previsión salió optimista (por ejemplo, ROI real 36 puntos por
debajo del previsto), cada elegido debe seguir siendo rentable con ese error descontado. Una previsión prudente nunca relaja los filtros.

Una marca se propone con ≥ 2 productos fuertes del mismo sector y una media ≥ 72; si no, queda en observación. Elegir el nombre,
registrarlo (EUIPO, USPTO, OEPM), activar Brand Registry y comprar los códigos GS1 lo hace una persona.

Además, el piloto trabaja más rápido: un ciclo cada 30 min, una misión del enjambre cada 12 h y hasta 12 revisiones de Jarvis al día.

```bash
pnpm ops:winners          # Top 5 y marcas de hoy ahora (--json para el detalle)
```

Sala **Top 5 y marcas** (`/ganadores`): elegidos con su evidencia y riesgos, por qué no entran los demás, marcas, últimos 7 días y «Recalcular ahora».

## Director de Proyecto (primera inversión)

Su misión es el éxito de la primera inversión: **6.000 € en producto desde China y el PPC aparte, vendiendo en Amazon EE. UU.** El plan usa
siempre la economía de Amazon US (un candidato sin ese mercado en su evaluación no se planifica) y registra la marca en la USPTO (tasa oficial
de 350 $ por clase, la que pide Brand Registry en EE. UU.). Cada día, después del Top 5, y cuando el
propietario cambia el presupuesto:

1. elige el producto validado que mejor aguanta el caso malo (supera el Top 5, cumple el MOQ, mejor ROI conservador);
2. calcula el lote que cabe (muestras, inspección, mercancía, flete, aduana e IVA, con una reserva del 5 %);
3. fija el calendario (muestras → pedido → fabricación → tránsito → recepción → lanzamiento) y el PPC necesario (puja tope, presupuesto diario,
   reparto Auto/Broad/Exact);
4. simula la caja día a día en tres escenarios (beneficio tras PPC, ROI, fecha de recuperación, caja máxima, reposición);
5. deja un plan de acción con fechas y costes: lo marcado «CEO» (pagar, registrar, publicar) solo lo hace una persona.

```bash
pnpm ops:director                         # con el último presupuesto (por defecto 6.000 €)
pnpm ops:director --budget=6000 --ppc=2500 --sin-extras --json
```

Sala **Director de Proyecto** (`/director`). Costes de muestras, inspección y fotos son referencias hasta tener cotizaciones reales; nadie
garantiza las ventas: el plan dice qué KPI vigilar y qué hacer si no se cumplen.

**No decide solo: todo el equipo trabaja para él 24/7.** En cada ciclo del piloto automático (cada 30 min) el Director encarga primero la revisión
completa de su producto (Jarvis, los 2 Heads y los 6 agentes: en cada evaluación nueva y al menos cada 3 días) y una misión de los scouts sobre su
mercado (cada 24 h); el Top 5, el Arquitecto de marcas, el auditor y el vigía de competencia lo vigilan. Si alguien del equipo lo veta, planifica el
siguiente candidato. La sala muestra a todo el equipo (29 nodos más los especialistas por sector) con lo que hace cada uno y el botón «Poner al
equipo a trabajar ahora».

**Mesa de lanzamiento: un departamento por cada trámite.** Seis departamentos trabajan en el plan del Director y dejan sus pasos con fecha en el
plan de acción («Lo prepara: …»):

| Departamento | Agentes | Qué hace |
|---|---|---|
| Importación y Aduanas | Aranceles · Aduanas y Trámites · Compras | arancel por unidad y por lote, estrés +10/+25/+50 pp y colchón arancelario; importador de registro, agente de aduanas y fianza, ISF (marítimo), documentos y etiquetas FBA; negociación del MOQ con borrador al proveedor |
| Logística | Flete | volumen (m³) y peso del lote, peso facturable (W/M en marítimo, ÷6000 en aéreo), flete + seguro en €, aviso de contenedor completo (FCL) desde 15 m³, mercancía peligrosa o frágil, reserva con el transitario 10 días antes de zarpar |
| Calidad | Calidad | muestra AQL II 2,5/4,0 según el lote (p. ej. 1000 uds → 80, graves ≤ 5, leves ≤ 7), defectos de las reseñas 1-3★ que la muestra debe corregir (≥ 15 % de las negativas), criterios al inspector 3 días antes de la inspección |
| Marca y Legal | Marca | búsqueda del nombre, clase de Niza, solicitud en la USPTO con abogado de EE. UU. (obligatorio para solicitantes extranjeros), Brand Registry |
| Impuestos | Fiscal | sales tax (lo recauda Amazon), W-8BEN-E, convenio España–EE. UU., beneficio después del Impuesto sobre Sociedades de referencia |
| Sectores | un especialista por sector del pipeline | controles del sector y requisitos de compliance de EE. UU. (p. ej. FDA de contacto con alimentos) con su fecha |

Un bloqueo de la mesa (conflicto de marca, certificado inviable, colchón arancelario < 5 pp) veta el producto como el equipo. La mesa calcula y
fecha; lo que exige licencia lo confirma una persona con licencia (agente de aduanas, abogado de marcas, asesor fiscal).

**Jarvis responde sobre el proyecto.** En el Command Center: «¿cómo va el proyecto?», «¿cuánto vamos a ganar con los 6.000 €?», «¿qué me toca?».
Jarvis lee el último plan del Director (herramienta `project_plan`): inversión, beneficio por escenario antes y después de impuestos, condiciones,
lo que vigila la mesa y los próximos pagos o trámites del CEO con fecha. No delega en agentes ni propone decisiones.

**Control de riesgo estricto** (`evolvix-rigor-2026.12`, `rigorReview`). Antes de poner un euro, cada número del plan se empuja contra el caso malo:

- **Calidad del dato**: cada dato que mueve el dinero (tarifas, demanda, CPC, conversión, coste de fábrica, flete, arancel, reseñas, corrección con
  lanzamientos reales) sale como *medido*, *declarado*, *referencia* o *falta*, con su fuente y cómo afinarlo.
- **Qué cuesta cada imprevisto**: el plan completo se recalcula con precio −10 %, coste +15 %, flete +50 %, arancel +10 pp, ventas −30 %, CPC +30 % y
  conversión −25 %, uno a uno; el **caso pésimo** los pone todos a la vez y la **rejilla** prueba las 128 combinaciones (sin azar).
- **Bloquea** si un solo imprevisto hace perder dinero en el escenario base, si el caso pésimo pierde más del 25 % de lo invertido, si menos del 60 %
  de las combinaciones ganan o si la caja no vuelve; **avisa** desde el 10 % de pérdida, por debajo del 90 % de combinaciones, con la caja de vuelta
  después de 365 días, con el ACOS de mercado por encima del de equilibrio o con una calidad del dato menor del 70 %. Un bloqueo hace planificar el
  siguiente candidato.
- En los datos de demostración: «con avisos», beneficio entre 376 € (caso pésimo) y 4.534 € (optimista), 128 de 128 combinaciones con beneficio,
  calidad del dato 74 %; el ventilador de cuello queda bloqueado (con el precio −10 % pierde dinero).

**Tienda multi-sub-nicho** (`/director/tienda`, botón «Tienda y sub-nichos»; `storePlan`, `evolvix-store-2026.12`): el presupuesto de stock
(6.000 € por defecto) se reparte entre varios sub-nichos de un mismo nicho, bajo una sola marca y en los marketplaces que marque el propietario.
El primero recibe la importación (un envío consolidado: los fijos se reparten entre los sub-nichos); los demás se comprueban con la economía de la
evaluación. Solo entran productos con PASS, uno por sub-nicho, y solo tantos sub-nichos como aguanten todos el caso conservador sin perder dinero;
la tabla «¿Cuántos sub-nichos?» muestra lo que cuesta diversificar. Lo que no cabe espera al segundo lote y los sub-nichos que faltan van a los scouts.

**Informe del nicho con fotos** (`/director/informe`, botón «Informe del nicho»; `nicheDossier`, `evolvix-dossier-2026.12`), imprimible o en PDF:
el producto y sus fotos (estudio de mercado de su ASIN), **por qué este nicho** (las 12 métricas a favor, a vigilar o en contra, con su
explicación), el mercado en números (facturación de la primera página, banda de precio, cuota del top 3, recién llegados, búsquedas y CPC), la
competencia con **sus fotos** (catálogo de SP-API: una que no llega se queda vacía, nunca una foto de archivo), el hueco que dejan las reseñas, los
números del plan y el control de riesgo, las **marcas y sub-nichos** del Arquitecto de marcas, por qué no los otros, riesgos y fuentes.

## El Cerebro: piensa y manda (2026-12-12)

`/cerebro` · `pnpm ops:brain [--json]`. Una sola meta: **que la primera inversión sea rentable** (ROI tras PPC ≥ 30 % en el
escenario base, sin pérdidas en el conservador, caja de vuelta en ≤ 240 días, riesgo bajo control).

- **Cada ciclo del piloto (30 min)** percibe la empresa en 8 resultados clave ponderados (producto listo 20, beneficio 18, caso malo 15,
  riesgo 15, calidad del dato 10, cotizaciones 10, reserva de candidatos 7, reseñas 5), encuentra el **cuello de botella**
  (peso × lo que falta), **recuerda** qué órdenes mejoraron después su objetivo, **decide** y **ordena** al piloto: misión de los scouts,
  revisión del equipo, minería de reseñas, re-evaluación, recalcular el Top 5 y el plan, contacto con fábricas. Lo que ninguna API hace
  (pagar, firmar, un dato con licencia) lo pide a una persona.
- **Aprende**: tasa de acierto por tipo de orden con contracción (empieza en 50 %); ordena primero lo que funciona. Topes: 4 órdenes por
  ciclo, una misión cada 6 h, un replan cada 6 h.
- Reglas fijas y aprendizaje medido (`evolvix-brain-2026.12`), no el LLM; nunca paga, compra ni publica. Cada ciclo queda en `BrainCycle`.

## Contacto con proveedores y empresa en movimiento (2026-12-12)

- **Agente de Contacto con Proveedores** (`/proveedores`): cada ciclo del piloto elige las fábricas de Alibaba y 1688 que el radar encontró para el
  producto del Director y el Top 5, les pide cotización (inglés, con el lote, las medidas, la marca blanca, las mejoras y los certificados), hace el
  seguimiento a los 3 días y lee las respuestas: un precio con su unidad se convierte en cotización del producto. Muestras rápidas por AliExpress.
  Nunca paga, pide ni firma.
- Envío: `EVOLVIX_OUTREACH_WEBHOOK_URL` (LIVE; tu correo o automatización, porque Alibaba y AliExpress no tienen API de mensajes para compradores).
  Respuestas: `POST /api/proveedores/respuesta` con `Authorization: Bearer $EVOLVIX_OUTREACH_INBOUND_TOKEN` y `{ "threadId", "text" }`, o pegadas en la sala.
- **Centro de mando en movimiento**: red de la empresa con datos fluyendo, contadores animados, teletipo y lo que la empresa hizo sola en 24 h.

## Centro de mando en vivo y estudio creativo (2026-12-12)

- **Diseño claro de Evolvix** (por defecto): paneles blancos con sombra suave, acento turquesa con contraste AA para el texto, marca propia,
  barra lateral por secciones con la sala activa resaltada, barra superior con el estado y el reloj de Madrid y saludo personal. Paleta de
  gráficos validada para el fondo blanco (turquesa, ámbar y violeta; contraste y daltonismo comprobados). El War Room oscuro sigue disponible
  con `data-theme="dark"` (su paleta validada para `#0f1d2e`).
- **Centro de mando en vivo** (`/`): `GET /api/live` (SSE) empuja cada 4 s una foto exacta de las tablas (`liveBoard`, puro, política
  `evolvix-live-2026.12`):
  - KPI con curvas: productos y evaluaciones por día, ejecuciones de agentes por hora y su tasa de éxito, tokens, alertas y la primera inversión;
  - barras de la actividad del enjambre cada 5 min (2 h) y flujo de actividad en directo (enjambre, agentes, alertas, piloto y decisiones);
  - radar de los agentes que trabajan en ese instante y estado de la plataforma (worker, piloto, CEO delegado, Top 5).
- **Estudio creativo** (`/director/estudio`, `creativeStudio`, puro, `evolvix-studio-2026.12`): dos departamentos nuevos reportan al Director.
  - **Director de Marketing**: Estratega de marca, Copywriter y Agente de creadores y UGC. Prepara:
    - el posicionamiento sobre los defectos de la competencia que la fábrica corrige;
    - el listing en inglés con las keywords por volumen, dentro de los límites de Amazon;
    - cupón, Vine, TikTok y KPI con «qué hacer si no».
  - **Director de Diseño**: Diseñador de marca, de listing y de packaging. Prepara:
    - la paleta del sector, la tipografía y los briefs del logo y del nombre;
    - 7 imágenes con las medidas reales y las normas de la principal, el A+ y el vídeo de 30 s;
    - una caja con marcado de origen y la FNSKU.
  - Calendario creativo con fechas atadas al plan.
  - Ningún claim de certificado sin el certificado. Las fotos, el logo, el nombre y la publicación los hace una persona.
- El organigrama pasa a 41 puestos.

## En AWS (Lightsail y RDS)

`deploy/aws/README.md`: el mismo paquete y el mismo instalador en un servidor **Lightsail** (Ubuntu 24.04, 4 GB) con instantáneas automáticas y,
cuando haya dinero real en juego, la base de datos en **RDS PostgreSQL 16** con `sudo bash deploy/aws/migrar-a-rds.sh`: comprueba RDS (versión,
pgvector, vacía), copia los datos con la web parada, compara las filas, cambia `DATABASE_URL` (TLS) y, si la aplicación no arranca contra RDS,
vuelve sola a la base de datos de Docker. La copia diaria (`deploy/hostalia/copia.sh`) sigue funcionando contra RDS.

## Puesta en marcha en un servidor (Fase 12)

Necesitas un servidor Linux con Docker (2 vCPU y 4 GB bastan para empezar) y, para HTTPS, un dominio apuntando a él.

**Hostalia (VPS/Cloud con Ubuntu o Debian):** sigue [`deploy/hostalia/README.md`](deploy/hostalia/README.md). `bash deploy/hostalia/instalar.sh --dominio <dominio>`
instala Docker y el cortafuegos, genera las contraseñas en el servidor, arranca todo con HTTPS y programa la copia diaria; `actualizar.sh`
y `copia.sh` cubren el mantenimiento. Lo que sigue es el procedimiento manual equivalente.

1. **Variables (en el servidor, nunca en git ni en el chat).**
   - `cp .env.production.example .env.production` y rellena: `EVOLVIX_MODE=LIVE`, la contraseña de acceso
     (`EVOLVIX_ACCESS_PASSWORD`, ≥ 12 caracteres), el secreto de sesión (`EVOLVIX_SESSION_SECRET`, `openssl rand -base64 48`),
     `EVOLVIX_PUBLIC_URL`, la IA de OpenAI (`OPENAI_API_KEY`, `EVOLVIX_LLM_MODEL`; o `deploy/hostalia/ia.sh`) y las claves de las fuentes que actives.
   - En un archivo `.env` junto a `docker-compose.prod.yml`: `POSTGRES_PASSWORD` (la misma que en `DATABASE_URL`) y
     `EVOLVIX_DOMAIN`.
2. **Arranque.** `docker compose -f docker-compose.prod.yml --profile https up -d --build`.
   Construye la imagen, aplica las migraciones, carga solo lo esencial (organigrama y criterios de Jarvis, sin datos de demostración)
   y arranca la web, el worker y Caddy con certificado automático.
3. **Comprueba el servidor.** `docker compose -f docker-compose.prod.yml run --rm tools pnpm ops:preflight`, o la sala
   **Puesta en marcha**. Sin contraseña en LIVE la web responde «Acceso sin configurar» y no muestra nada.
4. **Sigue la ruta de la sala Puesta en marcha.** Son 9 pasos y cada uno se marca solo cuando ocurre:
   - claves básicas;
   - «Comprobar arranque» en **Conexiones**;
   - primer nicho real con su Xray;
   - evaluación de 12 puntos;
   - agentes o Jarvis;
   - tu decisión;
   - lanzamiento en seguimiento;
   - primer resultado real.
5. **Si alguna fuente sale «difiere»:**
   1. Ejecuta `mkdir -p captures && sudo chown 1000:1000 captures`.
   2. Ejecuta `docker compose -f docker-compose.prod.yml run --rm tools pnpm ops:readiness --record`.
   3. Revisa la carpeta `captures/<instante>/` y compártela para ajustar el mapeo.

Para probarlo en SANDBOX en el mismo servidor, pon `EVOLVIX_MODE=SANDBOX` y ejecuta
`docker compose -f docker-compose.prod.yml run --rm tools pnpm db:seed --demo`.
Sirve como demostración, pero no la uses después para LIVE: los lanzamientos de demostración se mezclarían en la calibración.

## Uso del Gatekeeper como librería

```ts
import { evaluateCandidate } from "@evolvix/gatekeeper";

const result = evaluateCandidate(candidateInput, { evaluatedAt: new Date() });
result.verdict;        // "PASS" | "REVIEW" | "REJECT"
result.totalScore;     // 0–100
result.unitEconomics;  // P&L por unidad en cada marketplace
result.inputHash;      // SHA-256 para auditoría / reproducibilidad
```

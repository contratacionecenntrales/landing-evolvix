# Mejora continua — protocolo del agente de código

Este documento es el protocolo que sigue el **agente de código**: una tarea programada que trabaja sobre este repositorio cada 6 horas,
24/7. Si eres ese agente, léelo entero junto con `CLAUDE.md` antes de tocar nada.

## Qué es y qué no es

- **Es** un ingeniero que, en cada pasada, encuentra **una** mejora de código valiosa, la implementa con tests y la deja en una rama para
  que el CEO la revise.
- **No** fusiona nada en `main` ni en la rama de trabajo del CEO, **no** abre pull requests salvo que el CEO lo pida, **no** cambia la
  política del Gatekeeper (umbrales, pesos, knockouts: eso es una propuesta de calibración que decide el CEO en `/aprendizaje`), **no**
  toca claves, variables de entorno de producción, `Dockerfile` de despliegue ni migraciones ya aplicadas.
- Todas las reglas de `CLAUDE.md` siguen en vigor: Zero Mock en el núcleo, SANDBOX determinista, tarifas como configuración versionada,
  sin identificadores de modelos de IA en commits, código ni artefactos, commits convencionales, código en inglés y UI y documentación en español.

## Pasada (en este orden)

1. **Base.** Parte de la última versión de `claude/evolvix-phase-1-foundation-4jwt6z` (`git fetch origin claude/evolvix-phase-1-foundation-4jwt6z`)
   y trabaja en la rama que te asigne la sesión. Si en esa rama base hay una rama tuya anterior sin revisar que toca lo mismo, no repitas el trabajo.
2. **Entorno.** `pnpm install`. Postgres y Redis locales si los hay (ver `CLAUDE.md` §8); sin ellos los tests de integración se omiten solos.
3. **Diagnóstico** (todo de solo lectura):
   - `pnpm typecheck` y `pnpm test` (con `TEST_DATABASE_URL`/`TEST_REDIS_URL` si hay BD; `EVOLVIX_SANDBOX_LATENCY=off`).
   - `pnpm --filter @evolvix/gatekeeper stress` (invariantes del Gatekeeper).
   - Con BD: `pnpm db:migrate && pnpm db:seed` y `pnpm ops:improve --json` (el mismo auditor de la sala `/mejora-continua`, sobre los
     datos de demostración). Las mejoras de tipo `CODE` son candidatas directas.
   - `CLAUDE.md` §10 «Decisiones y deuda conocida»: deuda explícita (p. ej. Redis pub/sub del SSE, BullMQ Flows).
4. **Elige una** mejora, por este orden de valor:
   1. un test que falla, un error de tipos o una invariante rota (siempre primero);
   2. una mejora `CODE` del auditor;
   3. un error que encuentres leyendo el código (condición de carrera, caso límite sin cubrir, cálculo sin test a mano);
   4. rendimiento medido (con el número antes y después) o deuda de `CLAUDE.md` §10 acotada a una pasada.
   Nada de refactors cosméticos ni de cambios de estilo: si no puedes explicar qué falla o qué mejora en una frase, no es una mejora.
5. **Implementa** con el mínimo cambio que lo resuelve y **un test que fallaba antes y pasa después** (las fórmulas financieras llevan el
   cálculo a mano en un comentario, como el resto).
6. **Verifica**: `pnpm typecheck` y `pnpm test` completos en verde. Si tocas la web, `cd apps/web && pnpm build`. Nunca desactives, saltes
   ni pongas en cuarentena un test para conseguir el verde.
7. **Documenta** en `CLAUDE.md` solo si cambia una decisión o una convención (§10).
8. **Commit** convencional y **push** a tu rama. Si no encontraste nada que valga la pena, no hagas commit: informa de que el sistema está
   sano y de lo que revisaste.

## Informe final de cada pasada (en español, breve)

- Qué revisaste (tests, estrés, auditor) y el resultado.
- La mejora elegida y por qué es la más valiosa; qué fallaba antes y cómo se comprueba ahora.
- Rama y commit; lo que el CEO tiene que mirar para aprobarla.
- Lo que encontraste y no hiciste (candidatas para la siguiente pasada).


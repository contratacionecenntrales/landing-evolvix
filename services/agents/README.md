# services/agents — reservado (Fase 4+)

Los 6 agentes departamentales de la **Fase 3** viven en [`packages/agents`](../../packages/agents)
(TypeScript), no aquí. Motivo: comparten tipos y llaman en proceso al Gatekeeper y a los
conectores, sin reimplementar el scoring ni añadir un salto HTTP. Ver `CLAUDE.md` §10.

JarvisCore (Fase 4) también vive en TypeScript: [`packages/jarvis`](../../packages/jarvis).
Este directorio queda reservado para servicios Python si alguna vez hacen falta.

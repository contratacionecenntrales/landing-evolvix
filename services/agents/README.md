# services/agents — reservado (Fase 4+)

Los 6 agentes departamentales de la **Fase 3** viven en [`packages/agents`](../../packages/agents)
(TypeScript), no aquí. Motivo: comparten tipos y llaman en proceso al Gatekeeper y a los
conectores, sin reimplementar el scoring ni añadir un salto HTTP. Ver `CLAUDE.md` §10.

Este directorio queda reservado para servicios Python si la Fase 4 (JarvisCore, streaming)
o la Fase 5 los necesitan.

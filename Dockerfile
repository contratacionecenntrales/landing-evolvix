# Evolvix Commerce OS · una imagen para la web, el worker y las tareas (migraciones, CLI).
#   docker compose -f docker-compose.prod.yml up -d --build
# Imagen Debian completa (trae OpenSSL, que necesita el motor de Prisma).
# Detrás de un proxy con su propia CA: docker build --secret id=extra_ca,src=<ca.crt> …
FROM node:22-bookworm AS base
ENV NEXT_TELEMETRY_DISABLED=1 COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
WORKDIR /app

FROM base AS build
COPY . .
RUN --mount=type=secret,id=extra_ca,required=false \
  if [ -s /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; \
  pnpm install --frozen-lockfile && pnpm db:generate && pnpm build

FROM base AS runtime
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app /app
USER node
# pnpm queda descargado para el usuario sin privilegios: arrancar no necesita red
RUN --mount=type=secret,id=extra_ca,required=false,uid=1000 \
  if [ -s /run/secrets/extra_ca ]; then export NODE_EXTRA_CA_CERTS=/run/secrets/extra_ca; fi; pnpm --version
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=40s CMD node -e "fetch('http://127.0.0.1:3000/acceso',{redirect:'manual'}).then(r=>process.exit(r.status<500?0:1)).catch(()=>process.exit(1))"
CMD ["pnpm", "--filter", "@evolvix/web", "start"]

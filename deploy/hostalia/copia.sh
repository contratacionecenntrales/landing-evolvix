#!/usr/bin/env bash
# Evolvix Commerce OS · copia de seguridad de la base de datos (pg_dump comprimido) en backups/, se guardan 14 días.
#   bash deploy/hostalia/copia.sh
# Restaurar (sustituye TODOS los datos actuales; para web y worker antes):
#   docker compose -f docker-compose.prod.yml stop web worker
#   gunzip -c backups/evolvix-AAAAMMDD-HHMMSS.sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres psql -U evolvix -d evolvix
#   docker compose -f docker-compose.prod.yml start web worker
# Con la base de datos fuera de Docker (AWS RDS…), la copia se hace contra DATABASE_URL con un cliente de Postgres 16 en un
# contenedor de un solo uso; para restaurar: gunzip -c … | psql "<URL de la base de datos>" (ver deploy/aws/README.md).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
# shellcheck source=deploy/hostalia/db.sh
. "$ROOT/deploy/hostalia/db.sh"
KEEP_DAYS=14
mkdir -p backups
chmod 700 backups
out="backups/evolvix-$(date -u +%Y%m%d-%H%M%S).sql.gz"
if db_is_external; then
  where="externa ($(db_host "$(env_value DATABASE_URL)"))"
  pg_external "$(env_value DATABASE_URL)" pg_dump --clean --if-exists --no-owner --no-privileges | gzip -9 > "$out.tmp"
else
  where="Docker (postgres)"
  docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U evolvix -d evolvix --clean --if-exists --no-owner | gzip -9 > "$out.tmp"
fi
# Una copia sin tablas no vale: pg_dump puede terminar sin error y no haber leído nada.
if ! gunzip -c "$out.tmp" | grep 'CREATE TABLE' >/dev/null; then
  rm -f "$out.tmp"; echo "La copia de la base de datos $where salió vacía o incompleta: revisa que esté arrancada y accesible." >&2; exit 1
fi
mv "$out.tmp" "$out"
chmod 600 "$out"
find backups -name 'evolvix-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
echo "Copia de la base de datos $where: $out ($(du -h "$out" | cut -f1))"

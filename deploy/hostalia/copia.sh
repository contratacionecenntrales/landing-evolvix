#!/usr/bin/env bash
# Evolvix Commerce OS · copia de seguridad de la base de datos (pg_dump comprimido) en backups/, se guardan 14 días.
#   bash deploy/hostalia/copia.sh
# Restaurar (sustituye TODOS los datos actuales; para web y worker antes):
#   docker compose -f docker-compose.prod.yml stop web worker
#   gunzip -c backups/evolvix-AAAAMMDD-HHMMSS.sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres psql -U evolvix -d evolvix
#   docker compose -f docker-compose.prod.yml start web worker
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
KEEP_DAYS=14
mkdir -p backups
chmod 700 backups
out="backups/evolvix-$(date -u +%Y%m%d-%H%M%S).sql.gz"
docker compose -f docker-compose.prod.yml exec -T postgres pg_dump -U evolvix -d evolvix --clean --if-exists --no-owner | gzip -9 > "$out.tmp"
[[ -s "$out.tmp" ]] || { rm -f "$out.tmp"; echo "La copia salió vacía: revisa que postgres esté arrancado." >&2; exit 1; }
mv "$out.tmp" "$out"
chmod 600 "$out"
find backups -name 'evolvix-*.sql.gz' -mtime +"$KEEP_DAYS" -delete
echo "Copia: $out ($(du -h "$out" | cut -f1))"

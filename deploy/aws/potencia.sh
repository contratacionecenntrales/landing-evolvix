#!/usr/bin/env bash
# Evolvix Commerce OS · usar toda la potencia del servidor (AWS EC2/Lightsail o cualquier Ubuntu/Debian).
#   sudo bash deploy/aws/potencia.sh            # detecta vCPU y memoria, calcula y aplica
#   sudo bash deploy/aws/potencia.sh --ver      # solo enseña el plan, no cambia nada
#   sudo bash deploy/aws/potencia.sh --cpus=16 --mem=65536   # forzar la máquina (MB)
#
# Calcula con `pnpm ops:capacity` (puro, determinista) cuántas copias de la web arrancar, cuántos trabajos hace el worker a
# la vez por cola, la memoria de Node, el pool de conexiones de cada proceso, el ajuste de Postgres (si no es RDS) y el tope de
# Redis; lo escribe en .env (Compose) y .env.production (aplicación, 600) y reinicia. Se puede repetir: tras cambiar el tamaño de
# la instancia, vuelve a ejecutarlo. Nunca toca claves ni sube los topes diarios de gasto de IA y scrapers.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
# shellcheck source=deploy/hostalia/db.sh
. "$ROOT/deploy/hostalia/db.sh"
[[ -f .env.production ]] || { echo "Falta .env.production: instala primero con deploy/hostalia/instalar.sh." >&2; exit 1; }
VER=0; CPUS="$(nproc)"; MEM="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
for a in "$@"; do
  case "$a" in
    --ver) VER=1 ;;
    --cpus=*) CPUS="${a#*=}" ;;
    --mem=*) MEM="${a#*=}" ;;
    *) echo "Opción desconocida: $a" >&2; exit 1 ;;
  esac
done
[[ $VER -eq 1 || $EUID -eq 0 ]] || { echo "Ejecuta como root: sudo bash $0" >&2; exit 1; }
MANAGED=(); db_is_external && MANAGED=(--managed-db)
profiles=()
grep -qE '^EVOLVIX_DOMAIN=.+' .env 2>/dev/null && profiles=(--profile https)
compose() { docker compose -f docker-compose.prod.yml "${profiles[@]}" "$@"; }

echo "▸ Plan de capacidad para ${CPUS} vCPU y ${MEM} MB"
compose run --rm -T --no-deps tools pnpm -s ops:capacity --cpus="$CPUS" --mem="$MEM" "${MANAGED[@]}" | sed 's/^/  /'
[[ $VER -eq 1 ]] && exit 0

# set KEY=VALUE in a file without echoing values to the terminal; .env.production stays 600
put() {
  local file="$1" key="$2" value="$3" tmp
  touch "$file"
  tmp="$(mktemp "$ROOT/.tmp.XXXXXX")"
  chmod --reference="$file" "$tmp" 2>/dev/null || chmod 600 "$tmp"
  grep -vE "^${key}=" "$file" > "$tmp" || true
  printf '%s=%s\n' "$key" "$value" >> "$tmp"
  mv "$tmp" "$file"
}
lines="$(compose run --rm -T --no-deps tools pnpm -s ops:capacity --cpus="$CPUS" --mem="$MEM" "${MANAGED[@]}" --env)"
n=0
while read -r target kv; do
  [[ "$kv" =~ ^[A-Z0-9_]+=[^[:space:]]+$ ]] || continue
  case "$target" in
    compose) put .env "${kv%%=*}" "${kv#*=}" ;;
    app) put .env.production "${kv%%=*}" "${kv#*=}" ;;
    *) continue ;;
  esac
  n=$((n + 1))
done <<< "$lines"
chmod 600 .env.production
echo "▸ ${n} valores escritos en .env y .env.production"

echo "▸ Reiniciando con la nueva capacidad"
compose up -d --remove-orphans
for _ in $(seq 1 60); do
  healthy="$(compose ps --format '{{.Service}} {{.Health}}' 2>/dev/null | awk '$1=="web" && $2=="healthy"' | wc -l)"
  want="$(grep -E '^EVOLVIX_WEB_REPLICAS=' .env | cut -d= -f2)"
  [[ "$healthy" -ge "${want:-1}" ]] && break
  sleep 5
done
compose ps
echo "✓ Listo: ${healthy:-0} copias de la web sanas. Repite este script si cambias el tamaño de la instancia."

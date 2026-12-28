#!/usr/bin/env bash
# Evolvix Commerce OS · pasar la base de datos de Docker a AWS RDS (PostgreSQL 16) sin perder nada.
#   sudo bash deploy/aws/migrar-a-rds.sh
#
# Pide el punto de enlace de RDS, la base de datos, el usuario y la contraseña (esta SIN mostrarla), y:
#  1. comprueba que se llega a RDS, que ofrece pgvector y que la base de datos de destino está vacía;
#  2. para la web y el worker, hace una copia de seguridad local y copia todos los datos a RDS;
#  3. compara el número de filas de las tablas principales en origen y destino;
#  4. guarda la nueva DATABASE_URL en .env.production (600) y arranca; las migraciones ven que no falta ninguna.
# La base de datos de Docker NO se borra: queda como respaldo y para volver atrás (ver deploy/aws/README.md).
# La contraseña nunca pasa por la línea de comandos de otro proceso ni por los logs.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
# shellcheck source=deploy/hostalia/db.sh
. "$ROOT/deploy/hostalia/db.sh"
[[ $EUID -eq 0 ]] || { echo "Ejecuta como root: sudo bash $0" >&2; exit 1; }
[[ -f .env.production ]] || { echo "Falta .env.production: instala primero con deploy/hostalia/instalar.sh." >&2; exit 1; }
if db_is_external; then
  echo "DATABASE_URL ya apunta a una base de datos externa ($(db_host "$(env_value DATABASE_URL)")): no hay nada que migrar." >&2; exit 1
fi
profiles=()
grep -qE '^EVOLVIX_DOMAIN=.+' .env 2>/dev/null && profiles=(--profile https)
compose() { docker compose -f docker-compose.prod.yml "${profiles[@]}" "$@"; }
put() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp "$ROOT/.env.production.XXXXXX")"
  chmod 600 "$tmp"
  grep -vE "^${key}=" .env.production > "$tmp" || true
  printf '%s=%s\n' "$key" "$value" >> "$tmp"
  mv "$tmp" .env.production
}

echo "▸ Base de datos de destino en AWS RDS (consola de RDS → tu base de datos → «Conectividad y seguridad»)"
read -r -p "  Punto de enlace (p. ej. evolvix.abc123.us-east-1.rds.amazonaws.com): " host
[[ "$host" =~ ^[a-z0-9.-]+$ ]] || { echo "  Punto de enlace no válido." >&2; exit 1; }
read -r -p "  Puerto [5432]: " port; port="${port:-5432}"
[[ "$port" =~ ^[0-9]+$ ]] || { echo "  Puerto no válido." >&2; exit 1; }
read -r -p "  Base de datos [evolvix]: " name; name="${name:-evolvix}"
[[ "$name" =~ ^[A-Za-z0-9_]+$ ]] || { echo "  Nombre de base de datos no válido." >&2; exit 1; }
read -r -p "  Usuario [evolvix]: " user; user="${user:-evolvix}"
[[ "$user" =~ ^[A-Za-z0-9_]+$ ]] || { echo "  Usuario no válido." >&2; exit 1; }
read -r -s -p "  Contraseña (no se mostrará): " pass; echo
[[ -n "$pass" ]] || { echo "  Falta la contraseña." >&2; exit 1; }
# sslmode=require: RDS exige TLS por defecto (rds.force_ssl); connection_limit evita agotar las conexiones de una instancia pequeña.
url="postgresql://${user}:$(urlencode "$pass")@${host}:${port}/${name}?sslmode=require&connection_limit=10"
unset pass

echo "▸ Comprobando RDS"
q() { pg_external "$url" psql -v ON_ERROR_STOP=1 -tAqc "\"$1\""; }
version="$(q 'SHOW server_version_num')" || { echo "  No se llega a RDS. Revisa el grupo de seguridad (puerto $port desde este servidor), el emparejamiento de VPC de Lightsail, el usuario y la contraseña." >&2; exit 1; }
(( version >= 150000 )) || { echo "  RDS tiene PostgreSQL $version: hace falta 15 o superior (recomendado 16)." >&2; exit 1; }
(( version < 170000 )) || echo "  Aviso: RDS tiene PostgreSQL 17 o superior; las copias usan pg_dump 16. Usa PG_CLIENT_IMAGE=pgvector/pgvector:pg17 al ejecutar los scripts."
[[ "$(q "SELECT count(*) FROM pg_available_extensions WHERE name = 'vector'")" == 1 ]] || { echo "  Esta base de datos no ofrece pgvector (memoria de Jarvis). Usa RDS PostgreSQL 15.2 o superior." >&2; exit 1; }
tables="$(q "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'")"
[[ "$tables" == 0 ]] || { echo "  La base de datos $name de RDS no está vacía ($tables tablas). Por seguridad no se toca: usa una base de datos nueva." >&2; exit 1; }
q 'CREATE EXTENSION IF NOT EXISTS vector' >/dev/null
echo "  PostgreSQL $(( version / 10000 )).$(( version % 10000 )), pgvector disponible, base de datos vacía."

echo "▸ Parando la web y el worker (nadie escribe durante la copia)"
compose stop web worker
trap 'echo "  Algo falló: la web sigue con la base de datos de Docker. Arrancándola de nuevo…" >&2; compose start web worker >/dev/null 2>&1 || true' ERR

echo "▸ Copia de seguridad local antes de migrar"
"$ROOT/deploy/hostalia/copia.sh"

echo "▸ Copiando todos los datos a RDS"
compose exec -T postgres pg_dump -U evolvix -d evolvix --no-owner --no-privileges --no-comments \
  | pg_external "$url" psql -v ON_ERROR_STOP=1 -q >/dev/null

echo "▸ Comparando filas (origen → destino)"
ok=1
for table in _prisma_migrations Product GatekeeperEvaluation DataImport ImportRow AgentRun Decision MemoryEntry AuditEvent User; do
  sql="SELECT count(*) FROM \\\"$table\\\""
  src="$(compose exec -T postgres psql -U evolvix -d evolvix -tAqc "SELECT count(*) FROM \"$table\"")"
  dst="$(pg_external "$url" psql -v ON_ERROR_STOP=1 -tAqc "\"$sql\"")"
  printf '  %-22s %8s → %-8s %s\n' "$table" "$src" "$dst" "$([[ "$src" == "$dst" ]] && echo ✓ || echo ✗)"
  [[ "$src" == "$dst" ]] || ok=0
done
if [[ "$ok" != 1 ]]; then
  echo "  Las filas no coinciden: no se cambia nada. La web sigue con la base de datos de Docker." >&2
  compose start web worker; trap - ERR; exit 1
fi

echo "▸ La aplicación pasa a usar RDS"
docker_url="$(env_value DATABASE_URL)"
put DATABASE_URL_DOCKER_ANTERIOR "$docker_url"
put DATABASE_URL "$url"
chmod 600 .env.production
unset url
trap - ERR
# Si la aplicación no arranca contra RDS (red, TLS, permisos), se vuelve sola a la base de datos de Docker, que sigue intacta.
if ! compose up -d --remove-orphans || ! compose run --rm --no-deps tools pnpm --filter @evolvix/db exec prisma migrate status >/dev/null; then
  echo "  La aplicación no arranca contra RDS: se vuelve a la base de datos de Docker (nada se ha perdido)." >&2
  compose logs --tail 15 migrate >&2 || true
  put DATABASE_URL "$docker_url"
  chmod 600 .env.production
  compose up -d --remove-orphans || true
  echo "  Revisa desde este servidor el acceso a RDS (grupo de seguridad, emparejamiento de VPC) y repite con una base de datos vacía." >&2
  exit 1
fi
compose run --rm tools pnpm ops:preflight || true
echo
echo "  Listo: Evolvix usa AWS RDS. La base de datos de Docker sigue intacta como respaldo (no recibe datos nuevos)."
echo "  Copias: RDS hace las suyas (actívalas con 7 días o más) y deploy/hostalia/copia.sh sigue haciendo la diaria contra RDS."
echo "  Volver atrás: deploy/aws/README.md → «Volver a la base de datos de Docker»."

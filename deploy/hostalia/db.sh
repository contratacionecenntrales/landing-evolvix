# shellcheck shell=bash
# Evolvix Commerce OS · funciones de base de datos para los scripts del servidor (se carga con «source», no se ejecuta).
# Sirven igual con la base de datos dentro de Docker (servicio «postgres») y con una externa (AWS RDS u otro Postgres gestionado).

# Valor de una variable de .env.production (la última línea manda, como en Docker Compose).
env_value() { grep -E "^$1=" "${2:-.env.production}" 2>/dev/null | tail -1 | cut -d= -f2-; }

# Host de una URL postgresql://usuario:contraseña@host:puerto/base?…
db_host() { local rest="${1#*://}"; rest="${rest##*@}"; rest="${rest%%/*}"; rest="${rest%%\?*}"; printf '%s' "${rest%%:*}"; }

# ¿DATABASE_URL apunta a una base de datos fuera de Docker?
db_is_external() { local h; h="$(db_host "$(env_value DATABASE_URL)")"; [[ -n "$h" && "$h" != "postgres" ]]; }

# Las URL de Prisma admiten parámetros propios (schema, connection_limit, pool_timeout…) que psql y pg_dump rechazan:
# se quitan y se conserva el resto (sslmode…).
libpq_url() {
  local url="$1" base query out="" part
  local -a parts
  base="${url%%\?*}"
  [[ "$url" == *\?* ]] || { printf '%s' "$url"; return; }
  query="${url#*\?}"
  IFS='&' read -r -a parts <<< "$query"
  for part in "${parts[@]}"; do
    case "$part" in ""|schema=*|connection_limit=*|pool_timeout=*|pgbouncer=*|statement_cache_size=*|socket_timeout=*) continue ;; esac
    out="${out:+$out&}$part"
  done
  printf '%s%s' "$base" "${out:+?$out}"
}

# Codifica un texto para la URL (contraseñas con @, :, /, # …).
urlencode() {
  local LC_ALL=C s="$1" i c out=""   # byte a byte: «ñ» → %C3%B1 (UTF-8)
  for (( i = 0; i < ${#s}; i++ )); do
    c="${s:i:1}"
    case "$c" in [a-zA-Z0-9._~-]) out+="$c" ;; *) printf -v c '%%%02X' "'$c"; out+="$c" ;; esac
  done
  printf '%s' "$out"
}

# Ejecuta un cliente de Postgres 16 (psql, pg_dump) contra una base de datos externa. La URL viaja en una variable de
# entorno del contenedor, nunca en la línea de comandos (no aparece en «ps» ni en el historial).
PG_CLIENT_IMAGE="${PG_CLIENT_IMAGE:-pgvector/pgvector:pg16}"
pg_external() {
  local url="$1"; shift
  EVX_PGURL="$(libpq_url "$url")" docker run --rm -i -e EVX_PGURL "$PG_CLIENT_IMAGE" sh -c "$* \"\$EVX_PGURL\""
}

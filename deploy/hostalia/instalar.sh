#!/usr/bin/env bash
# Evolvix Commerce OS · instalación en un VPS de Hostalia (Ubuntu 22.04/24.04 o Debian 12, sin panel, como root).
#
#   sudo bash deploy/hostalia/instalar.sh --dominio os.tu-dominio.com [--modo LIVE|SANDBOX] [--solo-config]
#
# Se ejecuta DENTRO del repositorio ya clonado (ver deploy/hostalia/README.md). Es idempotente: se puede repetir.
#  1. Docker (repositorio oficial), cortafuegos (SSH, 80, 443), swap si hay poca memoria.
#  2. Genera en el servidor .env y .env.production con contraseñas aleatorias (nunca salen de aquí; si ya existen, no se tocan).
#  3. Construye y arranca Postgres, Redis, migraciones, web, worker y Caddy (HTTPS automático) y comprueba el servidor.
#  4. Copia de seguridad diaria de la base de datos (03:17, 14 días).
# Las claves de las fuentes se añaden después en el servidor: la IA de OpenAI con deploy/hostalia/ia.sh (pide la clave sin
# mostrarla) y el resto (SP-API…) a mano en .env.production. Este script no las pide ni las ve.
set -euo pipefail

DOMAIN=""
MODE="LIVE"
ONLY_CONFIG=0
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dominio) DOMAIN="${2:-}"; shift 2 ;;
    --modo) MODE="${2:-}"; shift 2 ;;
    --solo-config) ONLY_CONFIG=1; shift ;;
    -h|--help) sed -n '2,13p' "$0"; exit 0 ;;
    *) echo "Opción desconocida: $1 (usa --help)" >&2; exit 2 ;;
  esac
done
[[ "$MODE" == "LIVE" || "$MODE" == "SANDBOX" ]] || { echo "--modo debe ser LIVE o SANDBOX" >&2; exit 2; }
if [[ -n "$DOMAIN" && ! "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]]; then
  echo "Dominio no válido: $DOMAIN (ejemplo: os.evolvixglobal.com, en minúsculas)" >&2; exit 2
fi

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
[[ -f docker-compose.prod.yml && -f .env.production.example ]] || { echo "Ejecuta el script desde el repositorio de Evolvix." >&2; exit 1; }

say() { printf '\n\033[1m▸ %s\033[0m\n' "$*"; }
rand_hex() { openssl rand -hex "$1"; }
rand_password() { openssl rand -base64 24 | tr -d '/+=\n' | cut -c1-24; }

# KEY=VALUE in a dotenv file: replace the line if it exists, append otherwise (values here never contain «|»)
set_var() {
  local file="$1" key="$2" value="$3"
  if grep -qE "^${key}=" "$file"; then sed -i "s|^${key}=.*|${key}=${value}|" "$file"; else printf '%s=%s\n' "$key" "$value" >> "$file"; fi
}

write_config() {
  say "Configuración del servidor"
  local created_password=""
  if [[ ! -f .env.production ]]; then
    local pg; pg="$(rand_hex 24)"
    cp .env.production.example .env.production
    set_var .env.production EVOLVIX_MODE "$MODE"
    set_var .env.production DATABASE_URL "postgresql://evolvix:${pg}@postgres:5432/evolvix"
    created_password="$(rand_password)"
    set_var .env.production EVOLVIX_ACCESS_PASSWORD "$created_password"
    set_var .env.production EVOLVIX_SESSION_SECRET "$(rand_hex 48)"
    set_var .env.production EVOLVIX_PUBLIC_URL "${DOMAIN:+https://$DOMAIN}"
    [[ -n "$DOMAIN" ]] || set_var .env.production EVOLVIX_PUBLIC_URL "http://localhost:3000"
    : > .env
    set_var .env POSTGRES_PASSWORD "$pg"
    echo "  .env.production y .env creados con contraseñas aleatorias (modo $MODE)."
  else
    echo "  .env.production ya existe: no se toca (claves, contraseña y modo se conservan)."
    [[ -f .env ]] || { echo "Falta .env (POSTGRES_PASSWORD) junto a .env.production: no se puede seguir." >&2; exit 1; }
  fi
  [[ -n "$DOMAIN" ]] && set_var .env EVOLVIX_DOMAIN "$DOMAIN"
  # Panel de claves: its own master key (the keys saved from the app are encrypted with it). Generated once, never replaced:
  # changing it would make the stored keys unreadable.
  if ! grep -qE '^EVOLVIX_VAULT_KEY=.{32,}' .env.production; then
    set_var .env.production EVOLVIX_VAULT_KEY "$(rand_hex 32)"
    echo "  EVOLVIX_VAULT_KEY generada (cifra las claves del panel /claves; no la cambies)."
  fi
  chmod 600 .env .env.production
  mkdir -p captures backups
  chown 1000:1000 captures 2>/dev/null || true
  if [[ -n "$created_password" ]]; then
    printf '\n  Contraseña de acceso a la web (guárdala ahora en tu gestor de contraseñas; también está en .env.production):\n\n      %s\n\n' "$created_password"
  fi
}

compose() {
  local profiles=()
  [[ -n "$(grep -E '^EVOLVIX_DOMAIN=.+' .env 2>/dev/null || true)" ]] && profiles=(--profile https)
  docker compose -f docker-compose.prod.yml "${profiles[@]}" "$@"
}

if [[ "$ONLY_CONFIG" == 1 ]]; then write_config; exit 0; fi
[[ $EUID -eq 0 ]] || { echo "Ejecuta como root: sudo bash $0 …" >&2; exit 1; }

# ── 1 · sistema ──────────────────────────────────────────────────────────────────────
# shellcheck source=/dev/null
. /etc/os-release
[[ "$ID" == "ubuntu" || "$ID" == "debian" ]] || { echo "Sistema no soportado: $PRETTY_NAME (usa Ubuntu 22.04/24.04 o Debian 12)." >&2; exit 1; }
for port in 80 443; do
  if ss -ltn "( sport = :$port )" | grep -q LISTEN && ! docker ps --format '{{.Ports}}' 2>/dev/null | grep -q ":$port->"; then
    echo "El puerto $port ya está ocupado (¿Plesk, Apache o Nginx de la imagen?). Usa una imagen sin panel." >&2; exit 1
  fi
done

say "Paquetes del sistema"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq ca-certificates curl git openssl ufw cron gnupg

if ! command -v docker >/dev/null || ! docker compose version >/dev/null 2>&1; then
  say "Docker (repositorio oficial)"
  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/${ID} ${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list
  apt-get update -q
  apt-get install -yq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
fi
systemctl enable --now docker >/dev/null

mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
if (( mem_mb < 3900 )) && ! swapon --show | grep -q .; then
  say "Swap de 4 GB (el servidor tiene ${mem_mb} MB: la construcción de la imagen necesita margen)"
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

say "Cortafuegos: solo SSH, 80 y 443"
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable >/dev/null
ufw status | sed 's/^/  /'

# ── 2 · configuración ────────────────────────────────────────────────────────────────
write_config

# ── 3 · arranque ─────────────────────────────────────────────────────────────────────
say "Construyendo y arrancando (la primera vez tarda varios minutos)"
compose up -d --build
for _ in $(seq 1 60); do
  [[ "$(docker inspect -f '{{.State.Health.Status}}' "$(compose ps -q web)" 2>/dev/null)" == "healthy" ]] && break
  sleep 5
done
compose ps

say "Usar toda la máquina ($(nproc) vCPU, $(awk '/MemTotal/ {print int($2/1048576)}' /proc/meminfo) GB): copias de la web, concurrencia, Postgres y Redis"
bash "$ROOT/deploy/aws/potencia.sh" || echo "  (No se pudo ajustar la capacidad: el sistema sigue con los valores por defecto. Repite: sudo bash deploy/aws/potencia.sh)"

say "Comprobación del servidor (pnpm ops:preflight)"
compose run --rm tools pnpm ops:preflight || echo "  (Lo que bloquea se resuelve añadiendo las claves a .env.production y ejecutando deploy/hostalia/actualizar.sh)"

# ── 4 · copias de seguridad ──────────────────────────────────────────────────────────
say "Copia de seguridad diaria (03:17, se guardan 14 días en $ROOT/backups)"
cat > /etc/cron.d/evolvix-backup <<CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
17 3 * * * root $ROOT/deploy/hostalia/copia.sh >> /var/log/evolvix-backup.log 2>&1
CRON
chmod 644 /etc/cron.d/evolvix-backup

# ── 5 · latido del worker (mejora 9) ─────────────────────────────────────────────────
say "Vigilancia del worker cada 5 min (aviso por el webhook si deja de latir y cuando vuelve)"
cat > /etc/cron.d/evolvix-heartbeat <<CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
*/5 * * * * root cd $ROOT && docker compose -f docker-compose.prod.yml run --rm -T tools pnpm -s ops:heartbeat >> /var/log/evolvix-heartbeat.log 2>&1
CRON
chmod 644 /etc/cron.d/evolvix-heartbeat
echo "  Además, GET /api/health (público, sin datos) sirve para un monitor externo (UptimeRobot, Better Stack…): 503 si la web, la BD o el worker caen."

say "Listo"
if grep -qE '^EVOLVIX_DOMAIN=.+' .env; then
  echo "  Abre https://$(grep -E '^EVOLVIX_DOMAIN=' .env | cut -d= -f2) (el certificado tarda un minuto la primera vez)."
else
  echo "  Sin dominio la web solo escucha en el propio servidor. Desde tu ordenador:"
  echo "      ssh -L 3000:127.0.0.1:3000 root@<IP-del-servidor>   y abre http://localhost:3000"
fi
echo "  Siguiente: conecta la IA con  bash deploy/hostalia/ia.sh  (clave de OpenAI), añade el resto de claves a $ROOT/.env.production"
echo "  y ejecuta deploy/hostalia/actualizar.sh --sin-git. Sigue la sala «Puesta en marcha»."

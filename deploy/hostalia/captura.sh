#!/usr/bin/env bash
# Evolvix Commerce OS · primera captura real (Fase 12 · Etapa 2), en un comando.
#   bash deploy/hostalia/captura.sh [FUENTE…]      p. ej. bash deploy/hostalia/captura.sh AMAZON_NA TIKTOK_SHOP
#
# 1. Comprueba que el servidor está en LIVE (en SANDBOX la captura solo repetiría las grabaciones de demostración).
# 2. Pide a cada fuente configurada una muestra real de SOLO LECTURA y guarda una captura anonimizada
#    (sin claves, ids de tu cuenta seudonimizados, datos de clientes tapados, volúmenes escalados; si quedara
#    una clave, la captura se bloquea y no se escribe nada).
# 3. Empaqueta la carpeta en captures/captura-<instante>.tar.gz (permisos 600) y te dice cómo descargarla.
# Revisa la captura antes de compartirla. Nunca pegues claves en un chat.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
compose() { docker compose -f docker-compose.prod.yml "$@"; }

if [[ ! -f .env.production ]]; then
  echo "✗ Falta .env.production: instala primero con deploy/hostalia/instalar.sh." >&2
  exit 1
fi
if ! grep -qE '^EVOLVIX_MODE=LIVE\s*$' .env.production; then
  echo "✗ El servidor no está en LIVE. Pon EVOLVIX_MODE=LIVE y tus claves en .env.production y aplica con:" >&2
  echo "    bash deploy/hostalia/actualizar.sh --sin-git" >&2
  exit 1
fi

mkdir -p captures
chown 1000:1000 captures 2>/dev/null || true   # el contenedor escribe como el usuario node (uid 1000)
before="$(find captures -mindepth 1 -maxdepth 1 -type d -printf '%f\n' 2>/dev/null | sort | tail -n 1)"

echo "▸ Comprobación de arranque con captura anonimizada (solo lectura en tus cuentas)"
status=0
compose run --rm tools pnpm ops:readiness --record "$@" || status=$?   # código 1 = alguna fuente difiere: es lo que hay que ajustar

latest="$(find captures -mindepth 1 -maxdepth 1 -type d -printf '%f\n' 2>/dev/null | sort | tail -n 1)"
if [[ -z "$latest" || "$latest" == "$before" ]]; then
  echo "✗ No se ha escrito ninguna captura (ninguna fuente configurada, o una captura se bloqueó por seguridad: mira el mensaje de arriba)." >&2
  exit 1
fi

files=(captures/"$latest"/*.json)
echo
echo "▸ Captura: captures/$latest/ (${#files[@]} fuente(s))"
for f in "${files[@]}"; do
  printf '    %-16s %8s bytes\n' "$(basename "$f" .json)" "$(wc -c < "$f")"
done

archive="captures/captura-$latest.tar.gz"
umask 077
tar -czf "$archive" -C captures "$latest"
chmod 600 "$archive"
host="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo "▸ Paquete listo: $ROOT/$archive"
echo "  Descárgalo a tu ordenador para revisarlo:"
echo "    scp root@${host:-IP_DEL_SERVIDOR}:$ROOT/$archive ."
echo "  Ábrelo, compruébalo (no lleva claves, ids de tu cuenta ni datos de clientes) y compártelo para ajustar los formatos."
if [[ $status -ne 0 ]]; then
  echo
  echo "  Alguna fuente difiere del formato esperado: es justo lo que esta captura sirve para corregir."
fi

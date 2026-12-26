#!/usr/bin/env bash
# Evolvix Commerce OS · actualizar el servidor: copia de seguridad → última versión de la rama → reconstruir → migrar → comprobar.
#   sudo bash deploy/hostalia/actualizar.sh [--sin-git]     (--sin-git: solo aplica cambios de .env.production)
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
profiles=()
grep -qE '^EVOLVIX_DOMAIN=.+' .env 2>/dev/null && profiles=(--profile https)
compose() { docker compose -f docker-compose.prod.yml "${profiles[@]}" "$@"; }

echo "▸ Copia de seguridad antes de actualizar"
"$ROOT/deploy/hostalia/copia.sh"

if [[ "${1:-}" != "--sin-git" ]]; then
  echo "▸ Última versión de $(git rev-parse --abbrev-ref HEAD)"
  git pull --ff-only
fi

# Panel de claves: servers installed before it get their own master key once (never replaced afterwards)
if [[ -f .env.production ]] && ! grep -qE '^EVOLVIX_VAULT_KEY=.{32,}' .env.production; then
  sed -i '/^EVOLVIX_VAULT_KEY=/d' .env.production
  printf 'EVOLVIX_VAULT_KEY=%s\n' "$(openssl rand -hex 32)" >> .env.production
  chmod 600 .env.production
  echo "▸ EVOLVIX_VAULT_KEY generada (cifra las claves del panel /claves; no la cambies)"
fi

echo "▸ Reconstruyendo y arrancando (las migraciones se aplican antes de la web y el worker)"
compose up -d --build --remove-orphans
compose run --rm tools pnpm ops:preflight || true
docker image prune -f >/dev/null

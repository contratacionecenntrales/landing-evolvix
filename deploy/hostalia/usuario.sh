#!/usr/bin/env bash
# Evolvix Commerce OS · crear (o cambiar la contraseña de) un usuario desde el servidor, sin dejar la contraseña en ningún sitio.
#   sudo bash deploy/hostalia/usuario.sh            # pregunta correo, nombre, rol y contraseña (oculta)
#   sudo bash deploy/hostalia/usuario.sh --cambiar  # pone una contraseña nueva a un usuario que ya existe
# La contraseña viaja solo por una variable de entorno al contenedor y se guarda cifrada (scrypt) en la base de datos.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
extra=(); [[ "${1:-}" == "--cambiar" ]] && extra=(--cambiar)
read -rp "Correo: " email
read -rp "Nombre (Enter = la parte antes de la @): " name
read -rp "Rol [OWNER = propietario, OPERATOR = operador, VIEWER = lector] (Enter = OWNER): " role
role="${role:-OWNER}"
read -rsp "Contraseña (≥ 12 caracteres, no se muestra): " pw; echo
read -rsp "Repite la contraseña: " pw2; echo
[[ "$pw" == "$pw2" ]] || { echo "Las contraseñas no coinciden." >&2; exit 1; }
(( ${#pw} >= 12 )) || { echo "La contraseña necesita al menos 12 caracteres." >&2; exit 1; }
export EVOLVIX_NEW_USER_PASSWORD="$pw"; unset pw pw2
args=(--correo="$email" --rol="$role")
[[ -n "$name" ]] && args+=(--nombre="$name")
docker compose -f docker-compose.prod.yml run --rm -T -e EVOLVIX_NEW_USER_PASSWORD tools pnpm -s ops:user "${args[@]}" "${extra[@]}"

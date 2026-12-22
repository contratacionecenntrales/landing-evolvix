#!/usr/bin/env bash
# Evolvix Commerce OS · actualización automática en AWS: arrastra evolvix-app.zip al bucket evolvix-despliegue-… (consola de S3)
# y el servidor lo instala solo en 5 minutos como mucho (copia de seguridad, reconstruir, migrar, comprobar).
#
#   sudo bash deploy/aws/auto-actualizar.sh --instalar   # una vez: programa la comprobación cada 5 min (cron)
#   sudo bash deploy/aws/auto-actualizar.sh              # comprobar ahora (lo que hace el cron)
#
# Solo instala un zip nuevo (huella ETag distinta de la última instalada) que sea el paquete de Evolvix. Conserva .env,
# .env.production, la base de datos y backups/. El resultado queda en /var/log/evolvix-auto.log y en Parameter Store
# (/evolvix/estado: lo enseña `bash lanzar.sh --estado` en CloudShell).
set -euo pipefail
export PATH="$PATH:/snap/bin:/usr/local/bin" AWS_PAGER=""
ROOT="/opt/evolvix-commerce-os"
STATE="/var/lib/evolvix"
LOG="/var/log/evolvix-auto.log"
mkdir -p "$STATE"

tok() { curl -fsS -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 60'; }
REGION="${AWS_REGION:-$(curl -fsS -H "X-aws-ec2-metadata-token: $(tok)" http://169.254.169.254/latest/meta-data/placement/region)}"
export AWS_REGION="$REGION" AWS_DEFAULT_REGION="$REGION"
ACCOUNT="$(aws sts get-caller-identity --query Account --output text)"
BUCKET="evolvix-despliegue-${ACCOUNT}-${REGION}"
estado() { aws ssm put-parameter --name /evolvix/estado --type String --overwrite --value "$1" >/dev/null 2>&1 || true; }
etag() { aws s3api head-object --bucket "$BUCKET" --key evolvix-app.zip --query ETag --output text 2>/dev/null | tr -d '"' || true; }

if [[ "${1:-}" == "--instalar" ]]; then
  install -m 755 "$0" /usr/local/bin/evolvix-auto-actualizar
  printf 'SHELL=/bin/bash\n*/5 * * * * root /usr/local/bin/evolvix-auto-actualizar >> %s 2>&1\n' "$LOG" > /etc/cron.d/evolvix-auto-actualizar
  chmod 644 /etc/cron.d/evolvix-auto-actualizar
  # the zip already in the bucket is the one installed now: only a newer one triggers an update
  [[ -s "$STATE/zip-etag" ]] || etag > "$STATE/zip-etag"
  echo "Actualización automática activada: arrastra evolvix-app.zip a s3://$BUCKET y en 5 min se instala solo."
  exit 0
fi

exec 9>"$STATE/auto.lock"
flock -n 9 || exit 0                      # an update is already running
NEW="$(etag)"
[[ -n "$NEW" && "$NEW" != "None" ]] || exit 0
[[ "$NEW" == "$(cat "$STATE/zip-etag" 2>/dev/null)" ]] && exit 0

echo "── $(date -Is) · zip nuevo en s3://$BUCKET ($NEW)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
aws s3 cp "s3://$BUCKET/evolvix-app.zip" "$TMP/evolvix-app.zip" --only-show-errors
if ! unzip -l "$TMP/evolvix-app.zip" | grep -q 'evolvix-commerce-os/deploy/hostalia/actualizar.sh'; then
  echo "No es el paquete de Evolvix (falta evolvix-commerce-os/deploy/hostalia/actualizar.sh): no se instala."
  estado "AVISO: el zip subido no es el paquete de Evolvix; no se instaló"
  echo "$NEW" > "$STATE/zip-etag"; exit 1
fi
estado "ACTUALIZANDO: instalando el zip nuevo (5-10 min)"
(cd /opt && unzip -oq "$TMP/evolvix-app.zip")
if bash "$ROOT/deploy/hostalia/actualizar.sh" --sin-git; then
  echo "$NEW" > "$STATE/zip-etag"
  install -m 755 "$ROOT/deploy/aws/auto-actualizar.sh" /usr/local/bin/evolvix-auto-actualizar
  estado "LISTO: actualizado el $(date '+%d/%m/%Y %H:%M') con el zip nuevo"
  echo "Actualizado."
else
  echo "$NEW" > "$STATE/zip-etag"        # do not retry the same broken zip every 5 minutes
  estado "FALLO al actualizar: registro en /var/log/evolvix-auto.log (la copia de seguridad está en backups/)"
  echo "Falló la actualización."; exit 1
fi

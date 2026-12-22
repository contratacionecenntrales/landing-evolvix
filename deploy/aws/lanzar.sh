#!/usr/bin/env bash
# Evolvix Commerce OS · crear el servidor en AWS en un solo comando, desde AWS CloudShell (el terminal del navegador de la consola).
#
#   bash lanzar.sh --dominio evolvixglobal.es [--tipo m7i.xlarge] [--disco 100] [--zip evolvix-app.zip] [--sin-ia]
#   bash lanzar.sh --estado        # cómo va la instalación y la contraseña de acceso cuando termina
#
# Qué hace (todo en tu cuenta, idempotente: si lo repites reutiliza lo que ya existe):
#   1. Sube el paquete a un bucket S3 privado de tu cuenta (cifrado, sin acceso público).
#   2. Rol del servidor: Session Manager (consola sin SSH ni archivo .pem), leer el paquete y sus parámetros /evolvix/*.
#   3. IP fija (Elastic IP) y cortafuegos con solo 80 y 443 abiertos (SSH cerrado: se entra por Session Manager).
#   4. Instancia Ubuntu 24.04 con disco gp3 cifrado; al arrancar instala Evolvix (deploy/hostalia/instalar.sh), ajusta la
#      capacidad a la máquina y, si diste la clave, conecta la IA de OpenAI.
#   5. Copia diaria del disco (Data Lifecycle Manager, 7 días) fuera del servidor.
#   6. Espera a que termine y muestra la contraseña de acceso (guardada cifrada en Parameter Store, nunca en el código).
# La clave de OpenAI se pide sin mostrarla y se guarda cifrada (SecureString) en Parameter Store de tu cuenta.
# Lo único que queda fuera de AWS: el registro A del dominio en Hostalia apuntando a la IP que muestra el script.
set -euo pipefail

NAME="evolvix"
DOMAIN=""
TYPE="m7i.xlarge"
DISK=100
ZIP="evolvix-app.zip"
WITH_AI=1
STATUS_ONLY=0
REGION="${AWS_REGION:-${AWS_DEFAULT_REGION:-us-east-1}}"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --dominio) DOMAIN="${2:-}"; shift 2 ;;
    --tipo) TYPE="${2:-}"; shift 2 ;;
    --disco) DISK="${2:-}"; shift 2 ;;
    --zip) ZIP="${2:-}"; shift 2 ;;
    --region) REGION="${2:-}"; shift 2 ;;
    --sin-ia) WITH_AI=0; shift ;;
    --estado) STATUS_ONLY=1; shift ;;
    -h|--help) sed -n '2,17p' "$0"; exit 0 ;;
    *) echo "Opción desconocida: $1 (usa --help)" >&2; exit 2 ;;
  esac
done
export AWS_REGION="$REGION" AWS_DEFAULT_REGION="$REGION" AWS_PAGER=""

say() { printf '\n\033[1m▸ %s\033[0m\n' "$*"; }
die() { echo "✗ $*" >&2; exit 1; }
param() { aws ssm get-parameter --name "$1" ${2:+--with-decryption} --query Parameter.Value --output text 2>/dev/null || true; }

command -v aws >/dev/null || die "Falta la AWS CLI. Ejecuta este script en AWS CloudShell (icono >_ arriba en la consola)."
ACCOUNT="$(aws sts get-caller-identity --query Account --output text 2>/dev/null)" || die "Sin credenciales de AWS. Abre CloudShell desde la consola."

instance_id() {
  aws ec2 describe-instances --filters "Name=tag:Name,Values=$NAME" "Name=instance-state-name,Values=pending,running,stopping,stopped" \
    --query 'Reservations[].Instances[].InstanceId | [0]' --output text
}

# ── seguimiento: estado de la instalación y contraseña ─────────────────────────────────
wait_ready() {
  local ip="$1" state="" last=""
  say "Instalando en el servidor (unos 15 minutos; puedes cerrar esto y volver con: bash lanzar.sh --estado)"
  for _ in $(seq 1 120); do
    state="$(param /evolvix/estado)"
    [[ "$state" != "$last" && -n "$state" ]] && { echo "  $(date +%H:%M) · $state"; last="$state"; }
    case "$state" in LISTO*|FALLO*) break ;; esac
    sleep 20
  done
  case "$state" in
    LISTO*)
      say "Evolvix está en marcha"
      echo "  Dirección:  https://$(param /evolvix/dominio)   (IP fija $ip)"
      echo "  Contraseña: $(param /evolvix/acceso 1)"
      echo "  Guárdala en tu gestor de contraseñas. Si el navegador avisa del certificado, espera a que el dominio apunte a $ip."
      echo "  Consola del servidor sin SSH: EC2 → Instancias → $NAME → Conectar → Session Manager (después: sudo -i; cd /opt/evolvix-commerce-os)."
      ;;
    FALLO*)
      echo "  La instalación se detuvo: $state"
      echo "  Registro completo: EC2 → Instancias → $NAME → Conectar → Session Manager → sudo tail -100 /var/log/evolvix-lanzar.log"
      echo "  Corregido el motivo, repite: bash lanzar.sh --dominio $(param /evolvix/dominio)"
      exit 1 ;;
    *) echo "  Sigue instalando ($state). Vuelve a mirar en unos minutos con: bash lanzar.sh --estado" ;;
  esac
}

if [[ "$STATUS_ONLY" == 1 ]]; then
  id="$(instance_id)"; [[ "$id" != "None" && -n "$id" ]] || die "No hay ningún servidor «$NAME» en $REGION."
  ip="$(aws ec2 describe-addresses --filters "Name=tag:Name,Values=$NAME" --query 'Addresses[0].PublicIp' --output text)"
  wait_ready "$ip"; exit 0
fi

# ── comprobaciones ─────────────────────────────────────────────────────────────────────
[[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || die "Indica el dominio en minúsculas: --dominio evolvixglobal.es"
[[ "$DISK" =~ ^[0-9]+$ && "$DISK" -ge 40 ]] || die "--disco debe ser un número de GB ≥ 40"
[[ -f "$ZIP" ]] || die "No encuentro $ZIP aquí. En CloudShell: Acciones → Cargar archivo → evolvix-app.zip, y repite."
unzip -l "$ZIP" 2>/dev/null | grep -q 'evolvix-commerce-os/deploy/hostalia/instalar.sh' || die "$ZIP no es el paquete de Evolvix (falta deploy/hostalia/instalar.sh)."
aws ec2 describe-instance-type-offerings --location-type region --filters "Name=instance-type,Values=$TYPE" \
  --query 'InstanceTypeOfferings[0].InstanceType' --output text | grep -qx "$TYPE" || die "El tipo $TYPE no existe en $REGION."
VPC="$(aws ec2 describe-vpcs --filters Name=is-default,Values=true --query 'Vpcs[0].VpcId' --output text)"
[[ "$VPC" != "None" ]] || die "La región $REGION no tiene VPC por defecto. Créala en VPC → Acciones → Crear VPC predeterminada."
SUBNET="$(aws ec2 describe-subnets --filters "Name=vpc-id,Values=$VPC" Name=default-for-az,Values=true \
  --query 'sort_by(Subnets,&AvailabilityZone)[0].SubnetId' --output text)"
[[ "$SUBNET" != "None" ]] || die "No hay subredes por defecto en la VPC $VPC."

echo "Cuenta $ACCOUNT · región $REGION · $TYPE · disco ${DISK} GB · dominio $DOMAIN"

# ── 0 · IA de OpenAI (opcional, cifrada en Parameter Store) ────────────────────────────
if [[ "$WITH_AI" == 1 ]]; then
  say "IA de OpenAI (Enter para dejarlo para después)"
  if [[ -n "$(param /evolvix/openai/modelo)" ]]; then
    echo "  Ya hay una clave guardada (modelo $(param /evolvix/openai/modelo)). Escribe una nueva para sustituirla o pulsa Enter."
  fi
  read -r -s -p "  API key de OpenAI (no se mostrará): " key; echo
  if [[ -n "$key" ]]; then
    [[ "$key" =~ ^sk-[A-Za-z0-9_-]{20,}$ ]] || die "Eso no parece una API key de OpenAI (empieza por sk-). No se ha guardado nada."
    read -r -p "  Id del modelo de chat (platform.openai.com → Models): " model
    [[ "$model" =~ ^[A-Za-z0-9._:-]+$ ]] || die "Id de modelo no válido."
    read -r -p "  ¿Es un modelo de razonamiento? [s/N] " r; [[ "$r" =~ ^[sS]$ ]] && reasoning=on || reasoning=off
    read -r -p "  Id del modelo de embeddings (vacío = memoria léxica): " emb
    [[ -z "$emb" || "$emb" =~ ^[A-Za-z0-9._:-]+$ ]] || die "Id de embeddings no válido."
    # la clave viaja por la entrada estándar de la CLI (file:///dev/stdin), no por la línea de comandos
    printf '%s' "$key" | aws ssm put-parameter --name /evolvix/openai/api-key --type SecureString --overwrite --value file:///dev/stdin >/dev/null
    unset key
    aws ssm put-parameter --name /evolvix/openai/modelo --type String --overwrite --value "$model" >/dev/null
    aws ssm put-parameter --name /evolvix/openai/razonamiento --type String --overwrite --value "$reasoning" >/dev/null
    aws ssm put-parameter --name /evolvix/openai/embeddings --type String --overwrite --value "${emb:--}" >/dev/null
    echo "  Guardada cifrada en Parameter Store (/evolvix/openai/*)."
  fi
fi

# ── 1 · paquete en S3 ──────────────────────────────────────────────────────────────────
BUCKET="evolvix-despliegue-${ACCOUNT}-${REGION}"
say "Paquete en S3 privado ($BUCKET)"
if ! aws s3api head-bucket --bucket "$BUCKET" 2>/dev/null; then
  if [[ "$REGION" == "us-east-1" ]]; then aws s3api create-bucket --bucket "$BUCKET" >/dev/null
  else aws s3api create-bucket --bucket "$BUCKET" --create-bucket-configuration "LocationConstraint=$REGION" >/dev/null; fi
fi
aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
aws s3 cp "$ZIP" "s3://$BUCKET/evolvix-app.zip" --sse AES256 --only-show-errors
echo "  Subido."

# ── 2 · rol del servidor ───────────────────────────────────────────────────────────────
ROLE="evolvix-servidor"
say "Rol del servidor ($ROLE)"
if ! aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-role --role-name "$ROLE" --description "Evolvix: Session Manager, paquete en S3 y parametros /evolvix/*" \
    --assume-role-policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"ec2.amazonaws.com"},"Action":"sts:AssumeRole"}]}' >/dev/null
fi
aws iam attach-role-policy --role-name "$ROLE" --policy-arn arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore
aws iam put-role-policy --role-name "$ROLE" --policy-name evolvix-despliegue --policy-document "{
  \"Version\": \"2012-10-17\",
  \"Statement\": [
    {\"Effect\": \"Allow\", \"Action\": \"s3:GetObject\", \"Resource\": \"arn:aws:s3:::$BUCKET/*\"},
    {\"Effect\": \"Allow\", \"Action\": [\"ssm:GetParameter\", \"ssm:PutParameter\"], \"Resource\": \"arn:aws:ssm:$REGION:$ACCOUNT:parameter/evolvix/*\"}
  ]
}"
if ! aws iam get-instance-profile --instance-profile-name "$ROLE" >/dev/null 2>&1; then
  aws iam create-instance-profile --instance-profile-name "$ROLE" >/dev/null
  aws iam add-role-to-instance-profile --instance-profile-name "$ROLE" --role-name "$ROLE"
  sleep 10   # IAM tarda unos segundos en propagar un perfil nuevo
fi
echo "  Listo (sin claves de acceso guardadas en el servidor: credenciales temporales del rol)."

# ── 3 · IP fija y cortafuegos ──────────────────────────────────────────────────────────
say "IP fija y cortafuegos"
ALLOC="$(aws ec2 describe-addresses --filters "Name=tag:Name,Values=$NAME" --query 'Addresses[0].AllocationId' --output text)"
if [[ "$ALLOC" == "None" ]]; then
  ALLOC="$(aws ec2 allocate-address --domain vpc --tag-specifications "ResourceType=elastic-ip,Tags=[{Key=Name,Value=$NAME}]" \
    --query AllocationId --output text)"
fi
IP="$(aws ec2 describe-addresses --allocation-ids "$ALLOC" --query 'Addresses[0].PublicIp' --output text)"
SG="$(aws ec2 describe-security-groups --filters "Name=vpc-id,Values=$VPC" "Name=group-name,Values=$NAME-web" --query 'SecurityGroups[0].GroupId' --output text)"
if [[ "$SG" == "None" ]]; then
  SG="$(aws ec2 create-security-group --group-name "$NAME-web" --description "Evolvix: solo HTTP y HTTPS" --vpc-id "$VPC" --query GroupId --output text)"
  aws ec2 authorize-security-group-ingress --group-id "$SG" --ip-permissions \
    'IpProtocol=tcp,FromPort=80,ToPort=80,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]' \
    'IpProtocol=tcp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]' \
    'IpProtocol=udp,FromPort=443,ToPort=443,IpRanges=[{CidrIp=0.0.0.0/0}],Ipv6Ranges=[{CidrIpv6=::/0}]' >/dev/null
fi
echo "  IP fija: $IP · puertos abiertos: 80, 443 (SSH cerrado)"
aws ssm put-parameter --name /evolvix/dominio --type String --overwrite --value "$DOMAIN" >/dev/null

# ── 4 · instancia ──────────────────────────────────────────────────────────────────────
ID="$(instance_id)"
if [[ "$ID" == "None" || -z "$ID" ]]; then
  say "Creando el servidor ($TYPE, Ubuntu 24.04)"
  AMI="$(aws ssm get-parameter --name /aws/service/canonical/ubuntu/server/24.04/stable/current/amd64/hvm/ebs-gp3/ami-id --query Parameter.Value --output text)"
  aws ssm put-parameter --name /evolvix/estado --type String --overwrite --value "ARRANCANDO: el servidor se está creando" >/dev/null
  userdata="$(mktemp)"
  cat > "$userdata" <<USERDATA
#!/bin/bash
# Arranque de Evolvix (lo escribe deploy/aws/lanzar.sh). Registro: /var/log/evolvix-lanzar.log
set -Eeuo pipefail
umask 077
exec >>/var/log/evolvix-lanzar.log 2>&1
export AWS_REGION="$REGION" AWS_DEFAULT_REGION="$REGION" AWS_PAGER="" DEBIAN_FRONTEND=noninteractive
step="inicio"
estado() { aws ssm put-parameter --name /evolvix/estado --type String --overwrite --value "\$1" >/dev/null || true; }
trap 'estado "FALLO en «\$step» (línea \$LINENO). Registro: /var/log/evolvix-lanzar.log"' ERR

# Esperar a la IP fija: al asociarla cambia la IP pública y cortaría las descargas en curso.
tok() { curl -fsS -X PUT http://169.254.169.254/latest/api/token -H 'X-aws-ec2-metadata-token-ttl-seconds: 300'; }
for _ in \$(seq 1 90); do
  [[ "\$(curl -fsS -H "X-aws-ec2-metadata-token: \$(tok)" http://169.254.169.254/latest/meta-data/public-ipv4 || true)" == "$IP" ]] && break
  sleep 5
done

step="herramientas"
apt-get update -q
apt-get install -yq unzip curl
command -v aws >/dev/null || snap install aws-cli --classic
export PATH="\$PATH:/snap/bin"
estado "INSTALANDO: descargando el paquete"

step="paquete"
aws s3 cp "s3://$BUCKET/evolvix-app.zip" /tmp/evolvix-app.zip --only-show-errors
mkdir -p /opt && cd /opt && unzip -oq /tmp/evolvix-app.zip && rm -f /tmp/evolvix-app.zip
cd /opt/evolvix-commerce-os

step="instalación"
estado "INSTALANDO: Docker, base de datos, web, worker y HTTPS (10-15 min)"
bash deploy/hostalia/instalar.sh --dominio "$DOMAIN" > /var/log/evolvix-instalar.log 2>&1 || { sed -i '/Contraseña de acceso/,+2d' /var/log/evolvix-instalar.log; tail -40 /var/log/evolvix-instalar.log; false; }
sed -i '/Contraseña de acceso/,+2d' /var/log/evolvix-instalar.log   # la contraseña va cifrada a Parameter Store, no al registro
tail -30 /var/log/evolvix-instalar.log

step="contraseña"
pw="\$(grep -E '^EVOLVIX_ACCESS_PASSWORD=' .env.production | tail -1 | cut -d= -f2-)"
printf '%s' "\$pw" | aws ssm put-parameter --name /evolvix/acceso --type SecureString --overwrite --value file:///dev/stdin >/dev/null
unset pw

step="IA de OpenAI"
if key="\$(aws ssm get-parameter --name /evolvix/openai/api-key --with-decryption --query Parameter.Value --output text 2>/dev/null)" && [[ -n "\$key" ]]; then
  estado "INSTALANDO: conectando la IA de OpenAI"
  emb="\$(aws ssm get-parameter --name /evolvix/openai/embeddings --query Parameter.Value --output text)"; [[ "\$emb" == "-" ]] && emb=""
  IA_NO_INTERACTIVO=1 IA_OPENAI_API_KEY="\$key" \
    IA_MODELO="\$(aws ssm get-parameter --name /evolvix/openai/modelo --query Parameter.Value --output text)" \
    IA_RAZONAMIENTO="\$(aws ssm get-parameter --name /evolvix/openai/razonamiento --query Parameter.Value --output text)" \
    IA_EMBEDDINGS="\$emb" bash deploy/hostalia/ia.sh
  unset key
fi

step="actualización automática"
bash deploy/aws/auto-actualizar.sh --instalar

step="final"
estado "LISTO"
USERDATA
  for attempt in 1 2 3 4 5 6; do
    if ID="$(aws ec2 run-instances --image-id "$AMI" --instance-type "$TYPE" --subnet-id "$SUBNET" --security-group-ids "$SG" \
      --iam-instance-profile "Name=$ROLE" --user-data "file://$userdata" \
      --metadata-options HttpTokens=required,HttpEndpoint=enabled,HttpPutResponseHopLimit=2 \
      --block-device-mappings "[{\"DeviceName\":\"/dev/sda1\",\"Ebs\":{\"VolumeSize\":$DISK,\"VolumeType\":\"gp3\",\"Encrypted\":true,\"DeleteOnTermination\":true}}]" \
      --tag-specifications "ResourceType=instance,Tags=[{Key=Name,Value=$NAME}]" "ResourceType=volume,Tags=[{Key=Name,Value=$NAME},{Key=evolvix-copia,Value=diaria}]" \
      --query 'Instances[0].InstanceId' --output text 2>"$userdata.err")"; then break; fi
    grep -q 'Invalid IAM Instance Profile' "$userdata.err" && [[ $attempt -lt 6 ]] && { sleep 10; continue; }
    cat "$userdata.err" >&2; rm -f "$userdata" "$userdata.err"; die "No se pudo crear la instancia."
  done
  rm -f "$userdata" "$userdata.err"
  echo "  Instancia $ID creada; esperando a que arranque…"
  aws ec2 wait instance-running --instance-ids "$ID"
else
  echo "  Ya existe el servidor $ID: se reutiliza (para reinstalar desde cero, termínalo en EC2 y repite)."
  aws ssm put-parameter --name /evolvix/dominio --type String --overwrite --value "$DOMAIN" >/dev/null
fi
CURRENT="$(aws ec2 describe-addresses --allocation-ids "$ALLOC" --query 'Addresses[0].InstanceId' --output text)"
[[ "$CURRENT" == "$ID" ]] || aws ec2 associate-address --allocation-id "$ALLOC" --instance-id "$ID" --allow-reassociation >/dev/null
echo "  IP fija $IP asociada a $ID."

# ── 5 · copias diarias del disco ───────────────────────────────────────────────────────
say "Copia diaria del disco (7 días, fuera del servidor)"
if [[ "$(aws dlm get-lifecycle-policies --target-tags evolvix-copia=diaria --query 'length(Policies)' --output text 2>/dev/null || echo 0)" == "0" ]]; then
  aws dlm create-default-role --resource-type snapshot >/dev/null 2>&1 || true
  DLM_ROLE="$(aws iam get-role --role-name AWSDataLifecycleManagerDefaultRole --query Role.Arn --output text)"
  sleep 5
  aws dlm create-lifecycle-policy --description "Evolvix: copia diaria del disco" --state ENABLED --execution-role-arn "$DLM_ROLE" \
    --policy-details '{"PolicyType":"EBS_SNAPSHOT_MANAGEMENT","ResourceTypes":["VOLUME"],"TargetTags":[{"Key":"evolvix-copia","Value":"diaria"}],
      "Schedules":[{"Name":"diaria","CopyTags":true,"CreateRule":{"Interval":24,"IntervalUnit":"HOURS","Times":["02:30"]},"RetainRule":{"Count":7}}]}' >/dev/null
  echo "  Política creada (02:30 UTC, se guardan 7)."
else
  echo "  Ya existe."
fi

# ── 6 · dominio y espera ───────────────────────────────────────────────────────────────
say "Lo único fuera de AWS: el dominio"
echo "  En Hostalia → Dominios → $DOMAIN → Zona DNS: un registro A «${DOMAIN}» (nombre @ si es el dominio raíz) con valor  $IP"
echo "  y borra cualquier otro registro A del mismo nombre. El certificado HTTPS se emite solo en cuanto apunte."
wait_ready "$IP"

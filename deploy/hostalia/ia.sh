#!/usr/bin/env bash
# Evolvix Commerce OS · conectar la IA de OpenAI en el servidor de Hostalia.
#   sudo bash deploy/hostalia/ia.sh
#
# Pide la clave de la API de OpenAI SIN mostrarla en pantalla, el modelo de chat y (opcional) el de embeddings, los guarda
# en .env.production (permisos 600), aplica los cambios y comprueba la conexión con una llamada gratuita de solo lectura
# (lista del modelo: no se envía ningún prompt). La clave nunca sale del servidor: no pasa por el chat, ni por git, ni por logs.
#
# Sin preguntas (lo usa deploy/aws/lanzar.sh al arrancar el servidor): IA_NO_INTERACTIVO=1 con las variables IA_OPENAI_API_KEY,
# IA_MODELO, IA_RAZONAMIENTO (on|off) e IA_EMBEDDINGS (opcional) en el entorno del proceso.
set -euo pipefail
batch="${IA_NO_INTERACTIVO:-0}"
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"
[[ -f .env.production ]] || { echo "Falta .env.production: instala primero con deploy/hostalia/instalar.sh." >&2; exit 1; }
profiles=()
grep -qE '^EVOLVIX_DOMAIN=.+' .env 2>/dev/null && profiles=(--profile https)
compose() { docker compose -f docker-compose.prod.yml "${profiles[@]}" "$@"; }

# Sustituye o añade KEY=valor sin pasar el valor por sed ni por la línea de comandos de otro proceso.
put() {
  local key="$1" value="$2" tmp
  tmp="$(mktemp "$ROOT/.env.production.XXXXXX")"
  chmod 600 "$tmp"
  grep -vE "^${key}=" .env.production > "$tmp" || true
  printf '%s=%s\n' "$key" "$value" >> "$tmp"
  mv "$tmp" .env.production
}
current() { { grep -E "^$1=" .env.production || true; } | tail -1 | cut -d= -f2-; }

echo "▸ IA de OpenAI para los agentes, los Managers y Jarvis"
echo "  Necesitas una API key de un proyecto de platform.openai.com (Billing con límite de gasto activado)."
if [[ "$batch" == 1 ]]; then change_key=1
elif [[ -n "$(current OPENAI_API_KEY)" ]]; then
  read -r -p "  Ya hay una OPENAI_API_KEY guardada. ¿Sustituirla? [s/N] " r
  [[ "$r" =~ ^[sS]$ ]] && change_key=1 || change_key=0
else change_key=1; fi
if [[ "$change_key" == 1 ]]; then
  if [[ "$batch" == 1 ]]; then key="${IA_OPENAI_API_KEY:-}"; unset IA_OPENAI_API_KEY
  else read -r -s -p "  Pega la API key (no se mostrará): " key; echo; fi
  [[ "$key" =~ ^sk-[A-Za-z0-9_-]{20,}$ ]] || { echo "  Eso no parece una API key de OpenAI (empieza por sk-). No se ha guardado nada." >&2; exit 1; }
  put OPENAI_API_KEY "$key"
  unset key
fi

model_now="$(current EVOLVIX_LLM_MODEL)"
if [[ "$batch" == 1 ]]; then model="${IA_MODELO:-}"
else read -r -p "  Id del modelo de chat (con llamadas a funciones)${model_now:+ [$model_now]}: " model; fi
model="${model:-$model_now}"
[[ -n "$model" && "$model" =~ ^[A-Za-z0-9._:-]+$ ]] || { echo "  Falta un id de modelo válido (cópialo de platform.openai.com → Models)." >&2; exit 1; }
put EVOLVIX_LLM_MODEL "$model"
put EVOLVIX_LLM_PROVIDER openai

if [[ "$batch" == 1 ]]; then [[ "${IA_RAZONAMIENTO:-off}" == on ]] && r=s || r=n
else read -r -p "  ¿Es un modelo de razonamiento (usa niveles de esfuerzo)? [s/N] " r; fi
[[ "$r" =~ ^[sS]$ ]] && put EVOLVIX_LLM_REASONING on || put EVOLVIX_LLM_REASONING off

emb_now="$(current EVOLVIX_EMBEDDING_MODEL)"
if [[ "$batch" == 1 ]]; then emb="${IA_EMBEDDINGS:-}"
else read -r -p "  Id del modelo de embeddings para la memoria de Jarvis (vacío = memoria léxica)${emb_now:+ [$emb_now]}: " emb; fi
emb="${emb:-$emb_now}"
if [[ -n "$emb" ]]; then
  [[ "$emb" =~ ^[A-Za-z0-9._:-]+$ ]] || { echo "  Id de embeddings no válido." >&2; exit 1; }
  put EVOLVIX_EMBEDDING_MODEL "$emb"
  put EVOLVIX_EMBEDDING_PROVIDER openai
fi
chmod 600 .env.production

echo "▸ Aplicando la configuración (copia de seguridad, reconstrucción y comprobación del servidor)"
"$ROOT/deploy/hostalia/actualizar.sh" --sin-git

echo "▸ Comprobando OpenAI (llamada gratuita de solo lectura)"
compose run --rm tools pnpm ops:connections --probe OPENAI EMBEDDINGS || true
if [[ -n "$emb" && "$emb" != "$emb_now" ]]; then
  echo "▸ Modelo de embeddings nuevo: re-embebiendo los criterios de Jarvis"
  compose run --rm tools pnpm db:seed --essentials || true
fi
echo
echo "  Listo. Si la comprobación dice ✗, revisa el mensaje (clave, cuota o id del modelo) y vuelve a ejecutar este script."
echo "  Con EVOLVIX_MODE=LIVE los agentes y Jarvis ya razonan con OpenAI; el gasto diario tiene tope (sala Configuración → Gasto de hoy)."

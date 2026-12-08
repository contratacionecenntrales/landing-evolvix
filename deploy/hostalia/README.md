# Evolvix en Hostalia (VPS / Cloud)

Guía para dejar Evolvix funcionando en un servidor de Hostalia con **un solo comando** después de clonar el repositorio.
Las contraseñas se generan en el propio servidor y las claves de las fuentes se escriben allí a mano: **nunca** pasan por el
chat, por git ni por este repositorio.

## 1 · Contratar el servidor

- **Producto:** VPS o Cloud de Hostalia con acceso **root** por SSH. Un hosting compartido o con panel no sirve: Evolvix
  necesita Docker y los puertos 80/443 libres.
- **Sistema:** Ubuntu 24.04 o 22.04 (o Debian 12), imagen **sin panel** (sin Plesk ni cPanel).
- **Tamaño mínimo:** 2 vCPU, 4 GB de RAM y 40 GB de disco. Con 2 GB funciona, porque el script añade swap, pero la primera
  construcción tarda bastante más.

## 2 · Dominio (para HTTPS)

En la zona DNS de tu dominio crea un registro **A**, por ejemplo `os.evolvixglobal.com`, que apunte a la IP pública del
servidor. Espera a que resuelva con `ping os.evolvixglobal.com`. Sin dominio también funciona, pero solo por túnel SSH (paso 5).

## 3 · Clonar el repositorio en el servidor (es privado)

```bash
ssh root@IP_DEL_SERVIDOR
apt-get update && apt-get install -y git
ssh-keygen -t ed25519 -N "" -f ~/.ssh/evolvix_deploy -C "evolvix-servidor"
cat ~/.ssh/evolvix_deploy.pub
```

En GitHub abre el repositorio → **Settings → Deploy keys → Add deploy key**, pega la línea que se ha mostrado y **no marques**
«Allow write access»: el servidor solo lee. Después:

```bash
cat >> ~/.ssh/config <<'CFG'
Host github.com
  IdentityFile ~/.ssh/evolvix_deploy
  IdentitiesOnly yes
CFG
git clone -b claude/evolvix-phase-1-foundation-4jwt6z git@github.com:contratacionecenntrales/landing-evolvix.git /opt/evolvix
```

## 4 · Instalar

```bash
cd /opt/evolvix
bash deploy/hostalia/instalar.sh --dominio os.evolvixglobal.com
```

El script hace lo siguiente:

1. Instala Docker desde el repositorio oficial y activa el cortafuegos (solo SSH, 80 y 443).
2. Crea `.env` y `.env.production` con contraseñas aleatorias, con permisos 600.
3. Construye y arranca Postgres + pgvector, Redis, migraciones, web, worker y Caddy (certificado HTTPS automático).
4. Ejecuta la comprobación del servidor y programa una copia diaria de la base de datos.

**Muestra una sola vez la contraseña de acceso a la web.** Guárdala en tu gestor de contraseñas. También queda en
`/opt/evolvix/.env.production`.

Se arranca en modo **LIVE**, que exige credenciales reales. Para enseñar el sistema con los datos de demostración, instala con
`--modo SANDBOX`.

## 5 · Entrar

- Con dominio: abre `https://os.evolvixglobal.com` e introduce la contraseña.
- Sin dominio: abre el túnel con `ssh -L 3000:127.0.0.1:3000 root@IP_DEL_SERVIDOR` y luego `http://localhost:3000`.

## 6 · Añadir tus claves (tú, en el servidor)

```bash
nano /opt/evolvix/.env.production      # ANTHROPIC_API_KEY, EVOLVIX_LLM_MODEL, SPAPI_*, VOYAGE_*…
bash /opt/evolvix/deploy/hostalia/actualizar.sh --sin-git
```

La sala **Puesta en marcha** indica qué falta y en qué orden. La sala **Conexiones** prueba cada fuente.

Primera captura anonimizada para ajustar los formatos reales (Fase 12 · Etapa 2):

```bash
bash /opt/evolvix/deploy/hostalia/captura.sh          # todas las fuentes configuradas (o nombra algunas: AMAZON_NA TIKTOK_SHOP…)
```

El script comprueba que el servidor está en LIVE y pide a cada fuente una muestra real de solo lectura. Guarda la captura
anonimizada en `/opt/evolvix/captures/<instante>/`, la empaqueta en `captures/captura-<instante>.tar.gz` (permisos 600) y te
muestra el `scp` para descargarla. Revísala antes de compartirla: no lleva claves, ni ids de tu cuenta, ni datos de clientes.
Si quedara una clave, la captura se bloquea y no se escribe nada.

## Mantenimiento

| Tarea | Comando |
|---|---|
| Actualizar a la última versión (con copia previa) | `bash deploy/hostalia/actualizar.sh` |
| Aplicar cambios de `.env.production` | `bash deploy/hostalia/actualizar.sh --sin-git` |
| Primera captura real (Fase 12 · Etapa 2) | `bash deploy/hostalia/captura.sh` |
| Copia de seguridad ahora | `bash deploy/hostalia/copia.sh` (automática a las 03:17; se guardan 14 días en `backups/`) |
| Ver registros | `docker compose -f docker-compose.prod.yml logs -f web worker` |
| Estado | `docker compose -f docker-compose.prod.yml ps` |
| Restaurar una copia | ver la cabecera de `deploy/hostalia/copia.sh` |

Las copias viven en el mismo servidor. Para sobrevivir a la pérdida del servidor, descarga `backups/` de vez en cuando o
contrata el backup de Hostalia.

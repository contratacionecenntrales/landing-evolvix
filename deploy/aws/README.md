# Evolvix Commerce OS en AWS

Mismo sistema, mismo paquete y mismos scripts que en Hostalia: `deploy/hostalia/instalar.sh` vale para cualquier servidor Ubuntu o Debian.
AWS añade copias de seguridad fuera del servidor, una base de datos gestionada con pgvector y la posibilidad de crecer sin migrar.

| Fase | Qué | Coste orientativo* |
|---|---|---|
| **1 · Arrancar** | Un servidor **Lightsail** (Ubuntu 24.04, 2 vCPU, 4 GB de RAM) con instantáneas automáticas. Base de datos y Redis dentro, en Docker. | ~25-30 $/mes |
| **2 · Con dinero real en juego** | La base de datos pasa a **RDS PostgreSQL 16** (copias automáticas a cualquier momento, pgvector) con `migrar-a-rds.sh`. Redis sigue en el servidor. | +~20-40 $/mes |

\*Orientativo: comprueba los precios de tu región en la calculadora de AWS (calculator.aws). Región: **us-east-1 (Norte de Virginia)**, porque
vendemos en EE. UU. **No uses** Amplify ni Lambda: el worker trabaja 24/7 (piloto cada 30 min, colas, latido) y los paneles van en directo.

## La vía rápida: todo en un comando desde CloudShell (EC2)

Sin terminal en tu ordenador, sin archivo `.pem` y sin SSH. En la consola de AWS (región **us-east-1**):

1. Abre **CloudShell** (icono `>_` arriba a la derecha).
2. **Acciones → Cargar archivo** → `evolvix-app.zip`.
3. Pega:
   ```bash
   unzip -jo evolvix-app.zip evolvix-commerce-os/deploy/aws/lanzar.sh && bash lanzar.sh --dominio evolvixglobal.es
   ```
   (opcional `--tipo m7i.2xlarge` para más potencia, `--disco 200`, `--sin-ia`). Pide la clave de OpenAI sin mostrarla (Enter para después).
4. Pon en Hostalia el registro A del dominio con la IP que muestra. Al terminar (~15 min) enseña la dirección y la contraseña;
   si cierras CloudShell, `bash lanzar.sh --estado` las vuelve a mostrar.

`deploy/aws/lanzar.sh` crea, y reutiliza si lo repites: bucket S3 privado con el paquete, rol `evolvix-servidor` (Session Manager, leer el
paquete y `/evolvix/*` de Parameter Store; sin claves de acceso en el servidor), Elastic IP, grupo de seguridad con **solo 80 y 443** (SSH
cerrado), instancia Ubuntu 24.04 con IMDSv2 y disco gp3 cifrado que al arrancar ejecuta `instalar.sh`, `potencia.sh` e `ia.sh` sin preguntas,
y una política de **copia diaria del disco** (Data Lifecycle Manager, 7 días). La contraseña de acceso y la clave de OpenAI quedan
cifradas (SecureString) en Parameter Store; ninguna pasa por la línea de comandos ni por los registros. Consola del servidor: EC2 →
Instancias → evolvix → Conectar → **Session Manager**. Registro del arranque: `/var/log/evolvix-lanzar.log`.

## Actualizar arrastrando el zip

El servidor mira cada 5 minutos el bucket privado `evolvix-despliegue-<cuenta>-<región>` (`deploy/aws/auto-actualizar.sh`, cron
`/etc/cron.d/evolvix-auto-actualizar`). Para actualizar: consola de AWS → **S3** → ese bucket → **arrastra `evolvix-app.zip`** (mismo nombre,
sustituye al anterior) → **Cargar**. En ≤ 5 minutos lo instala solo: copia de seguridad, descomprime en `/opt` (conserva `.env`,
`.env.production`, la base de datos y `backups/`), reconstruye, migra y comprueba. Un zip que no sea el paquete de Evolvix no se instala.
Resultado en `/var/log/evolvix-auto.log` y en `bash lanzar.sh --estado`.

Los servidores creados con `lanzar.sh` desde el 2026-12-22 lo traen activado. En uno anterior, una sola vez (Session Manager):
`sudo bash /opt/evolvix-commerce-os/deploy/aws/auto-actualizar.sh --instalar` después de haber descomprimido un zip que lo incluya.

## Servidor potente: usar toda la máquina

Con una instancia grande (por ejemplo **EC2 m7i.4xlarge**: 16 vCPU y 64 GB; o el plan más alto de Lightsail), el sistema se adapta solo:

```bash
sudo bash deploy/aws/potencia.sh --ver   # enseña el plan sin cambiar nada
sudo bash deploy/aws/potencia.sh         # lo aplica y reinicia (el instalador ya lo ejecuta una vez)
```

Detecta las vCPU y la memoria (`pnpm ops:capacity`) y ajusta:

| Pieza | Con 2 vCPU / 4 GB | Con 16 vCPU / 64 GB |
|---|---|---|
| Copias de la web (Caddy reparte por menos conexiones, comprime con zstd/gzip, HTTP/3) | 1 | 8 |
| Agentes a la vez · misiones del enjambre · análisis masivos · operaciones | 4 · 2 · 1 · 1 | 32 · 8 · 4 · 4 |
| Memoria de Node (web por copia · worker) | 512 MB · 1 GB | 1,2 GB · 12 GB |
| Postgres (si no es RDS): `shared_buffers`, caché, consultas en paralelo, SSD (`random_page_cost` 1,1), WAL | por defecto | 6,4 GB, 19 GB, 4 por consulta |
| Conexiones a la base de datos por proceso y `max_connections` | 5 · 100 | 20 por copia · 278 |
| Redis (tope de memoria, sin expulsar trabajos) | 256 MB | 3,2 GB |

Si cambias el tamaño de la instancia, vuelve a ejecutarlo. Con **RDS** no toca Postgres: te dice qué `max_connections` poner en su grupo de
parámetros. Recomendado: disco **gp3** (SSD) y, para el volumen de Postgres, al menos 100 GB.
**Más servidor no sube el gasto**: los topes diarios de IA y scrapers (Configuración → Gasto) siguen igual; subirlos es decisión de dinero.

## Lo que solo puedes hacer tú (una vez)

1. Crea la cuenta de AWS (aws.amazon.com) con la tarjeta de la empresa.
2. Activa la **verificación en dos pasos (MFA)** en el usuario raíz y no lo uses para el día a día: crea un usuario de IAM administrador con su propia MFA.
3. En **Facturación → Presupuestos**, crea un presupuesto mensual (por ejemplo 60 $) con aviso por correo al 80 %.

## Fase 1 · Servidor en Lightsail

1. **Crear la instancia** (lightsail.aws.amazon.com → Crear instancia):
   - región Virginia (us-east-1); plataforma Linux; plantilla **Solo SO → Ubuntu 24.04 LTS**;
   - plan de **4 GB de RAM y 2 vCPU** (con 2 GB funciona, el instalador añade swap, pero la primera construcción es lenta);
   - activa **Instantáneas automáticas** (copia diaria de todo el servidor, se guardan 7 días).
2. **IP fija**: pestaña Redes → Crear IP estática → asígnala a la instancia.
3. **Cortafuegos** (pestaña Redes de la instancia): deja SSH (22) y añade **HTTP (80)** y **HTTPS (443)**. Para más seguridad, limita SSH a tu IP.
4. **Dominio**: en tu proveedor de DNS, un registro **A** `os.tudominio.com` → la IP estática. Espera a que resuelva (`ping os.tudominio.com`).
5. **Subir Evolvix**: conéctate por SSH (botón «Conectar» de Lightsail, o tu cliente con la clave que descargas allí) y:
   ```bash
   sudo -i
   apt-get update && apt-get install -y unzip
   # sube evolvix-app.zip (scp evolvix-app.zip ubuntu@IP:/tmp/) o clona el repositorio con una deploy key de solo lectura
   cd /opt && unzip /tmp/evolvix-app.zip && cd evolvix-commerce-os
   bash deploy/hostalia/instalar.sh --dominio os.tudominio.com
   ```
   Guarda la contraseña de acceso que muestra al final. El instalador pone Docker, cortafuegos, Postgres con pgvector, Redis, la web, el worker,
   HTTPS automático, la copia diaria de la base de datos y la vigilancia del worker.
6. **IA**: `bash deploy/hostalia/ia.sh` (pide la clave de OpenAI sin mostrarla). El resto de claves, en `.env.production` (ver la sala Conexiones).
7. Abre `https://os.tudominio.com` y comprueba la sala **Puesta en marcha**.

Actualizar: con el repositorio clonado, `bash deploy/hostalia/actualizar.sh`; con un zip nuevo, descomprímelo encima (conserva `.env`,
`.env.production` y `backups/`) y `bash deploy/hostalia/actualizar.sh --sin-git`.

## Fase 2 · Base de datos en RDS

### Crear la base de datos (consola de AWS)

1. **Lightsail → Cuenta → Avanzado → Emparejamiento de VPC**: actívalo para us-east-1. Así el servidor de Lightsail llega a RDS por la red interna.
2. **RDS → Crear base de datos**:
   - creación estándar; motor **PostgreSQL 16** (la última 16.x); plantilla **Producción** o, para empezar, **Capa gratuita / Desarrollo**;
   - identificador `evolvix`; usuario maestro `evolvix`; contraseña larga (gestor de contraseñas);
   - clase `db.t4g.micro` o `db.t4g.small`; almacenamiento gp3 de 20 GB con escalado automático;
   - conectividad: **VPC predeterminada** (la emparejada con Lightsail); **acceso público: No**;
   - grupo de seguridad nuevo `evolvix-db` (se ajusta en el paso 3);
   - configuración adicional: nombre de la base de datos inicial **`evolvix`**; **copias de seguridad automáticas: 7 días o más**;
     cifrado activado; protección contra eliminación activada.
3. **Grupo de seguridad `evolvix-db`** (EC2 → Grupos de seguridad): regla de entrada PostgreSQL (5432) solo desde la red de Lightsail,
   `172.26.0.0/16` (compruébala en Lightsail → la instancia → Redes → IP privada). Nada abierto a internet.
4. Copia el **punto de enlace** (RDS → evolvix → Conectividad y seguridad).

### Pasar los datos (en el servidor)

```bash
sudo bash deploy/aws/migrar-a-rds.sh
```

Pide punto de enlace, base de datos, usuario y contraseña (sin mostrarla) y:

1. comprueba que llega a RDS, que es PostgreSQL 15 o superior, que ofrece pgvector y que la base de datos está **vacía** (si no, no toca nada);
2. para la web y el worker, hace una copia local y copia todos los datos a RDS;
3. compara las filas de las tablas principales en origen y destino; si algo no cuadra, vuelve a arrancar con Docker y no cambia nada;
4. guarda la nueva `DATABASE_URL` (con TLS, `sslmode=require`) en `.env.production` y arranca. Las migraciones ven que no falta ninguna.

La web está parada solo durante la copia (segundos o pocos minutos). La base de datos de Docker **no se borra**: queda como respaldo.

Después:
- `deploy/hostalia/copia.sh` (diaria, y antes de cada actualización) copia ya **desde RDS**; RDS hace además sus copias automáticas.
- Las migraciones de las versiones nuevas se aplican en RDS al actualizar, como siempre.
- Cuando lleves unas semanas en RDS sin problemas, puedes borrar el respaldo de Docker: `docker volume rm <carpeta>_pgdata` con el servicio
  `postgres` parado (antes, una última copia con `copia.sh`).

### Empezar directamente con RDS (sin datos que migrar)

Crea RDS como arriba, carga `evolvix-base-de-datos.sql` del paquete de la base de datos o deja que la aplicación aplique las migraciones, y pon en
`.env.production`: `DATABASE_URL=postgresql://evolvix:<contraseña codificada>@<punto de enlace>:5432/evolvix?sslmode=require&connection_limit=10`.
Es más sencillo instalar primero con Docker y usar `migrar-a-rds.sh`: el script codifica la contraseña y comprueba todo.

### Volver a la base de datos de Docker

En `.env.production`, copia el valor de `DATABASE_URL_DOCKER_ANTERIOR` en `DATABASE_URL` y ejecuta `bash deploy/hostalia/actualizar.sh --sin-git`.
Ojo: lo escrito en RDS desde la migración no está en la de Docker; si hace falta, restaura antes una copia de RDS
(`gunzip -c backups/evolvix-….sql.gz | docker compose -f docker-compose.prod.yml exec -T postgres psql -U evolvix -d evolvix`).

## Restaurar una copia

- **Servidor completo**: Lightsail → Instantáneas → crear una instancia nueva desde la instantánea (mueve la IP estática a la nueva).
- **RDS**: RDS → evolvix → Acciones → **Restaurar a un momento dado** (crea una base de datos nueva; luego cambia el punto de enlace en `DATABASE_URL`).
- **Copia diaria del servidor** (`backups/`, 14 días): `gunzip -c backups/evolvix-….sql.gz | psql "<URL>"`. Descárgalas de vez en cuando:
  están en el mismo servidor.

## Seguridad

- Las claves (OpenAI, SP-API, TikTok…) viven solo en `.env.production` del servidor (permisos 600). Nunca en el repositorio ni en el chat.
- RDS sin acceso público y su puerto solo abierto a Lightsail. La web solo por HTTPS (Caddy); el puerto 3000 no se publica.
- MFA en la cuenta de AWS y presupuesto con aviso.

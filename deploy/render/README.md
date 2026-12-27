# Evolvix en Render · sin servidores, sin subir archivos

Render lee el código de GitHub y lo publica solo. Lo creas **una vez** (unos 15 minutos, la mayoría esperando) y desde ahí cada versión
nueva que se sube a la rama `claude/evolvix-phase-1-foundation-4jwt6z` se publica sola en 5-10 minutos. No hay zip ni consola.

## Crear (una vez)

1. Entra en <https://render.com> → **Get Started** → regístrate con **GitHub**. Añade una tarjeta (Billing): la web, el worker, Postgres y Redis son de pago.
2. **New +** → **Blueprint** → elige el repositorio `landing-evolvix` y la rama **`claude/evolvix-phase-1-foundation-4jwt6z`**.
   (Si no aparece el repositorio: «Configure account» y dale acceso a GitHub.)
3. Render lee `render.yaml` y enseña lo que va a crear: `evolvix-web`, `evolvix-worker`, `evolvix-redis` y la base de datos `evolvix-db`, en Frankfurt.
4. Te pide **EVOLVIX_ACCESS_PASSWORD**: escribe una contraseña de al menos 12 caracteres y guárdala. Es la llave del propietario.
5. **Apply**. Espera a que `evolvix-web` diga **Live** (la primera vez construye la imagen: 10-15 min).
6. Abre la dirección que enseña `evolvix-web` (`https://evolvix-web-xxxx.onrender.com`). Entra **dejando el correo vacío** y con esa contraseña.
7. Ve a **Usuarios** y crea tu usuario (tu correo, rol Propietario, tu contraseña). Desde entonces entras con tu correo.
8. Las claves de las APIs (OpenAI, Amazon…) se ponen en **Claves y mantenimiento** (`/claves`), dentro de la propia app.

## Después

- **Actualizar**: nada. Cada versión nueva en la rama se publica sola (antes migra la base de datos). Lo ves en `evolvix-web` → Events.
- **Tu dominio** (opcional): `evolvix-web` → Settings → Custom Domains → añade el dominio y pon en Hostalia el registro que te indica. El certificado HTTPS es automático.
- **Copias de la base de datos**: Render las hace cada día en los planes de pago (`evolvix-db` → Recovery).
- **Coste aproximado** (precios de Render, revisa los actuales): web Starter 7 $, worker Standard 25 $, Redis Starter 10 $, Postgres Basic-1GB ~19 $ → unos 60 $/mes.
  Se puede bajar el worker a Starter (7 $) si no se queda sin memoria.
- **Más potencia**: cambia el plan de cada servicio en su Settings; no hay que tocar nada más.

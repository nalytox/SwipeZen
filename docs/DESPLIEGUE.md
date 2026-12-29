# Poner la demo en línea

Una sola imagen de Docker entrega la API y la web desde el mismo dominio. Tiene que ser así: la cookie de la sesión es `SameSite=Lax`, y con la web y la API en dominios distintos cada recarga cierra la sesión.

Hacen falta cuatro cosas: dónde correr la imagen, un Postgres, dónde guardar los archivos y, si se quiere recuperar contraseñas, un correo.

**Falta decidir** dónde se aloja y qué ofertas y cuentas se ven. Lo deciden Arnaldo y Felipe. Los pasos de abajo siguen la opción recomendada.

## Dónde alojarla

Datos consultados el 29 de diciembre de 2026.

**Cómo se consultaron:** desde la sesión en que se escribió esto no se podían abrir las páginas de precios, así que los datos salen de un buscador limitado al sitio oficial de cada servicio. Antes de crear una cuenta, abre el enlace y compara. "Sin comprobar" quiere decir que la búsqueda no lo respondió.

### La app

| Opción | Precio | Límites que importan | ¿Correo por SMTP? |
|---|---|---|---|
| [Render, gratis](https://render.com/docs/free) | $0 | 512 MB. 750 horas al mes. Se duerme a los 15 minutos sin visitas y tarda cerca de un minuto en despertar. Pierde los archivos locales al dormirse o reiniciarse, y no admite disco | No por 25, 465 ni 587 |
| [Render, Starter](https://render.com/hosting/nodejs) | US$7 al mes, cobrado por segundo | 512 MB y 0,5 CPU. No se duerme. Disco aparte, a [US$0,25 por GB](https://render.com/articles/render-vs-aws-amplify-pricing-the-cost-of-an-always-on-worker), dato de una sola página | [Sí, por 465 y 587](https://render.com/articles/can-i-send-email-over-smtp-from-render) |
| [Railway, gratis](https://docs.railway.com/pricing/free-plan) | $0, con US$5 de uso al mes. Otra página del mismo sitio dice US$1 | Un proyecto con 3 servicios de hasta 0,5 GB. Se duerme a los 5 a 10 minutos. Volumen de 0,5 GB. Al gastar el crédito se detiene | [No, solo desde el plan Pro](https://docs.railway.com/networking/outbound-networking) |
| [Railway, Hobby](https://docs.railway.com/pricing/plans) | US$5 al mes, con US$5 de uso incluido | No se duerme. Volumen de 5 GB | No, solo desde el plan Pro, de US$20 |
| [Fly.io, gratis](https://docs.fly.io/about/free-plan) | US$5 de uso al mes, con tarjeta | Hasta 3 máquinas. Si el uso pasa de US$5, cobra el mes completo desde el primer centavo y sin tope. Sin tarjeta da US$1 por 7 días | Sin comprobar |
| [Koyeb, gratis](https://www.koyeb.com/docs/faqs/pricing) | $0 | Un servicio de 512 MB y 0,1 CPU. Se duerme tras una hora sin visitas. Sin volúmenes | Sin comprobar |
| [Google Cloud Run](https://cloud.google.com/run/pricing) | $0 hasta 180.000 vCPU-segundos, 360.000 GiB-segundos y 2 millones de peticiones al mes | Se apaga sin visitas. El disco no se conserva. Es la más larga de configurar | Sin comprobar |

La imagen usó 106 MB de memoria recién partida y sin carga, así que 512 MB alcanzan.

### Postgres

| Opción | Precio | Límites que importan |
|---|---|---|
| [Neon, gratis](https://neon.com/faqs/free-plan-limits-and-quotas) | $0 | 1 GB. 100 horas de cómputo al mes, que son 400 horas encendida con el tamaño mínimo. Se duerme a los 5 minutos y despierta sola. No vence. Al pasar el límite se detiene hasta el mes siguiente, sin cobrar |
| [Supabase, gratis](https://supabase.com/kb/faqs/platform/free-project-pausing) | $0 | [500 MB](https://supabase.com/pricing). Se pausa tras una semana con poco uso y se reactiva a mano |
| [Render, gratis](https://render.com/docs/free) | $0 | 1 GB. Vence a los 30 días, y a los 14 siguientes se borra con los datos |
| [Koyeb, gratis](https://www.koyeb.com/docs/databases) | $0 | 1 GB y solo 5 horas activas al mes |

### Archivos (CV, fotos y logos)

| Opción | Precio | Límites que importan |
|---|---|---|
| [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) | $0 hasta 10 GB; después, US$0,015 por GB al mes | 1 millón de escrituras y 10 millones de lecturas al mes. Bajar archivos no se cobra. [Hay que contratar R2](https://developers.cloudflare.com/r2/get-started/) aunque se use gratis; si pide tarjeta, sin comprobar |
| [Backblaze B2](https://www.backblaze.com/cloud-storage/pricing) | $0 hasta 10 GB; después, US$6,95 por TB al mes | Bajar es gratis hasta tres veces lo guardado. Si pide tarjeta, sin comprobar |
| [Supabase, gratis](https://supabase.com/pricing) | $0 | 1 GB, con la misma pausa de una semana |

### Correo

| Opción | Precio | Límites que importan |
|---|---|---|
| [Brevo](https://www.brevo.com/free-smtp-server/) | $0 | 300 correos al día. Revisan la cuenta antes de dejar enviar. Atiende también en el puerto 2525, que Render gratis no nombra entre los que bloquea |
| [Resend](https://resend.com/pricing) | $0 | 100 al día y 3.000 al mes. Si exige un dominio propio y qué puertos usa, sin comprobar |

### Recomendación

**Render gratis, Neon gratis y Cloudflare R2: US$0 al mes.** Neon se detiene en vez de cobrar cuando se acaba lo gratis, y Render dice que [no pide tarjeta](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026); confírmenlo al crear la cuenta. La base no vence, y pasarse a la imagen de otro servicio es cambiar variables.

El costo es la espera: la primera visita después de 15 minutos tarda cerca de un minuto. El día que la muestren, abran la página un rato antes, o suban el servicio a Starter (US$7 al mes, cobrado por segundo) y bájenlo después.

**R2 tiene que esperar a `STORAGE_PROVIDER=s3`, que todavía no existe.** Hasta entonces Render gratis pierde los CV y las fotos cada vez que se duerme: las cuentas y las ofertas siguen, pero esos archivos dan 404. No conviene mostrar la demo antes. Si hay apuro, la salida es Render Starter con un disco montado en `/data`.

## Pasos

Los que dicen **tú** necesitan una cuenta, y no los hace Claude.

### 1. La base (tú)

1. Crea la cuenta en <https://neon.com> y un proyecto en `aws-us-east-1` (Virginia), la misma zona que usará la app.
2. En "Connect", **apaga "Connection pooling"** y copia la dirección. El host no debe tener `-pooler`: las migraciones no funcionan con esa.

Es `DATABASE_URL`. Trae la clave: no la pegues en un chat, un PR ni un archivo del repo.

### 2. Los archivos (tú, cuando exista `s3`)

1. En Cloudflare, activa R2 y crea un bucket privado, por ejemplo `swipezen-demo`. No actives el acceso público: ahí van los CV.
2. Crea un token con permiso "Object Read & Write" solo para ese bucket. El secreto se muestra una sola vez.

### 3. La app (tú)

1. Crea la cuenta en <https://render.com>, conecta GitHub y dale acceso solo a este repo. Como el repo es de Arnaldo, la autorización la da él.
2. "New", "Web Service", el repo, rama `main`. Lenguaje: **Docker**. Región: **Virginia**. Tipo: **Free**. El `Dockerfile` está en la raíz y no hay que escribir comandos.
3. Agrega las variables:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | La de Neon, sin `-pooler` |
| `WEB_ORIGIN` | `https://<nombre>.onrender.com`, la dirección que Render le da al servicio. Va en los enlaces de los correos |
| `JWT_ACCESS_SECRET` | Uno nuevo: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `TRUST_PROXY_HOPS` | `1` para partir; se ajusta en el paso 5 |
| `MAIL_TRANSPORT` | `memory`, o `smtp` con las del paso 6 |
| `STORAGE_PROVIDER` | `local` por ahora. Cuando exista: `s3`, con `S3_ENDPOINT` (`https://<id de la cuenta>.r2.cloudflarestorage.com`), `S3_REGION` (`auto`), `S3_BUCKET`, `S3_ACCESS_KEY_ID` y `S3_SECRET_ACCESS_KEY` |

No pongas `NODE_ENV`, `PORT`, `STORAGE_DIR` ni `WEB_DIST_DIR`: la imagen ya los trae, y `PORT` lo cambia Render.

4. En "Health Check Path" escribe `/api/v1/health` **solo con el tipo Free**. Esa ruta consulta la base, y en un servicio que no se duerme mantendría a Neon encendida las 720 horas del mes, sobre las 400 gratis. Con Starter, deja `/`.
5. Crea el servicio. Al partir, la imagen aplica las migraciones y recién después atiende. Si una falla, no parte y Render deja la versión anterior.

### 4. Comprobar que quedó bien

```bash
URL=https://<nombre>.onrender.com
curl -i $URL/api/v1/health             # 200 {"status":"ok"}
curl -i $URL/api/v1/nada               # 404 con {"error":{"code":"NOT_FOUND",...}}
curl -sI $URL/ | grep -i cache-control # no-cache
```

Después, en el navegador: crea una cuenta, recarga y comprueba que sigue abierta. Sube una foto y comprueba que se ve.

### 5. Ajustar `TRUST_PROXY_HOPS`

Dice cuántos proxies hay entre internet y la API. Con uno de menos, todas las personas comparten un solo límite de 10 intentos. Con uno de más, cualquiera inventa su IP y se lo salta. Render pone los suyos delante y no se encontró el número en su documentación, así que hay que medirlo:

```bash
# A: once intentos seguidos. El último debe dar 429.
for i in $(seq 11); do curl -s -o /dev/null -w '%{http_code}\n' $URL/api/v1/auth/login \
  -H 'Content-Type: application/json' -d '{"email":"nadie@example.com","password":"no-existe-1"}'; done
# B: inventando una IP distinta cada vez. Todos deben seguir en 429.
for i in $(seq 5); do curl -s -o /dev/null -w '%{http_code}\n' $URL/api/v1/auth/login \
  -H 'Content-Type: application/json' -H "X-Forwarded-For: 203.0.113.$i" \
  -d '{"email":"nadie@example.com","password":"no-existe-1"}'; done
```

- Justo después de A, intenta entrar desde un teléfono con datos móviles, no con el mismo wifi. Si también queda bloqueado, falta uno: súbelo en 1, espera el despliegue y repite todo.
- Si en B aparece un 401, sobra uno: bájalo en 1 y repite.
- Quedó bien cuando B da siempre 429 y el teléfono puede entrar.

Si no hay un número que cumpla las dos, deja el más bajo: es incómodo, pero no abre nada. El límite se levanta a los 15 minutos o al reiniciar el servicio.

### 6. El correo (tú, opcional)

Con `MAIL_TRANSPORT=memory` la app funciona, pero "Recuperar contraseña" dice que envió un correo que nunca llega. Para enviarlos con Brevo: crea la cuenta, verifica el remitente, genera una clave SMTP (no es la clave de la API ni la de tu cuenta) y pon:

```
MAIL_TRANSPORT=smtp
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=2525
SMTP_USER=<el usuario SMTP que muestra Brevo>
SMTP_PASSWORD=<la clave SMTP>
MAIL_FROM=SwipeZen <el remitente verificado>
```

Con usuario y clave, la API solo envía por una conexión cifrada: si el servidor no la ofrece, el correo falla en vez de mandar la clave en claro. Falta probarlo con Brevo: pide recuperar una contraseña y revisa que llegue.

### 7. Los datos de la demo

El seed no corre en la imagen, a propósito. Si deciden usar sus datos, se carga desde el repo, con el mismo commit que está en línea:

```bash
DATABASE_URL='<la de Neon>' npm run db:seed
```

- **Sus cuentas usan `Demo1234!`, una contraseña publicada en el README.** Cualquiera podría entrar con ellas, cambiar los datos y ver lo que otras personas envíen a esas empresas. Sirve para mostrarla un rato, no para dejarla abierta y pedirle a la gente que suba su CV.
- Con `local`, los CV y las imágenes del seed quedan en el computador que lo corre, no en Render. Los datos completos necesitan `s3`: ahí se pasan también las variables `S3_*`.
- Nunca corras `npm run db:reset` ni `npm run db:migrate` con esa dirección: el primero borra toda la base, y el segundo puede proponerlo.

## Probar la imagen en tu computador

```bash
docker build -t swipezen .
docker network create swipezen
docker run -d --name swipezen-db --network swipezen -e POSTGRES_PASSWORD=postgres -e POSTGRES_DB=swipzen postgres:17
docker run --rm --name swipezen-app --network swipezen -p 3000:3000 -v swipezen-archivos:/data \
  -e DATABASE_URL=postgresql://postgres:postgres@swipezen-db:5432/swipzen \
  -e WEB_ORIGIN=http://localhost:3000 \
  -e JWT_ACCESS_SECRET=solo-para-probar-en-mi-computador-000 \
  -e MAIL_TRANSPORT=memory swipezen
```

Si parte antes que la base, falla: repite el último comando. Abre <http://localhost:3000> con Chrome. La sesión usa una cookie `Secure`, y Chrome la acepta en `localhost` aunque sea por http. Desde otro equipo, con `http://192.168...`, la sesión no se guarda: hace falta https. Safari puede rechazarla también en `localhost`; no se probó.

Para borrar todo: `docker rm -f swipezen-db; docker network rm swipezen; docker volume rm swipezen-archivos`.

Detrás de un proxy con certificado propio, el certificado se pasa solo para construir y no queda en la imagen: `docker build --secret id=extra_ca,src=<archivo.crt> --build-arg HTTPS_PROXY=<proxy> -t swipezen .`

## Cuando algo falla

| Qué se ve | Qué revisar |
|---|---|
| No parte y dice "Variables de entorno inválidas" | Nombra la variable y qué le falta |
| No parte y dice `STORAGE_PROVIDER=s3 todavía no está disponible` | Usa `local` |
| `/api/v1/health` da 503 | La API está arriba y la base no contesta en 3 segundos. En Neon, revisa si se acabaron las horas del mes |
| La sesión se cierra al recargar | Se está abriendo por http, o la web y la API quedaron en dominios distintos |
| Todas las personas reciben "Demasiados intentos" | `TRUST_PROXY_HOPS` quedó corto: paso 5 |
| Un disco montado en `/data` no deja escribir | La imagen corre con el usuario 1000, no como root: la carpeta tiene que ser de ese usuario |

Para volver atrás, en Render elige un despliegue anterior y "Rollback". El código vuelve, pero las migraciones no se deshacen.

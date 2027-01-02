# Poner la demo en línea

Una sola imagen de Docker entrega la API y la web desde el mismo dominio. Tiene que ser así: la cookie de la sesión es `SameSite=Lax`, y con la web y la API en dominios distintos cada recarga cierra la sesión.

Hacen falta cuatro cosas: dónde correr la imagen, un Postgres, dónde guardar los archivos y, si se quiere recuperar contraseñas, un correo.

**Falta decidir** dónde se aloja y qué ofertas y cuentas se ven. Lo deciden Arnaldo y Felipe. Los pasos de abajo siguen la opción recomendada.

## Dónde alojarla

Datos consultados el 29 de diciembre de 2026. La salida de Render, sus tamaños de memoria y el precio de R2 se comprobaron en las páginas oficiales el 2 de enero de 2027.

**Cómo se consultaron:** desde la sesión en que se escribió esto no se podían abrir las páginas de precios, así que los datos salen de un buscador limitado al sitio oficial de cada servicio. Antes de crear una cuenta, abre el enlace y compara. "Sin comprobar" quiere decir que la búsqueda no lo respondió.

### La app

| Opción | Precio | Límites que importan | ¿Correo por SMTP? |
|---|---|---|---|
| [Render, gratis](https://render.com/docs/free) | $0 | 512 MB. 750 horas al mes. Se duerme a los 15 minutos sin visitas y tarda cerca de un minuto en despertar. Pierde los archivos locales al dormirse o reiniciarse, y no admite disco. 5 GB de salida al mes: al pasarse, sin tarjeta suspende el servicio hasta el mes siguiente, y con tarjeta cobra US$0,15 por GB | No por 25, 465 ni 587 |
| [Render, Starter](https://render.com/hosting/nodejs) | US$7 al mes, cobrado por segundo | 512 MB y 0,5 CPU. No se duerme. Disco aparte, a [US$0,25 por GB](https://render.com/articles/render-vs-aws-amplify-pricing-the-cost-of-an-always-on-worker), dato de una sola página | [Sí, por 465 y 587](https://render.com/articles/can-i-send-email-over-smtp-from-render) |
| [Railway, gratis](https://docs.railway.com/pricing/free-plan) | $0, con US$5 de uso al mes. Otra página del mismo sitio dice US$1 | Un proyecto con 3 servicios de hasta 0,5 GB. Se duerme a los 5 a 10 minutos. Volumen de 0,5 GB. Al gastar el crédito se detiene | [No, solo desde el plan Pro](https://docs.railway.com/networking/outbound-networking) |
| [Railway, Hobby](https://docs.railway.com/pricing/plans) | US$5 al mes, con US$5 de uso incluido | No se duerme. Volumen de 5 GB | No, solo desde el plan Pro, de US$20 |
| [Fly.io, gratis](https://docs.fly.io/about/free-plan) | US$5 de uso al mes, con tarjeta | Hasta 3 máquinas. Si el uso pasa de US$5, cobra el mes completo desde el primer centavo y sin tope. Sin tarjeta da US$1 por 7 días | Sin comprobar |
| [Koyeb, gratis](https://www.koyeb.com/docs/faqs/pricing) | $0 | Un servicio de 512 MB y 0,1 CPU. Se duerme tras una hora sin visitas. Sin volúmenes | Sin comprobar |
| [Google Cloud Run](https://cloud.google.com/run/pricing) | $0 hasta 180.000 vCPU-segundos, 360.000 GiB-segundos y 2 millones de peticiones al mes | Se apaga sin visitas. El disco no se conserva. Es la más larga de configurar | Sin comprobar |

La imagen usa unos 100 MB de memoria sin carga. Cada ingreso ocupa 64 MB mientras revisa la contraseña, y la API revisa hasta 4 a la vez. Las imágenes que sube la gente se limpian de a una, y una muy grande ocupa hasta 300 MB. Los topes por tipo de imagen están en [files.md](api/files.md).

Con 512 MB y 4 personas ingresando sin parar:

| Se subió | Resultado |
|---|---|
| 11 JPEG de 12 megapíxeles a la vez | Aguantó |
| 11 JPEG de 25 megapíxeles a la vez | Aguantó, casi sin margen |
| 11 PNG con transparencia de 18 megapíxeles a la vez | Aguantó, casi sin margen |
| 11 WebP con transparencia de 4 megapíxeles, casi su tope, a la vez | Aguantó, casi sin margen |
| 5 WebP sin transparencia de 12 megapíxeles, casi su tope, a la vez | Aguantó |

Las fotos de un teléfono suelen ser JPEG: para una demo, 512 MB alcanzan. Para dejarla abierta, sube a 2 GB (US$25 al mes). Render no vende 1 GB: salta de 512 MB (US$7) a 2 GB.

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
| [Cloudflare R2](https://developers.cloudflare.com/r2/pricing/) | $0 hasta 10 GB; después, US$0,0185 por GB al mes desde el 1 de enero de 2027 | 1 millón de escrituras y 10 millones de lecturas al mes. Bajar archivos no se cobra. [Hay que contratar R2](https://developers.cloudflare.com/r2/get-started/) aunque se use gratis; si pide tarjeta, sin comprobar |
| [Backblaze B2](https://www.backblaze.com/cloud-storage/pricing) | $0 hasta 10 GB; después, US$6,95 por TB al mes | Bajar es gratis hasta tres veces lo guardado. Si pide tarjeta, sin comprobar |
| [Supabase, gratis](https://supabase.com/pricing) | $0 | 1 GB, con la misma pausa de una semana |

### Correo

| Opción | Precio | Límites que importan |
|---|---|---|
| [Brevo](https://www.brevo.com/free-smtp-server/) | $0 | 300 correos al día. Revisan la cuenta antes de dejar enviar. Atiende también en el puerto 2525, que Render gratis no nombra entre los que bloquea |
| [Resend](https://resend.com/pricing) | $0 | 100 al día y 3.000 al mes. Si exige un dominio propio y qué puertos usa, sin comprobar |

### Recomendación

**Render gratis, Neon gratis y Cloudflare R2: US$0 al mes.** Neon se detiene en vez de cobrar cuando se acaba lo gratis, y Render dice que [no pide tarjeta](https://render.com/articles/platforms-with-a-real-free-tier-for-developers-in-2026); confírmenlo al crear la cuenta. Para asegurar los US$0, no pongan tarjeta en Render: con ella, pasarse de los 5 GB de salida se cobra. La base no vence, y pasarse a la imagen de otro servicio es cambiar variables.

El costo es la espera: la primera visita después de 15 minutos tarda cerca de un minuto. El día que la muestren, abran la página un rato antes, o suban el servicio a Starter (US$7 al mes, cobrado por segundo) y bájenlo después.

**Los archivos van a R2, con `STORAGE_PROVIDER=s3`.** Con `local`, Render gratis pierde los CV y las fotos cada vez que se duerme: las cuentas y las ofertas siguen, pero esos archivos dan 404. Pasar de `local` a `s3` no copia lo que ya se subió: conviene partir con `s3`. La API se probó con un S3 local, no con R2.

## Pasos

Los que dicen **tú** necesitan una cuenta, y no los hace Claude.

### 1. La base (tú)

1. Crea la cuenta en <https://neon.com> y un proyecto en `aws-us-east-1` (Virginia), la misma zona que usará la app.
2. En "Connect", **apaga "Connection pooling"** y copia la dirección. El host no debe tener `-pooler`: las migraciones no funcionan con esa.

Es `DATABASE_URL`. Trae la clave: no la pegues en un chat, un PR ni un archivo del repo.

### 2. Los archivos (tú)

1. En Cloudflare, activa R2 y crea un bucket privado, por ejemplo `swipezen-demo`. No actives el acceso público: ahí van los CV.
2. Crea un token con permiso "Object Read & Write" solo para ese bucket. El secreto se muestra una sola vez.

### 3. La app (tú)

1. Crea la cuenta en <https://render.com>, conecta GitHub y dale acceso solo a este repo. Como el repo es de Arnaldo, la autorización la da él.
2. "New", "Web Service", el repo, rama `main`. Lenguaje: **Docker**. Región: **Virginia**. Tipo: **Free**. El `Dockerfile` está en la raíz y no hay que escribir comandos.
3. Agrega las variables:

| Variable | Valor |
|---|---|
| `DATABASE_URL` | La de Neon, sin `-pooler` |
| `WEB_ORIGIN` | `https://<nombre>.onrender.com`, sin barra al final. Va en los enlaces de los correos. Se confirma en el punto 6. Para usar también la app Android, agrega `,https://localhost` al final |
| `JWT_ACCESS_SECRET` | Uno nuevo: `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `TRUST_PROXY_HOPS` | `1` para partir; se ajusta en el paso 5 |
| `MAIL_TRANSPORT` | `memory`, o `smtp` con las del paso 6 |
| `STORAGE_PROVIDER` | `s3`, con `S3_ENDPOINT` (`https://<id de la cuenta>.r2.cloudflarestorage.com`), `S3_REGION` (`auto`), `S3_BUCKET`, `S3_ACCESS_KEY_ID` y `S3_SECRET_ACCESS_KEY` |

No pongas `NODE_ENV`, `PORT`, `STORAGE_DIR` ni `WEB_DIST_DIR`: la imagen ya los trae, y `PORT` lo cambia Render.

4. En "Health Check Path" escribe `/api/v1/health` **solo con el tipo Free**. Esa ruta consulta la base, y en un servicio que no se duerme mantendría a Neon encendida las 720 horas del mes, sobre las 400 gratis. Con Starter, deja `/`.
5. Crea el servicio. Al partir, la imagen aplica las migraciones y recién después atiende. Si una falla, no parte. Render sigue entonces con la versión anterior, salvo en el primer despliegue: ahí no hay una anterior y la dirección queda sin servicio hasta arreglarlo. Qué hacer está en "Si una migración queda a medias".
6. Compara `WEB_ORIGIN` con la dirección que Render muestra arriba en el servicio. Si el nombre estaba tomado, Render le agrega algo. Si no son iguales, corrige la variable y vuelve a desplegar: con otra dirección, los enlaces de los correos llevan a un sitio que no es este.

### 4. Comprobar que quedó bien

```bash
URL=https://<nombre>.onrender.com
curl -i $URL/api/v1/health             # 200 {"status":"ok"}
curl -i $URL/api/v1/nada               # 404 con {"error":{"code":"NOT_FOUND",...}}
curl -sI $URL/ | grep -i cache-control # no-cache
```

Después, en el navegador: crea una cuenta, recarga y comprueba que sigue abierta. Sube una foto y comprueba que se ve.

### 5. Ajustar `TRUST_PROXY_HOPS`

Dice cuántos proxies hay entre internet y la API. Con uno de menos, el límite de 10 intentos lo comparten muchas personas, o cambia de un intento a otro. Con uno de más, cualquiera inventa su IP y se lo salta. No se encontró el número de Render en su documentación, así que hay que medirlo.

En Git Bash, macOS o Linux:

```bash
URL=https://<nombre>.onrender.com
intento() {
  curl -s -o /dev/null -w '%{http_code}' "$URL/api/v1/auth/login" -H 'Content-Type: application/json' \
    -d '{"email":"nadie@example.com","password":"no-existe-1"}' "$@"
}
for i in $(seq 40); do intento > /dev/null; done   # gasta el límite
for i in $(seq 10); do
  echo "normal $(intento)   inventada $(intento -H "X-Forwarded-For: 198.18.$((RANDOM % 256)).$((RANDOM % 256))")"
done
```

`429` es bloqueado y `401` es que dejó intentar. Parte con `TRUST_PROXY_HOPS=1`, corre todo dos veces y busca el resultado:

| `normal` | `inventada` | Qué significa | Qué hacer |
|---|---|---|---|
| Algún 401 | Cualquiera | Falta al menos uno: la API ve la IP de los proxies, que son varios y cambian | Sube 1 y repite |
| Siempre 429 | Siempre 429 | Todavía no se sabe: pasa con el valor correcto y también si falta uno y el proxy tiene una sola IP | Sube 1 y repite |
| Siempre 429 | Siempre 401 | Sobra uno: la IP inventada se salta el límite | **Baja 1. Ese es el valor** |
| Siempre 429 | Mezclado | La prueba quedó a medias | Repite sin cambiar nada |

- Después de cada cambio, espera a que termine el despliegue. Al reiniciarse, la API olvida los intentos anteriores.
- No te quedes con el primer valor que bloquea: hay que llegar a ver que la IP inventada se salta el límite y volver uno atrás. No dejes puesto el valor que sobra.
- Al terminar, corre la prueba una vez más con el valor final: las dos columnas deben dar siempre 429. Como dato extra, un teléfono con datos móviles debería poder entrar mientras tu computador está bloqueado. No decidas solo por eso.
- Si llegas a 5 y la IP inventada nunca se salta el límite, el servicio borra esa cabecera y este método no sirve. Vuelve a 1 y pregunta a su soporte cuántos proxies agrega.

Terminada la prueba, agrega la variable `AUTH_RATE_LIMIT` con `100` para la demo. Sin ella son 10 registros y 10 ingresos cada 15 minutos por IP. Quienes están en la misma red comparten IP: en una sala, la persona 11 queda fuera. La prueba de arriba supone 10, así que quita la variable si la vas a repetir.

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

El seed no corre en la imagen, a propósito. Si deciden usar sus datos, se carga desde una copia del repo en el mismo commit que está en línea, y después del primer despliegue, que es el que crea las tablas:

```bash
npm ci
[ -f .env ] || cp .env.example .env
DATABASE_URL='<la de Neon>' npm run db:seed
```

Además de `DATABASE_URL`, el seed exige `WEB_ORIGIN`, `JWT_ACCESS_SECRET` y `MAIL_TRANSPORT` con sus variables. No las usa, así que sirven las de `.env.example`. La `DATABASE_URL` escrita en el comando gana sobre la de `.env`, y no hace falta guardarla ahí. No definas `NODE_ENV=production`: el seed se niega a correr.

- **Sus cuentas usan `Demo1234!`, una contraseña publicada en el README.** Cualquiera podría entrar con ellas, cambiar los datos y ver lo que otras personas envíen a esas empresas. Sirve para mostrarla un rato, no para dejarla abierta y pedirle a la gente que suba su CV.
- El `.env` copiado trae `STORAGE_PROVIDER=local`: con el comando de arriba, los CV y las imágenes del seed quedan en tu computador, no en R2. Para que lleguen a R2, el último comando es este:

  ```bash
  DATABASE_URL='<la de Neon>' STORAGE_PROVIDER=s3 S3_REGION=auto \
    S3_ENDPOINT='https://<id de la cuenta>.r2.cloudflarestorage.com' S3_BUCKET='<el bucket>' \
    S3_ACCESS_KEY_ID='<id de la clave>' S3_SECRET_ACCESS_KEY='<el secreto>' npm run db:seed
  ```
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

Para borrar todo, la app primero, porque la red no se puede borrar mientras alguien la use:

```bash
docker rm -f -v swipezen-app swipezen-db
docker network rm swipezen
docker volume rm swipezen-archivos
```

Detrás de un proxy con certificado propio, el certificado se pasa solo para construir y no queda en la imagen: `docker build --secret id=extra_ca,src=<archivo.crt> --build-arg HTTPS_PROXY=<proxy> -t swipezen .`

## Cuando algo falla

| Qué se ve | Qué revisar |
|---|---|
| No parte y dice "Variables de entorno inválidas" | Nombra la variable y qué le falta |
| No parte y dice `P3009` | Una migración quedó a medias: más abajo |
| Subir o ver un archivo da error 500 | Las `S3_*`: que el bucket exista y que el token pueda leer, escribir y listar ese bucket |
| `/api/v1/health` da 503 | La API está arriba y la base no contesta en 3 segundos. En Neon, revisa si se acabaron las horas del mes |
| La sesión se cierra al recargar | Se está abriendo por http, o la web y la API quedaron en dominios distintos |
| Aparece "Demasiados intentos" al registrarse o ingresar | Sube `AUTH_RATE_LIMIT`: quienes comparten red comparten el límite. No subas `TRUST_PROXY_HOPS` sin la prueba del paso 5: con un número de más, cualquiera inventa su IP |
| Alguien pidió recuperar la contraseña y el correo no llegó | Si el servicio se apagó justo después del pedido, ese correo se pierde sin aviso: hay que pedirlo otra vez |
| Los enlaces de los correos llevan a otra dirección | `WEB_ORIGIN` no es la del servicio |
| Un disco montado en `/data` no deja escribir | La imagen corre con el usuario 1000, no como root: la carpeta tiene que ser de ese usuario |

Para volver atrás, en Render elige un despliegue anterior y "Rollback". El código vuelve, pero las migraciones no se deshacen.

### Si una migración queda a medias

En los registros aparece primero el error de la base, con `P3018`, y en cada intento siguiente `P3009`: Prisma no sigue mientras haya una migración marcada como fallida. Si el servicio se cortó a mitad de la migración, puede aparecer `P3009` sin un error antes: al apagarse, la imagen no espera a que la migración termine. Reiniciar no lo arregla. Desde una copia del repo, con `npm ci` hecho:

1. Mira cuál falló: `cd apps/api && DATABASE_URL='<la de Neon>' npx prisma migrate status`. El motivo está en los registros del primer intento.
2. Revisa en la base si alcanzó a cambiar algo. En Postgres, una migración que falla se deshace completa, salvo que su SQL maneje sus propias transacciones o use `CONCURRENTLY`.
3. Elige una:
   - **No quedó nada de ella, o lo deshiciste a mano.** Márcala como deshecha y arregla la causa. Con el despliegue siguiente se aplica de nuevo:
     `DATABASE_URL='<la de Neon>' npx prisma migrate resolve --rolled-back <nombre de la carpeta>`
   - **Terminaste a mano todos sus pasos.** Márcala como aplicada: `DATABASE_URL='<la de Neon>' npx prisma migrate resolve --applied <nombre de la carpeta>`. Si falta un paso, la app queda andando sobre una base incompleta.
4. Vuelve a desplegar.

`migrate resolve` solo cambia la anotación de Prisma, no las tablas. Si hay datos que importan, crea antes una rama de la base en Neon, que sirve de copia. No uses `db:reset`: borra todo. Más detalle, en la [guía de Prisma](https://www.prisma.io/docs/orm/prisma-migrate/workflows/patching-and-hotfixing).

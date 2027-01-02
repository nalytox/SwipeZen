# Archivos

Límites y visibilidad: C-06 y D-008 (`docs/coordinacion/`).

### GET /files/:id
- Rol: ninguno para `LOGO`, `COMPANY_IMAGE` y `JOB_IMAGE`. `CV` y `PHOTO`, con `Authorization: Bearer`, su dueño o un `EMPLOYER` con una postulación de ese candidato a una oferta suya en `PENDING`, `ACCEPTED` o `MATCH` (D-008):
  - `CV`: solo la versión con que se hizo esa postulación, aunque ya no sea la vigente.
  - `PHOTO`: la vigente del candidato.
  - Tras `REJECTED` o `WITHDRAWN` deja de verlos, salvo que otra postulación activa se los permita. Pausar o cerrar la oferta no quita el acceso. Borrarla rechaza a quienes estaban en `PENDING`, y con ellos se pierde; `ACCEPTED` y `MATCH` lo conservan.
- 200: el contenido del archivo, con su `Content-Type` y `Content-Length`, y además:

| Tipo | Cabeceras |
|---|---|
| `LOGO`, `COMPANY_IMAGE`, `JOB_IMAGE` | `Content-Disposition: inline` y `Cross-Origin-Resource-Policy: cross-origin`, para que un `<img>` de la web los cargue directo |
| `PHOTO` | `Content-Disposition: inline` y `Cache-Control: private, no-store` |
| `CV` | `Content-Disposition: attachment` con el nombre del archivo y `Cache-Control: private, no-store` |

- Errores: 401 UNAUTHENTICATED (`CV` o `PHOTO` sin sesión) · 403 FORBIDDEN (`CV` o `PHOTO` de otro usuario, sin una postulación que dé acceso) · 404 NOT_FOUND (no existe, el id está mal formado o el archivo ya no está en disco)
- Ejemplo:

```http
GET /api/v1/files/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK
Content-Type: application/pdf
Content-Length: 48213
Content-Disposition: attachment; filename="Curr?culum ?and?.pdf"; filename*=UTF-8''Curr%C3%ADculum%20%C3%91and%C3%BA.pdf
Cache-Control: private, no-store
```

## Dónde se guardan

En desarrollo, en la carpeta `STORAGE_DIR`. Con `STORAGE_PROVIDER=s3`, en un bucket S3 o compatible, con las variables `S3_*` de `.env.example`. El endpoint es el mismo en los dos casos: la API revisa el permiso y entrega el contenido, sin URL del bucket.

- El bucket se crea antes y queda privado. La clave necesita leer, escribir y borrar objetos, y también listar el bucket: sin eso, S3 responde 403 en vez de 404 por un archivo que falta, y la API daría 500.
- Cambiar de `local` a `s3` no copia los archivos que ya existen.
- Los tests usan un S3 simulado. Para correrlos también contra uno de verdad, por ejemplo RustFS en Docker:

```bash
docker run -d --name swipzen-s3 -p 127.0.0.1:9100:9000 -e RUSTFS_ACCESS_KEY=id-de-prueba -e RUSTFS_SECRET_KEY=secreto-de-prueba rustfs/rustfs
export S3_TEST_ENDPOINT=http://127.0.0.1:9100 S3_TEST_ACCESS_KEY_ID=id-de-prueba S3_TEST_SECRET_ACCESS_KEY=secreto-de-prueba
npm test -w @swipzen/api
docker rm -fv swipzen-s3
```

## Subir un archivo

No hay un endpoint general: cada módulo tiene el suyo, y todos comparten el formato y los errores que siguen.

- Body: `multipart/form-data` con un solo campo, `file`. Un segundo archivo o un campo de texto da 400.
- Límites: `CV`, PDF de hasta 5 MB; `PHOTO`, `LOGO`, `COMPANY_IMAGE` y `JOB_IMAGE`, JPG, PNG o WebP de hasta 3 MB. El tipo se decide por los primeros bytes, no por la extensión.
- Una imagen puede tener hasta 25 megapíxeles. Ningún lado puede pasar de 16.383 píxeles. Las que ocupan más memoria tienen un tope menor, y el mensaje de error dice cuál:

| Imagen | Megapíxeles |
|---|---|
| WebP | 12,5; con transparencia, 4,2 |
| PNG con transparencia, o JPEG CMYK | 18,75 |
| PNG de 16 bits por canal, a color | 12,5; con transparencia, 9,375 |

- Antes de guardar una imagen, la API la endereza y le quita los metadatos, que pueden decir dónde se tomó. Una animación queda en su primer cuadro. Vale también para `PHOTO`, aunque sea privada: la ven las empresas a las que esa persona postula. El CV se guarda tal como llega.
- Los límites de peso valen para el archivo que llega. Una imagen se vuelve a comprimir al limpiarla, y lo guardado puede pesar más de 3 MB.
- También se rechaza, como una imagen dañada, un archivo hecho para ocupar a la API: un JPEG de más de 100 pasadas o un WebP de más de 1000 cuadros. Una foto progresiva normal tiene unas 10 pasadas. Se cuentan las marcas de pasada o de cuadro en todo el archivo, también en los metadatos y después del final.
- La API abre las imágenes de a una, para no quedarse sin memoria ni frenar el ingreso. Si ya hay 10 esperando, responde 429 enseguida.
- Cada cuenta puede subir 30 archivos cada 15 minutos, sumando todos los tipos y también los intentos que fallan.
- `COMPANY_IMAGE`, la imagen de la empresa (D-028), se sube con `POST /employers/me/image` ([employers.md](employers.md)).
- Errores: 400 VALIDATION_ERROR (sin archivo, con el formulario mal armado, o una imagen dañada o con demasiados píxeles: el mensaje dice cuál) · 413 FILE_TOO_LARGE · 415 UNSUPPORTED_FILE_TYPE · 429 RATE_LIMITED

En la API, la ruta usa `upload(kind)`, siempre después de `requireRole`:

```ts
candidatesRouter.post('/me/photo', requireRole('CANDIDATE'), ...upload('PHOTO'), uploadPhoto)
```

`req.file` queda con `buffer` (en una imagen, ya limpia), `mimetype` (el real, no el que declaró el cliente) y `originalname`. El service se los pasa a `saveUpload`, que limpia el nombre, guarda el archivo y devuelve su fila de `files`. `cv.html` con un PDF adentro queda como `cv.html.pdf`: así, quien lo descarga siempre abre lo que es.

Si después de `saveUpload` falla el cambio en la base, el service llama a `discardUpload` con esa fila, para que el archivo nuevo no quede sin dueño. El archivo anterior se borra solo cuando la base ya confirmó el cambio.

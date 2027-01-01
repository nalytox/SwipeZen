# Archivos

Límites y visibilidad: C-06 y D-008 (`docs/coordinacion/`).

### GET /files/:id
- Rol: ninguno para `LOGO`, `COMPANY_IMAGE` y `JOB_IMAGE`. `CV` y `PHOTO`, con `Authorization: Bearer`, su dueño o un `EMPLOYER` con una postulación de ese candidato a una oferta suya en `PENDING`, `ACCEPTED` o `MATCH` (D-008):
  - `CV`: solo la versión con que se hizo esa postulación, aunque ya no sea la vigente.
  - `PHOTO`: la vigente del candidato.
  - Tras `REJECTED` o `WITHDRAWN` deja de verlos, salvo que otra postulación activa se los permita. Pausar, cerrar o borrar la oferta no quita el acceso.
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
- `COMPANY_IMAGE`, la imagen de la empresa (D-028), se sube con `POST /employers/me/image` ([employers.md](employers.md)).
- Errores: 400 VALIDATION_ERROR (sin archivo o con el formulario mal armado) · 413 FILE_TOO_LARGE · 415 UNSUPPORTED_FILE_TYPE

En la API, la ruta usa `upload(kind)`, siempre después de `requireRole`:

```ts
candidatesRouter.post('/me/photo', requireRole('CANDIDATE'), ...upload('PHOTO'), uploadPhoto)
```

`req.file` queda con `buffer`, `mimetype` (el real, no el que declaró el cliente) y `originalname`. El service se los pasa a `saveUpload`, que limpia el nombre, guarda el archivo y devuelve su fila de `files`. `cv.html` con un PDF adentro queda como `cv.html.pdf`: así, quien lo descarga siempre abre lo que es.

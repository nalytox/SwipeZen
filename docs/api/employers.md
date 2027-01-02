# Empresas

Rutas bajo `/api/v1/employers`. `EmployerProfileInput` y `EmployerProfile` están en `@swipzen/shared/employer`; `EmployerPublic`, en `@swipzen/shared/common` (C-03).

El contacto de la empresa (`contactEmail` y `phone`) solo sale en las respuestas de `/employers/me` y de lo que cuelga de ahí. Es el que ella escribió en su perfil, nunca el email de su cuenta (D-020). Para guardar el perfil hace falta al menos uno de los dos, porque con él la contacta quien haga Match. El que falte va en null.

La imagen de la empresa sale en todas las respuestas, en `imageFileId` e `imageShape`, y es la que muestra la tarjeta de cada una de sus ofertas (D-028). Vienen las dos o ninguna. La forma es `WIDE`, de 3 a 1, o `SQUARE`, de 1 a 1, y sirve para reservar el espacio antes de cargarla. Se sube ya recortada y se puede cambiar o quitar.

## Perfil

`EmployerProfileInput` es el body del `PUT`:

| Campo | Obligatorio | Regla |
|---|---|---|
| `companyName` | Sí | Hasta 120 caracteres |
| `description` | No | Hasta 2000 caracteres |
| `city`, `country` | No | Hasta 100 caracteres cada uno |
| `contactEmail` | Si no hay `phone` | Un email de hasta 254 caracteres. Se guarda en minúsculas |
| `phone` | Si no hay `contactEmail` | De 8 a 20 caracteres entre dígitos, espacios, guiones y paréntesis, con al menos 8 dígitos y un `+` opcional al inicio |
| `website` | No | Dirección completa, con `http://` o `https://`, hasta 300 caracteres |

Sin correo ni teléfono da 400, con el error en `contactEmail`.

Una cuenta que aún no llena su perfil recibe 404 con el mensaje "Completa el perfil de tu empresa." al pedirlo, al subir el logo y al subir o quitar la imagen.

## Endpoints

### GET /employers/me
- Rol: EMPLOYER
- 200: `EmployerProfile`
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (aún no llena su perfil, D-022)
- Ejemplo:

```http
GET /api/v1/employers/me
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
  "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
  "companyName": "Panadería Tres Hornos",
  "description": "Pan de masa madre para cafeterías y almacenes.",
  "city": "San Fernando",
  "country": "Chile",
  "website": "https://treshornos.example",
  "logoFileId": "7b0e1d52-3c8a-4f7e-8d14-5a9c2e6f0b31",
  "imageFileId": "3e9d5c80-2b1f-4a6d-9c37-8f4e1b0a7d52",
  "imageShape": "WIDE",
  "contactEmail": "personas@treshornos.example",
  "phone": "+56 9 0000 0000"
}
```

### PUT /employers/me
- Rol: EMPLOYER
- Body: `EmployerProfileInput`
- 200: `EmployerProfile`, también la primera vez, que es cuando nace el perfil (D-022)
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN
- Reemplaza el perfil completo: un campo que no llega, o que llega vacío, queda en null.
- No toca el logo ni la imagen. `logoFileId`, `imageFileId`, `imageShape` y cualquier otro campo que no sea del formulario se ignoran.
- Si cambia `companyName`, también cambia en las ofertas que llevaban el anterior, incluidas las cerradas y borradas. Una oferta con otro nombre lo conserva.
- Ejemplo:

```http
PUT /api/v1/employers/me
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "companyName": "Panadería Tres Hornos",
  "city": "San Fernando",
  "country": "Chile",
  "contactEmail": "personas@treshornos.example",
  "website": ""
}
```

```http
HTTP/1.1 200 OK

{
  "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
  "companyName": "Panadería Tres Hornos",
  "description": null,
  "city": "San Fernando",
  "country": "Chile",
  "website": null,
  "logoFileId": "7b0e1d52-3c8a-4f7e-8d14-5a9c2e6f0b31",
  "imageFileId": "3e9d5c80-2b1f-4a6d-9c37-8f4e1b0a7d52",
  "imageShape": "WIDE",
  "contactEmail": "personas@treshornos.example",
  "phone": null
}
```

### POST /employers/me/logo
- Rol: EMPLOYER
- Body: el formulario de [Subir un archivo](files.md#subir-un-archivo), con las reglas de `LOGO`
- 200: `EmployerProfile` con el `logoFileId` nuevo. La imagen se pide en `GET /files/:id`, sin sesión
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (aún no llena su perfil) · 413 FILE_TOO_LARGE · 415 UNSUPPORTED_FILE_TYPE · 429 RATE_LIMITED
- Si ya había un logo, lo borra: su `GET /files/:id` pasa a dar 404.
- Ejemplo:

```http
POST /api/v1/employers/me/logo
Authorization: Bearer <accessToken>
Content-Type: multipart/form-data; boundary=x

--x
Content-Disposition: form-data; name="file"; filename="logo.png"
Content-Type: image/png

<contenido de la imagen>
--x--
```

```http
HTTP/1.1 200 OK

{
  "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
  "companyName": "Panadería Tres Hornos",
  "description": null,
  "city": "San Fernando",
  "country": "Chile",
  "website": null,
  "logoFileId": "c94f2a17-6d3b-4e08-b5a1-0f7e8d2c6b93",
  "imageFileId": "3e9d5c80-2b1f-4a6d-9c37-8f4e1b0a7d52",
  "imageShape": "WIDE",
  "contactEmail": "personas@treshornos.example",
  "phone": null
}
```

### POST /employers/me/image
- Rol: EMPLOYER
- Query: `CompanyImageQuery`. `shape` es obligatoria: `WIDE` o `SQUARE`, según cómo viene recortada
- Body: el formulario de [Subir un archivo](files.md#subir-un-archivo), con las reglas de `COMPANY_IMAGE`
- 200: `EmployerProfile` con el `imageFileId` nuevo y su `imageShape`. La imagen se pide en `GET /files/:id`, sin sesión
- Errores: 400 VALIDATION_ERROR (forma ausente o inválida, sin archivo, o una imagen dañada o con demasiados píxeles) · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (aún no llena su perfil) · 413 FILE_TOO_LARGE · 415 UNSUPPORTED_FILE_TYPE · 429 RATE_LIMITED
- La forma va en la URL porque el formulario de subida no admite campos de texto. La API no mide la imagen: confía en la forma que recibe.
- Si ya había una imagen, la borra: su `GET /files/:id` pasa a dar 404.
- Ejemplo:

```http
POST /api/v1/employers/me/image?shape=SQUARE
Authorization: Bearer <accessToken>
Content-Type: multipart/form-data; boundary=x

--x
Content-Disposition: form-data; name="file"; filename="imagen.jpg"
Content-Type: image/jpeg

<contenido de la imagen>
--x--
```

```http
HTTP/1.1 200 OK

{
  "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
  "companyName": "Panadería Tres Hornos",
  "description": null,
  "city": "San Fernando",
  "country": "Chile",
  "website": null,
  "logoFileId": "c94f2a17-6d3b-4e08-b5a1-0f7e8d2c6b93",
  "imageFileId": "a16e4b7d-0c52-4f98-8e3b-6d2f9c1a5e74",
  "imageShape": "SQUARE",
  "contactEmail": "personas@treshornos.example",
  "phone": null
}
```

### DELETE /employers/me/image
- Rol: EMPLOYER
- 200: `EmployerProfile` con `imageFileId` e `imageShape` en null. Sin imagen responde lo mismo
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (aún no llena su perfil)
- Borra el archivo: su `GET /files/:id` pasa a dar 404.
- Ejemplo:

```http
DELETE /api/v1/employers/me/image
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
  "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
  "companyName": "Panadería Tres Hornos",
  "description": null,
  "city": "San Fernando",
  "country": "Chile",
  "website": null,
  "logoFileId": "c94f2a17-6d3b-4e08-b5a1-0f7e8d2c6b93",
  "imageFileId": null,
  "imageShape": null,
  "contactEmail": "personas@treshornos.example",
  "phone": null
}
```

### GET /employers/:id
- Rol: público
- 200: `EmployerPublic`, sin `contactEmail` ni `phone`
- Errores: 404 NOT_FOUND (no existe o el id está mal formado)
- `:id` es el del perfil de empresa, no el de la cuenta.
- Ejemplo:

```http
GET /api/v1/employers/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69
```

```http
HTTP/1.1 200 OK

{
  "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
  "companyName": "Panadería Tres Hornos",
  "description": null,
  "city": "San Fernando",
  "country": "Chile",
  "website": null,
  "logoFileId": "c94f2a17-6d3b-4e08-b5a1-0f7e8d2c6b93",
  "imageFileId": "3e9d5c80-2b1f-4a6d-9c37-8f4e1b0a7d52",
  "imageShape": "WIDE"
}
```

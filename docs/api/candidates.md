# Candidatos

Rutas bajo `/api/v1/candidates`, todas con rol CANDIDATE y siempre sobre los datos propios. Los esquemas están en `@swipzen/shared/candidate`.

`CandidateProfile` es lo que verá la empresa (`CandidateForEmployer`, C-03) más `phone` y `comunaCode`, que la empresa no recibe. No trae el email de la cuenta: ese viene en `GET /auth/me`.

## Perfil

`CandidateProfileInput` es el body del `PUT`:

| Campo | Obligatorio | Regla |
|---|---|---|
| `firstName`, `lastName` | Sí | Hasta 80 caracteres cada uno |
| `phone` | No | De 8 a 20 caracteres entre dígitos, espacios, guiones y paréntesis, con al menos 8 dígitos y un `+` opcional al inicio |
| `city`, `region`, `country` | No | Hasta 100 caracteres cada uno |
| `comunaCode` | No | Código de cinco dígitos de `COMUNAS` (`06101`). Sirve para filtrar ofertas por distancia (C-09) |
| `profession` | No | Hasta 120 caracteres |
| `areaOfInterest` | No | Un valor de `JOB_CATEGORIES` (D-025) |
| `skills` | No | Hasta 20 habilidades de hasta 40 caracteres, sin comas. Las repetidas se guardan una vez, sin distinguir mayúsculas |
| `bio` | No | Hasta 2000 caracteres |

Para postular hacen falta más campos que para guardar: los que revisa `isProfileComplete` (C-08).

Una cuenta que aún no llena su perfil recibe 404 con el mensaje "Completa tu perfil.", tanto al pedirlo como al agregar experiencia o formación, o al subir su foto o su CV.

## Experiencia y formación

| `ExperienceInput` | `EducationInput` | Obligatorio | Regla |
|---|---|---|---|
| `company`, `position` | `institution`, `degree` | Sí | Hasta 120 caracteres cada uno |
| `description` | | No | Hasta 2000 caracteres |
| | `field` | No | Hasta 120 caracteres |
| `startDate` | `startDate` | Sí | `AAAA-MM-DD`, desde 1900 y hasta diez años después del actual |
| `endDate` | `endDate` | No | Igual, y no anterior a `startDate`. En null, sigue en curso |

Las listas van de `startDate` más reciente a más antigua y, si empatan, primero la última que se creó. El perfil las trae en ese mismo orden.

## Foto y CV

El formato de una subida, los límites y sus errores están en [files.md](files.md). Los archivos se descargan con `GET /files/:id`, y quién los ve está en `files.md`.

- La foto es una sola: al subir otra, la anterior se borra.
- El CV guarda sus versiones. La última que se sube queda vigente (`isCurrent`) y las demás se conservan, porque una postulación apunta a la que estaba vigente al enviarla.

| `Resume` | Contenido |
|---|---|
| `id` | El de la versión |
| `fileId` | El archivo, para `GET /files/:id` |
| `originalName`, `size` | Nombre con que se subió y tamaño en bytes |
| `isCurrent` | `true` solo en la versión vigente |
| `createdAt` | Instante ISO en que se subió |

## Endpoints

### GET /candidates/me
- Rol: CANDIDATE
- 200: `CandidateProfile`
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (aún no llena su perfil, D-022)
- Ejemplo:

```http
GET /api/v1/candidates/me
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
  "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
  "firstName": "Camila",
  "lastName": "Rojas",
  "phone": "+56 9 0000 0000",
  "comunaCode": "06101",
  "city": "Rancagua",
  "region": null,
  "country": "Chile",
  "profession": "Contadora",
  "areaOfInterest": "Administración y finanzas",
  "skills": ["Excel", "Conciliación bancaria"],
  "bio": null,
  "photoFileId": null,
  "experiences": [
    {
      "id": "5d0c7f3e-1b2a-4c8d-9e6f-3a4b5c6d7e8f",
      "company": "Acme",
      "position": "Analista contable",
      "startDate": "2020-03-01",
      "endDate": null,
      "description": "Cierre mensual y conciliaciones."
    }
  ],
  "educations": [
    {
      "id": "8e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b",
      "institution": "Universidad de Prueba",
      "degree": "Contador auditor",
      "field": null,
      "startDate": "2015-03-01",
      "endDate": "2019-12-31"
    }
  ]
}
```

### PUT /candidates/me
- Rol: CANDIDATE
- Body: `CandidateProfileInput`
- 200: `CandidateProfile`, también la primera vez, que es cuando nace el perfil (D-022)
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN
- Reemplaza el formulario completo: un campo que no llega, o que llega vacío, queda en null, y `skills` en una lista vacía.
- No toca la foto, la experiencia ni la formación. `photoFileId` y cualquier otro campo que no sea del formulario se ignoran.
- Ejemplo:

```http
PUT /api/v1/candidates/me
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "firstName": "Camila",
  "lastName": "Rojas",
  "phone": "+56 9 0000 0000",
  "comunaCode": "06101",
  "city": "Rancagua",
  "country": "Chile",
  "profession": "Contadora",
  "areaOfInterest": "Administración y finanzas",
  "skills": ["Excel", "Conciliación bancaria"],
  "bio": ""
}
```

La respuesta es la misma del `GET`.

### GET /candidates/me/experiences
- Rol: CANDIDATE
- 200: `Experience[]`, vacía si aún no llena su perfil
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN
- Ejemplo:

```http
GET /api/v1/candidates/me/experiences
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

[
  {
    "id": "5d0c7f3e-1b2a-4c8d-9e6f-3a4b5c6d7e8f",
    "company": "Acme",
    "position": "Analista contable",
    "startDate": "2020-03-01",
    "endDate": null,
    "description": "Cierre mensual y conciliaciones."
  }
]
```

### POST /candidates/me/experiences
- Rol: CANDIDATE
- Body: `ExperienceInput`
- 201: `Experience`
- A lo más 50 por perfil. Pasado el tope, 400 VALIDATION_ERROR.
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (aún no llena su perfil)
- Ejemplo:

```http
POST /api/v1/candidates/me/experiences
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "company": "Acme",
  "position": "Analista contable",
  "startDate": "2020-03-01",
  "endDate": null,
  "description": "Cierre mensual y conciliaciones."
}
```

```http
HTTP/1.1 201 Created

{
  "id": "5d0c7f3e-1b2a-4c8d-9e6f-3a4b5c6d7e8f",
  "company": "Acme",
  "position": "Analista contable",
  "startDate": "2020-03-01",
  "endDate": null,
  "description": "Cierre mensual y conciliaciones."
}
```

### PUT /candidates/me/experiences/:id
- Rol: CANDIDATE
- Body: `ExperienceInput`. Reemplaza la experiencia completa: lo opcional que no llega queda en null
- 200: `Experience`
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no existe, es de otra persona o el id está mal formado)
- Ejemplo:

```http
PUT /api/v1/candidates/me/experiences/5d0c7f3e-1b2a-4c8d-9e6f-3a4b5c6d7e8f
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "company": "Acme",
  "position": "Analista contable",
  "startDate": "2020-03-01",
  "endDate": null,
  "description": "Cierre mensual y conciliaciones."
}
```

```http
HTTP/1.1 200 OK

{
  "id": "5d0c7f3e-1b2a-4c8d-9e6f-3a4b5c6d7e8f",
  "company": "Acme",
  "position": "Analista contable",
  "startDate": "2020-03-01",
  "endDate": null,
  "description": "Cierre mensual y conciliaciones."
}
```

### DELETE /candidates/me/experiences/:id
- Rol: CANDIDATE
- 204: sin contenido
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no existe, es de otra persona o el id está mal formado)
- Ejemplo:

```http
DELETE /api/v1/candidates/me/experiences/5d0c7f3e-1b2a-4c8d-9e6f-3a4b5c6d7e8f
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 204 No Content
```

### GET /candidates/me/educations
- Rol: CANDIDATE
- 200: `Education[]`, vacía si aún no llena su perfil
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN
- Ejemplo:

```http
GET /api/v1/candidates/me/educations
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

[
  {
    "id": "8e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b",
    "institution": "Universidad de Prueba",
    "degree": "Contador auditor",
    "field": null,
    "startDate": "2015-03-01",
    "endDate": "2019-12-31"
  }
]
```

### POST /candidates/me/educations
- Rol: CANDIDATE
- Body: `EducationInput`
- 201: `Education`
- A lo más 50 por perfil. Pasado el tope, 400 VALIDATION_ERROR.
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (aún no llena su perfil)
- Ejemplo:

```http
POST /api/v1/candidates/me/educations
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "institution": "Universidad de Prueba",
  "degree": "Contador auditor",
  "field": null,
  "startDate": "2015-03-01",
  "endDate": "2019-12-31"
}
```

```http
HTTP/1.1 201 Created

{
  "id": "8e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b",
  "institution": "Universidad de Prueba",
  "degree": "Contador auditor",
  "field": null,
  "startDate": "2015-03-01",
  "endDate": "2019-12-31"
}
```

### PUT /candidates/me/educations/:id
- Rol: CANDIDATE
- Body: `EducationInput`. Reemplaza la formación completa: lo opcional que no llega queda en null
- 200: `Education`
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no existe, es de otra persona o el id está mal formado)
- Ejemplo:

```http
PUT /api/v1/candidates/me/educations/8e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "institution": "Universidad de Prueba",
  "degree": "Contador auditor",
  "field": null,
  "startDate": "2015-03-01",
  "endDate": "2019-12-31"
}
```

```http
HTTP/1.1 200 OK

{
  "id": "8e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b",
  "institution": "Universidad de Prueba",
  "degree": "Contador auditor",
  "field": null,
  "startDate": "2015-03-01",
  "endDate": "2019-12-31"
}
```

### DELETE /candidates/me/educations/:id
- Rol: CANDIDATE
- 204: sin contenido
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no existe, es de otra persona o el id está mal formado)
- Ejemplo:

```http
DELETE /api/v1/candidates/me/educations/8e1f2a3b-4c5d-4e6f-8a7b-9c0d1e2f3a4b
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 204 No Content
```

### POST /candidates/me/photo
- Rol: CANDIDATE
- Body: `multipart/form-data` con la imagen en `file`: JPG, PNG o WebP de hasta 3 MB
- 200: `CandidateProfile`, con el `photoFileId` nuevo
- Errores: 400 VALIDATION_ERROR (sin archivo, o una imagen dañada o con demasiados píxeles) · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (aún no llena su perfil) · 413 FILE_TOO_LARGE · 415 UNSUPPORTED_FILE_TYPE · 429 RATE_LIMITED
- Ejemplo:

```http
POST /api/v1/candidates/me/photo
Authorization: Bearer <accessToken>
Content-Type: multipart/form-data; boundary=limite

--limite
Content-Disposition: form-data; name="file"; filename="foto.png"
Content-Type: image/png

<contenido del archivo>
--limite--
```

La respuesta es la misma del `GET /candidates/me`, con `photoFileId`.

### POST /candidates/me/resume
- Rol: CANDIDATE
- Body: `multipart/form-data` con el CV en `file`: PDF de hasta 5 MB
- 201: `Resume`, ya vigente
- Errores: 400 VALIDATION_ERROR (sin archivo) · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (aún no llena su perfil) · 413 FILE_TOO_LARGE · 415 UNSUPPORTED_FILE_TYPE · 429 RATE_LIMITED
- Ejemplo:

```http
POST /api/v1/candidates/me/resume
Authorization: Bearer <accessToken>
Content-Type: multipart/form-data; boundary=limite

--limite
Content-Disposition: form-data; name="file"; filename="cv.pdf"
Content-Type: application/pdf

<contenido del archivo>
--limite--
```

```http
HTTP/1.1 201 Created

{
  "id": "3b9d2c1e-6f4a-4d8b-8c7e-5a6b7c8d9e0f",
  "fileId": "9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d",
  "isCurrent": true,
  "originalName": "cv.pdf",
  "size": 48213,
  "createdAt": "2026-12-25T15:30:00.000Z"
}
```

### GET /candidates/me/resumes
- Rol: CANDIDATE
- 200: `Resume[]`, de la versión más nueva a la más antigua. Vacía si aún no sube un CV o no llena su perfil
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN
- Ejemplo:

```http
GET /api/v1/candidates/me/resumes
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

[
  {
    "id": "3b9d2c1e-6f4a-4d8b-8c7e-5a6b7c8d9e0f",
    "fileId": "9c8b7a6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d",
    "isCurrent": true,
    "originalName": "cv.pdf",
    "size": 48213,
    "createdAt": "2026-12-25T15:30:00.000Z"
  }
]
```

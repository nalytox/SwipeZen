# Postulaciones del candidato

Rutas bajo `/api/v1/applications`, todas con rol CANDIDATE. `ApplicationInput` y `ApplicationsQuery` están en `@swipzen/shared/candidate`; `ApplicationForCandidate`, en `@swipzen/shared/common`.

## Endpoints

### POST /applications
- Rol: CANDIDATE
- Body: `ApplicationInput`

| Campo | Regla |
|---|---|
| `jobOfferId` | Id de la oferta |
| `answers` | `{ questionId, answer }[]`, con `answer` en `true` (Sí) o `false` (No). Hasta 10, una por pregunta. Lista vacía si la oferta no tiene preguntas |
| `coverLetter` | Hasta 2000 caracteres (D-011). Vacía, en null o ausente se guarda en null |

- 201: `ApplicationForCandidate`, en `PENDING`
- Errores, en el orden en que se revisan: 401 UNAUTHENTICATED · 403 FORBIDDEN · 400 VALIDATION_ERROR (el body no cumple el esquema) · 409 APPLICATION_DUPLICATE (ya postuló, aunque la haya retirado o la empresa haya borrado la oferta) · 404 NOT_FOUND (la oferta no existe, está borrada o nunca se publicó) · 409 JOB_NOT_OPEN (pausada o cerrada) · 422 PROFILE_INCOMPLETE (sin perfil o sin el mínimo de C-08) · 422 RESUME_REQUIRED (sin CV vigente) · 400 VALIDATION_ERROR (falta una respuesta obligatoria o una pregunta es de otra oferta)
- Una pregunta opcional puede faltar. Responder "No" no impide postular.
- En `details`, cada obligatoria sin responder viene con `path: "answers"`, y cada pregunta de otra oferta, con `path: "answers.<índice>.questionId"`.
- Guarda el CV vigente y el texto de cada pregunta como estaban al postular.
- El swipe de esa oferta queda en `RIGHT`: se crea si no existía (D-014) y se cambia si estaba en `LEFT`. La oferta sale del feed y de Por completar.
- Se guarda todo o nada. Si la empresa está pausando o borrando la oferta en ese momento, espera a que termine y responde según cómo quedó.
- Ejemplo:

```http
POST /api/v1/applications
Authorization: Bearer <accessToken>
Content-Type: application/json

{
  "jobOfferId": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
  "answers": [{ "questionId": "c3b2a190-4d5e-4f60-9a7b-8c9d0e1f2a3b", "answer": true }],
  "coverLetter": "Me interesa trabajar con datos de reservas."
}
```

```http
HTTP/1.1 201 Created

{
  "id": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  "status": "PENDING",
  "submittedAt": "2026-12-27T15:04:05.000Z",
  "decidedAt": null,
  "jobOffer": {
    "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
    "title": "Analista de datos",
    "companyName": "Nube Canela Software",
    "logoFileId": null,
    "companyImageFileId": "5e8b1c2d-7a6f-4c3b-9d2e-8f1a0b9c7d6e",
    "companyImageShape": "WIDE",
    "imageFileId": null,
    "location": "Rancagua",
    "modality": "HYBRID",
    "contractType": "Indefinido",
    "category": "Tecnología y datos",
    "salaryMin": 1200000,
    "salaryMax": 1500000,
    "salaryCurrency": "CLP",
    "summary": "Vas a ordenar los datos de reservas y convertirlos en reportes.",
    "publishedAt": "2026-12-24T15:04:05.000Z"
  }
}
```

```http
HTTP/1.1 400 Bad Request

{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Los datos enviados no son válidos.",
    "details": [{ "path": "answers", "message": "Falta responder: ¿Tienes experiencia con SQL?" }]
  }
}
```

### GET /applications/mine
- Rol: CANDIDATE
- Query: `ApplicationsQuery`. `status` es opcional: `PENDING`, `ACCEPTED`, `REJECTED`, `WITHDRAWN` o `MATCH`. Se manda una sola vez
- 200: `ApplicationForCandidate[]`, solo las propias, de la más reciente a la más antigua y sin paginar. Sin perfil, lista vacía
- Errores: 400 VALIDATION_ERROR (`status` vacío, repetido o que no existe) · 401 UNAUTHENTICATED · 403 FORBIDDEN
- Incluye las de ofertas pausadas, cerradas o borradas. Si la empresa borra la oferta, las que estaban en `PENDING` quedan en `REJECTED`.
- Ejemplo:

```http
GET /api/v1/applications/mine?status=PENDING
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

[
  {
    "id": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
    "status": "PENDING",
    "submittedAt": "2026-12-27T15:04:05.000Z",
    "decidedAt": null,
    "jobOffer": {
      "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
      "title": "Analista de datos",
      "companyName": "Nube Canela Software",
      "logoFileId": null,
      "companyImageFileId": "5e8b1c2d-7a6f-4c3b-9d2e-8f1a0b9c7d6e",
      "companyImageShape": "WIDE",
      "imageFileId": null,
      "location": "Rancagua",
      "modality": "HYBRID",
      "contractType": "Indefinido",
      "category": "Tecnología y datos",
      "salaryMin": 1200000,
      "salaryMax": 1500000,
      "salaryCurrency": "CLP",
      "summary": "Vas a ordenar los datos de reservas y convertirlos en reportes.",
      "publishedAt": "2026-12-24T15:04:05.000Z"
    }
  }
]
```

### GET /applications/:id
- Rol: CANDIDATE
- 200: `ApplicationForCandidate`, también si la oferta está pausada, cerrada o borrada
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no existe, es de otra persona o el id está mal formado)
- Ejemplo:

```http
GET /api/v1/applications/9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
  "id": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  "status": "PENDING",
  "submittedAt": "2026-12-27T15:04:05.000Z",
  "decidedAt": null,
  "jobOffer": {
    "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
    "title": "Analista de datos",
    "companyName": "Nube Canela Software",
    "logoFileId": null,
    "companyImageFileId": "5e8b1c2d-7a6f-4c3b-9d2e-8f1a0b9c7d6e",
    "companyImageShape": "WIDE",
    "imageFileId": null,
    "location": "Rancagua",
    "modality": "HYBRID",
    "contractType": "Indefinido",
    "category": "Tecnología y datos",
    "salaryMin": 1200000,
    "salaryMax": 1500000,
    "salaryCurrency": "CLP",
    "summary": "Vas a ordenar los datos de reservas y convertirlos en reportes.",
    "publishedAt": "2026-12-24T15:04:05.000Z"
  }
}
```

### POST /applications/:id/withdraw
- Rol: CANDIDATE. Sin body
- 200: `ApplicationForCandidate`, ya en `WITHDRAWN`
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no existe, es de otra persona o el id está mal formado) · 409 INVALID_TRANSITION (está en `REJECTED`, `WITHDRAWN` o `MATCH`)
- Sirve desde `PENDING` y `ACCEPTED` (C-01), también si la oferta está pausada, cerrada o borrada.
- Es definitivo: no se puede volver a postular a esa oferta, que tampoco vuelve al feed ni a Por completar.
- Conserva las respuestas, la carta, el CV y `decidedAt`.
- Si la empresa la rechaza en ese momento, espera a que termine y responde 409.
- Ejemplo:

```http
POST /api/v1/applications/9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d/withdraw
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
  "id": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  "status": "WITHDRAWN",
  "submittedAt": "2026-12-27T15:04:05.000Z",
  "decidedAt": null,
  "jobOffer": {
    "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
    "title": "Analista de datos",
    "companyName": "Nube Canela Software",
    "logoFileId": null,
    "companyImageFileId": "5e8b1c2d-7a6f-4c3b-9d2e-8f1a0b9c7d6e",
    "companyImageShape": "WIDE",
    "imageFileId": null,
    "location": "Rancagua",
    "modality": "HYBRID",
    "contractType": "Indefinido",
    "category": "Tecnología y datos",
    "salaryMin": 1200000,
    "salaryMax": 1500000,
    "salaryCurrency": "CLP",
    "summary": "Vas a ordenar los datos de reservas y convertirlos en reportes.",
    "publishedAt": "2026-12-24T15:04:05.000Z"
  }
}
```

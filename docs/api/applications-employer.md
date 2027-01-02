# Postulaciones para la empresa

Rutas bajo `/api/v1/employer`, todas con rol EMPLOYER. `ApplicantsQuery` y `ReviewInput` están en `@swipzen/shared/employer`; `ApplicationForEmployer` y `Paginated`, en `@swipzen/shared/common`.

El correo y el teléfono del candidato no salen de estas rutas: se entregan con el Match (C-04).

## Endpoints

### GET /employer/jobs/:id/applications
- Rol: EMPLOYER
- Query: `ApplicantsQuery`

| Campo | Regla |
|---|---|
| `status` | Opcional: `PENDING`, `ACCEPTED`, `REJECTED`, `WITHDRAWN` o `MATCH`. Sin él vienen todos |
| `cursor` | Opcional: el `nextCursor` de la página anterior |

- 200: `Paginated<ApplicationForEmployer>`, 10 por página, de quien postuló primero a quien postuló último
- Errores: 400 VALIDATION_ERROR (`status` o `cursor` inválidos) · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (la oferta no existe, es de otra empresa, está borrada o el id está mal formado)
- El cursor recuerda la fecha y el id de la última postulación de la página. Si esa cambia de estado antes de pedir la siguiente, no se salta ni se repite ninguna.
- `answers` viene en el orden de las preguntas; `experiences` y `educations`, de la más nueva a la más antigua.
- El perfil del candidato es el actual. `resumeFileId` es el CV con el que postuló.
- `resumeFileId` y `photoFileId` se piden en `GET /files/:id`, que aplica D-008: tras un rechazo o un retiro puede responder 403.
- Ejemplo:

```http
GET /api/v1/employer/jobs/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69/applications?status=PENDING
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
  "items": [
    {
      "id": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
      "status": "PENDING",
      "submittedAt": "2026-12-27T15:04:05.000Z",
      "decidedAt": null,
      "coverLetter": "Me interesa trabajar con datos de reservas.",
      "resumeFileId": "7d2e9f10-3b4c-4d5e-8f6a-0b1c2d3e4f5a",
      "answers": [
        {
          "questionId": "c3b2a190-4d5e-4f60-9a7b-8c9d0e1f2a3b",
          "questionText": "¿Tienes experiencia con SQL?",
          "answer": true
        }
      ],
      "candidate": {
        "id": "4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d",
        "firstName": "Maira",
        "lastName": "Solbrisa",
        "city": "Rancagua",
        "region": "O'Higgins",
        "country": "Chile",
        "profession": "Analista",
        "areaOfInterest": "Tecnología y datos",
        "skills": ["SQL", "Excel"],
        "bio": "Me gusta ordenar datos.",
        "photoFileId": null,
        "experiences": [
          {
            "id": "1a2b3c4d-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
            "company": "Vivero Lomalarga",
            "position": "Analista de inventario",
            "startDate": "2024-03-01",
            "endDate": null,
            "description": "Reportes semanales de stock."
          }
        ],
        "educations": [
          {
            "id": "6f5e4d3c-2b1a-4f9e-8d7c-6b5a4f3e2d1c",
            "institution": "Instituto Cerro Claro",
            "degree": "Ingeniería en Informática",
            "field": null,
            "startDate": "2019-03-01",
            "endDate": "2023-12-15"
          }
        ]
      },
      "jobOffer": {
        "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
        "title": "Analista de datos"
      }
    }
  ],
  "nextCursor": null
}
```

### GET /employer/applications
- Rol: EMPLOYER
- Query: `ApplicantsQuery`, como en la anterior
- 200: `Paginated<ApplicationForEmployer>` con las de todas sus ofertas, también las borradas, 10 por página, de quien postuló último a quien postuló primero. Vacía si aún no tiene perfil u ofertas
- Errores: 400 VALIDATION_ERROR (`status` o `cursor` inválidos) · 401 UNAUTHENTICATED · 403 FORBIDDEN
- El cursor no sirve en la ruta anterior, que va en el otro orden.
- "Por confirmar" la pide con `status=ACCEPTED`. Incluye las de ofertas borradas porque esas personas todavía pueden confirmar.
- Ejemplo:

```http
GET /api/v1/employer/applications?status=ACCEPTED
Authorization: Bearer <accessToken>
```

La respuesta tiene la misma forma que la anterior.

### GET /employer/applications/:id
- Rol: EMPLOYER
- 200: `ApplicationForEmployer`, en cualquier estado y también si la oferta se borró (D-008)
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no existe, es de una oferta de otra empresa o el id está mal formado)
- Ejemplo:

```http
GET /api/v1/employer/applications/9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
  "id": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  "status": "ACCEPTED",
  "submittedAt": "2026-12-27T15:04:05.000Z",
  "decidedAt": "2026-12-28T12:30:00.000Z",
  "coverLetter": null,
  "resumeFileId": "7d2e9f10-3b4c-4d5e-8f6a-0b1c2d3e4f5a",
  "answers": [],
  "candidate": {
    "id": "4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d",
    "firstName": "Maira",
    "lastName": "Solbrisa",
    "city": "Rancagua",
    "region": null,
    "country": "Chile",
    "profession": "Analista",
    "areaOfInterest": null,
    "skills": [],
    "bio": null,
    "photoFileId": null,
    "experiences": [],
    "educations": []
  },
  "jobOffer": {
    "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
    "title": "Analista de datos"
  }
}
```

### POST /employer/applications/:id/review
- Rol: EMPLOYER
- Body: `ReviewInput`

| Campo | Regla |
|---|---|
| `decision` | Obligatorio: `ACCEPT` o `REJECT` |

- 200: `ApplicationForEmployer` actualizada, con `status` `ACCEPTED` o `REJECTED` y `decidedAt`
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no existe, es de una oferta de otra empresa o el id está mal formado) · 409 ALREADY_REVIEWED (ya se había evaluado, aunque la persona se haya retirado después) · 409 INVALID_TRANSITION (la persona retiró la postulación antes de la evaluación)
- La decisión es definitiva. De dos que llegan a la vez se guarda una y la otra recibe ALREADY_REVIEWED.
- Al borrar una oferta, sus postulaciones en `PENDING` quedan rechazadas, así que evaluarlas después da ALREADY_REVIEWED. Si el borrado y la evaluación llegan a la vez, vale el que toma primero la oferta.
- Ejemplo:

```http
POST /api/v1/employer/applications/9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d/review
Authorization: Bearer <accessToken>

{ "decision": "REJECT" }
```

La respuesta tiene la misma forma que la de `GET /employer/applications/:id`, con `"status": "REJECTED"`.

```http
HTTP/1.1 409 Conflict

{ "error": { "code": "ALREADY_REVIEWED", "message": "Esta postulación ya fue evaluada." } }
```

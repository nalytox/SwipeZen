# Postulaciones del candidato

Rutas bajo `/api/v1/applications`, todas con rol CANDIDATE. `ApplicationInput` está en `@swipzen/shared/candidate`; `ApplicationForCandidate`, en `@swipzen/shared/common`.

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
- Errores, en el orden en que se revisan: 401 UNAUTHENTICATED · 403 FORBIDDEN · 400 VALIDATION_ERROR (el body no cumple el esquema) · 404 NOT_FOUND (la oferta no existe, está borrada o nunca se publicó) · 409 APPLICATION_DUPLICATE (ya postuló, aunque la haya retirado) · 409 JOB_NOT_OPEN (pausada o cerrada) · 422 PROFILE_INCOMPLETE (sin perfil o sin el mínimo de C-08) · 422 RESUME_REQUIRED (sin CV vigente) · 400 VALIDATION_ERROR (falta una respuesta obligatoria o una pregunta es de otra oferta)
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

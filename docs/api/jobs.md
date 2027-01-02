# Ofertas de la empresa

Rutas bajo `/api/v1/employer/jobs`. Los esquemas están en `@swipzen/shared/employer`.

Todas exigen `Authorization: Bearer <accessToken>` de una cuenta EMPLOYER. Una empresa solo llega a sus propias ofertas: en las rutas con `:id`, una ajena, una borrada, una que no existe y un id mal formado dan el mismo 404, y la lista no las trae.

## Contenido de una oferta

`JobOfferInput` es el body para crear y para editar:

| Campo | Obligatorio | Regla |
|---|---|---|
| `title`, `location` | Sí | Hasta 120 caracteres |
| `companyName` | No | Hasta 120 caracteres. Si falta, toma el nombre del perfil de la empresa |
| `modality` | Sí | `ONSITE`, `HYBRID` o `REMOTE` |
| `comunaCode` | Si es `ONSITE` o `HYBRID` | Código oficial de una comuna de `COMUNAS`, con sus cinco dígitos: `06101` y no `6101`. En una `REMOTE` es opcional, y si viene se guarda |
| `contractType` | Sí | Uno de `CONTRACT_TYPES` |
| `workSchedule` | Sí | Una de `WORK_SCHEDULES` |
| `experienceLevel` | Sí | Uno de `EXPERIENCE_LEVELS` |
| `educationLevel` | No | Uno de `EDUCATION_LEVELS`. En null, la oferta no pide estudios |
| `language` | No | Uno de `LANGUAGES`. En null, no pide otro idioma |
| `isInclusive` | No | `true` si está abierta a inclusión laboral. Si falta, queda en `false` |
| `category` | Sí | Una de `JOB_CATEGORIES` |
| `salaryMin`, `salaryMax` | No | Enteros de 1 a 1.000.000.000. Puede venir uno solo; si vienen los dos, el mínimo no supera al máximo |
| `salaryCurrency` | Si hay sueldo | Código de tres letras, por ejemplo `CLP` |
| `summary` | Sí | Hasta 300 caracteres |
| `sectionExperience`, `sectionProfile`, `sectionResponsibilities` | Sí | Experiencia, Perfil y Funciones, hasta 3000 caracteres cada una |
| `sectionBenefits` | No | Qué ofrecemos, hasta 3000 caracteres |

- Las listas y `COMUNAS` están en `@swipzen/shared/common` (D-025, D-028). Se envía y se guarda el texto en español, por ejemplo `Plazo fijo`.
- `location` es el texto que ve el candidato; `comunaCode` sirve para medir la distancia.
- Un campo opcional que no llega o que llega vacío queda en null, salvo `companyName` e `isInclusive`.
- Cualquier otro campo se ignora. El estado solo cambia con el `PATCH`, y el dueño, las fechas y la imagen no se editan aquí.

Las respuestas que traen una oferta completa son `JobOfferForEmployer`: ese mismo contenido más `id`, `imageFileId`, `status`, `publishedAt`, `questions` y `areQuestionsLocked`.

- `questions` son las preguntas Sí/No, en orden: `{ id, text, position, isRequired }[]`. Solo cambian con el `PUT` de preguntas.
- `areQuestionsLocked` es `true` si la oferta tiene una o más postulaciones, en cualquier estado.

Una oferta anterior a D-028 puede traer un `contractType` fuera de la lista y `comunaCode`, `workSchedule` y `experienceLevel` en null. Al editarla rigen las reglas de la tabla.

## Estados

Una oferta nace en `DRAFT`. Estos son los cambios que permite D-010:

| Desde | Hacia |
|---|---|
| `DRAFT` | `ACTIVE`, `CLOSED` |
| `ACTIVE` | `PAUSED`, `CLOSED` |
| `PAUSED` | `ACTIVE`, `CLOSED` |
| `CLOSED` | Ninguno: es final |

- Cualquier otro cambio da 409 INVALID_JOB_STATUS, también pedir el estado que ya tiene.
- `publishedAt` se fija la primera vez que pasa a `ACTIVE` y no cambia más. Un borrador que se cierra sin publicarse lo deja en null.
- `canChangeJobStatus(from, to)` y `JOB_STATUS_TRANSITIONS` son esta misma tabla en código, para que la web muestre solo las acciones posibles.

## Endpoints

### GET /employer/jobs
- Rol: EMPLOYER
- 200: `JobOfferSummary[]`, solo las propias y sin las borradas, de la creada más recientemente a la más antigua y sin paginar. Sin perfil de empresa, lista vacía
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN
- `counts` trae siempre los cinco estados de postulación, en 0 los que no tienen. `MATCH` es el número de Matches (D-001).
- Ejemplo:

```http
GET /api/v1/employer/jobs
Authorization: Bearer eyJhbGciOi...
```

```http
HTTP/1.1 200 OK

[
  {
    "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
    "title": "Analista de datos",
    "status": "ACTIVE",
    "counts": { "PENDING": 3, "ACCEPTED": 1, "REJECTED": 2, "WITHDRAWN": 0, "MATCH": 1 }
  }
]
```

### POST /employer/jobs
- Rol: EMPLOYER
- Body: `JobOfferInput`
- 201: `JobOfferForEmployer`, siempre en `DRAFT`
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (la empresa aún no llena su perfil, y el mensaje lo dice) · 429 RATE_LIMITED
- A lo más 30 ofertas nuevas por cuenta cada 15 minutos. Un body que no pasa la validación no cuenta.
- Ejemplo:

```http
POST /api/v1/employer/jobs
Authorization: Bearer eyJhbGciOi...
Content-Type: application/json

{
  "title": "Analista de datos",
  "location": "Rancagua",
  "comunaCode": "06101",
  "modality": "HYBRID",
  "contractType": "Indefinido",
  "workSchedule": "Completa",
  "experienceLevel": "1 a 3 años",
  "educationLevel": "Técnicos",
  "category": "Tecnología y datos",
  "salaryMin": 1200000,
  "salaryMax": 1500000,
  "salaryCurrency": "CLP",
  "summary": "Vas a ordenar los datos de reservas y convertirlos en reportes.",
  "sectionExperience": "Un año con SQL.",
  "sectionProfile": "Explicas lo técnico en simple.",
  "sectionResponsibilities": "Preparar los reportes de cada semana."
}
```

```http
HTTP/1.1 201 Created

{
  "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
  "title": "Analista de datos",
  "companyName": "Nube Canela Software",
  "imageFileId": null,
  "location": "Rancagua",
  "comunaCode": "06101",
  "modality": "HYBRID",
  "contractType": "Indefinido",
  "workSchedule": "Completa",
  "experienceLevel": "1 a 3 años",
  "educationLevel": "Técnicos",
  "language": null,
  "isInclusive": false,
  "category": "Tecnología y datos",
  "salaryMin": 1200000,
  "salaryMax": 1500000,
  "salaryCurrency": "CLP",
  "summary": "Vas a ordenar los datos de reservas y convertirlos en reportes.",
  "sectionExperience": "Un año con SQL.",
  "sectionProfile": "Explicas lo técnico en simple.",
  "sectionResponsibilities": "Preparar los reportes de cada semana.",
  "sectionBenefits": null,
  "status": "DRAFT",
  "publishedAt": null,
  "questions": [],
  "areQuestionsLocked": false
}
```

### GET /employer/jobs/:id
- Rol: EMPLOYER, dueño de la oferta
- 200: `JobOfferForEmployer`, en cualquier estado
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND
- Ejemplo:

```http
GET /api/v1/employer/jobs/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69
Authorization: Bearer eyJhbGciOi...
```

```http
HTTP/1.1 200 OK

{ "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69", "title": "Analista de datos", "status": "DRAFT", "publishedAt": null, ... }
```

### PUT /employer/jobs/:id
- Rol: EMPLOYER, dueño de la oferta
- Body: `JobOfferInput`
- 200: `JobOfferForEmployer`
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND
- Reemplaza el contenido completo: lo opcional que no llega queda en null, salvo `companyName`, que vuelve al nombre del perfil, e `isInclusive`, que vuelve a `false`.
- Se puede editar en cualquier estado, y no cambia el estado, `publishedAt` ni la imagen.
- Ejemplo, que quita el sueldo y pasa la oferta a remota:

```http
PUT /api/v1/employer/jobs/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69
Authorization: Bearer eyJhbGciOi...
Content-Type: application/json

{
  "title": "Analista de datos junior",
  "location": "Rancagua",
  "modality": "REMOTE",
  "contractType": "Indefinido",
  "workSchedule": "Completa",
  "experienceLevel": "Sin experiencia",
  "category": "Tecnología y datos",
  "summary": "Vas a ordenar los datos de reservas.",
  "sectionExperience": "No pedimos experiencia previa.",
  "sectionProfile": "Explicas lo técnico en simple.",
  "sectionResponsibilities": "Preparar los reportes de cada semana.",
  "sectionBenefits": "Horario flexible."
}
```

```http
HTTP/1.1 200 OK

{ "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69", "title": "Analista de datos junior", "comunaCode": null, "salaryMin": null, "salaryMax": null, "salaryCurrency": null, "status": "DRAFT", ... }
```

### PUT /employer/jobs/:id/questions
- Rol: EMPLOYER, dueño de la oferta
- Body: `JobQuestionsInput`, `{ questions: { text, isRequired }[] }`. Hasta 10 preguntas (D-011), cada `text` de 1 a 200 caracteres, sin contar los espacios de las puntas. `isRequired` queda en `true` si falta
- 200: `JobOfferForEmployer`
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND · 409 QUESTIONS_LOCKED (la oferta ya tiene una postulación, en cualquier estado)
- Reemplaza la lista completa: las posiciones van de 1 a n en el orden recibido y los `id` son nuevos en cada llamada. Una lista vacía las borra todas.
- Si alguien está postulando en ese momento, espera a que termine y responde 409.
- Ejemplo:

```http
PUT /api/v1/employer/jobs/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69/questions
Authorization: Bearer eyJhbGciOi...
Content-Type: application/json

{
  "questions": [
    { "text": "¿Tienes experiencia con SQL?" },
    { "text": "¿Puedes partir este mes?", "isRequired": false }
  ]
}
```

```http
HTTP/1.1 200 OK

{
  "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69",
  "title": "Analista de datos",
  "questions": [
    { "id": "8a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d", "text": "¿Tienes experiencia con SQL?", "position": 1, "isRequired": true },
    { "id": "1f2e3d4c-5b6a-4978-8695-a4b3c2d1e0f9", "text": "¿Puedes partir este mes?", "position": 2, "isRequired": false }
  ],
  "areQuestionsLocked": false,
  ...
}
```

### PATCH /employer/jobs/:id/status
- Rol: EMPLOYER, dueño de la oferta
- Body: `JobStatusInput`
- 200: `JobOfferForEmployer`
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND · 409 INVALID_JOB_STATUS (el cambio no está en la tabla, u otra petición la cambió primero)
- Ejemplo:

```http
PATCH /api/v1/employer/jobs/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69/status
Authorization: Bearer eyJhbGciOi...
Content-Type: application/json

{ "status": "ACTIVE" }
```

```http
HTTP/1.1 200 OK

{ "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69", "title": "Analista de datos", "status": "ACTIVE", "publishedAt": "2026-12-24T15:04:05.000Z", ... }
```

### DELETE /employer/jobs/:id
- Rol: EMPLOYER, dueño de la oferta
- 204. Después, su id da 404 en todas estas rutas
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND
- Sin postulaciones, la elimina con sus preguntas y sus swipes.
- Con postulaciones, aunque estén rechazadas o retiradas, la deja en `CLOSED` y marcada con `deleted_at`: sale del mazo y las postulaciones se conservan.
- Las que estaban en `PENDING` pasan a `REJECTED` en la misma transacción, como un rechazo normal: la persona recibe respuesta y la empresa deja de ver su CV y su foto (D-008). Las demás no cambian: una `ACCEPTED` todavía se puede confirmar y los Matches siguen.
- Si alguien está postulando, retirándose o siendo evaluado en ese momento, espera a que termine y decide según cómo quedó.
- Ejemplo:

```http
DELETE /api/v1/employer/jobs/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69
Authorization: Bearer eyJhbGciOi...
```

```http
HTTP/1.1 204 No Content
```

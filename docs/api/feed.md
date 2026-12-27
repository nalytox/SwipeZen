# Explorar ofertas

Rutas bajo `/api/v1/feed` y `/api/v1/jobs`, todas con rol CANDIDATE. Los filtros y el swipe están en `@swipzen/shared/candidate`; `JobOfferCard`, `JobOfferPublic` y `Paginated`, en `@swipzen/shared/common`.

El feed trae las ofertas `ACTIVE`, sin borrar, que esa persona aún no desliza. Van de la más nueva a la más antigua. Una cuenta que aún no llena su perfil las ve todas, pero no puede deslizar.

## Filtros

`FeedFilters` es la query de los dos `GET` del feed. Todos son opcionales, y una oferta tiene que cumplir los que lleguen.

| Parámetro | Regla | Deja |
|---|---|---|
| `modality` | `ONSITE`, `HYBRID` o `REMOTE`. Se repite para pedir varias: `?modality=HYBRID&modality=REMOTE` | Las que tienen alguna de esas modalidades |
| `category` | Un valor de `JOB_CATEGORIES` (D-025) | Las de esa categoría |
| `salaryFrom` | Entero de 1 a 1.000.000.000, solo dígitos. Exige `salaryCurrency` | Las que llegan a ese sueldo en esa moneda |
| `salaryCurrency` | Código de tres letras, por ejemplo `CLP` | Sola no filtra |
| `withSalary` | `true` o `false` | Con `true`, las que publican mínimo o máximo. `false` no filtra |
| `publishedAfter` | Fecha y hora en UTC, terminada en `Z`, desde 1900 | Las publicadas en ese instante o después |
| `distanceKm` | `5`, `10`, `25`, `50` o `100`. Exige `comunaCode` | Las que quedan a esa distancia o menos de la comuna, y todas las remotas |
| `comunaCode` | Código oficial de cinco dígitos, de `COMUNAS`: `06101` | Sola no filtra |
| `workSchedule` | Un valor de `WORK_SCHEDULES` | Las de esa jornada |
| `contractType` | Un valor de `CONTRACT_TYPES` | Las de ese contrato |
| `experienceLevel` | Un valor de `EXPERIENCE_LEVELS` | Las que piden esa experiencia |
| `educationLevel` | Un valor de `EDUCATION_LEVELS` | Las que piden esos estudios y las que no piden ninguno |
| `language` | Un valor de `LANGUAGES`, o `NONE` | Las que piden ese idioma. Con `NONE`, las que no piden otro idioma |
| `inclusive` | `true` o `false` | Con `true`, las abiertas a inclusión laboral. `false` no filtra |
| `hideCurrentEmployer` | `true` o `false` | Con `true`, las que no son de la empresa donde trabaja. `false` no filtra |

- `salaryFrom` se compara con el sueldo más alto que publica la oferta: el máximo o, si no hay, el mínimo. Quedan fuera las que no publican sueldo y las de otra moneda, porque no hay conversión.
- El inicio del día lo calcula la web, que conoce la zona horaria: "Desde ayer" es la medianoche de ayer, con `toISOString()`.
- La distancia es en línea recta entre comunas, y la propia queda a 0 km. Una oferta con lugar y sin comuna no pasa. La comuna viaja siempre en la query: la API no la lee del perfil.
- `hideCurrentEmployer` toma las empresas de las experiencias sin `endDate` de quien pide y las compara con el `companyName` de cada oferta, sin contar tildes, mayúsculas ni espacios de más. Sin perfil o sin trabajo actual no filtra.
- Un filtro que no se usa no se manda: vacío da 400.

## Endpoints

### GET /feed/jobs
- Rol: CANDIDATE
- Query: `FeedQuery`, es decir, `FeedFilters` más `cursor`
- 200: `Paginated<JobOfferCard>`, 10 por página
- Errores: 400 VALIDATION_ERROR (también con un cursor inválido) · 401 UNAUTHENTICATED · 403 FORBIDDEN
- Para la página siguiente se manda `nextCursor` tal cual, con los mismos filtros. En null, no hay más.
- Entre dos páginas no se repite ni se salta ninguna oferta, aunque la última ya esté deslizada, pausada o borrada. Las que se publican entretanto aparecen al volver a pedir la primera página.
- Ejemplo:

```http
GET /api/v1/feed/jobs?modality=HYBRID&modality=REMOTE&salaryFrom=1000000&salaryCurrency=CLP
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
  "items": [
    {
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
  ],
  "nextCursor": null
}
```

### GET /feed/jobs/count
- Rol: CANDIDATE
- Query: `FeedFilters`
- 200: `FeedCount`, el total de ofertas que recorrería el feed con esos filtros
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN
- Ejemplo:

```http
GET /api/v1/feed/jobs/count?category=Salud&withSalary=true
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{ "count": 12 }
```

### POST /feed/jobs/:id/swipe
- Rol: CANDIDATE
- Body: `SwipeInput`. `LEFT` es "Descartar" y `RIGHT`, "Me interesa"
- 204: sin contenido
- Errores: 400 VALIDATION_ERROR · 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no existe, está borrada, nunca se publicó o el id está mal formado) · 409 ALREADY_SWIPED · 409 JOB_NOT_OPEN (pausada o cerrada) · 422 PROFILE_INCOMPLETE (aún no llena su perfil, D-022)
- La primera decisión queda: un segundo swipe da 409 aunque cambie la dirección (D-014).
- Si la empresa está pausando o borrando la oferta en ese momento, espera a que termine y responde según cómo quedó.
- Ejemplo:

```http
POST /api/v1/feed/jobs/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69/swipe
Authorization: Bearer <accessToken>
Content-Type: application/json

{ "direction": "RIGHT" }
```

```http
HTTP/1.1 204 No Content
```

### GET /jobs/:id
- Rol: CANDIDATE
- 200: `JobOfferPublic`, también si ya la deslizó. Las preguntas van en el orden de `position`
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no existe, está borrada, no está `ACTIVE` o el id está mal formado)
- De la empresa nunca trae `contactEmail` ni `phone`: se ven recién con un Match (C-03).
- Ejemplo:

```http
GET /api/v1/jobs/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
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
  "publishedAt": "2026-12-24T15:04:05.000Z",
  "workSchedule": "Completa",
  "experienceLevel": "1 a 3 años",
  "educationLevel": "Universitarios",
  "language": null,
  "isInclusive": true,
  "sectionExperience": "Un año con SQL.",
  "sectionProfile": "Explicas lo técnico en simple.",
  "sectionResponsibilities": "Preparar los reportes de cada semana.",
  "sectionBenefits": null,
  "employer": {
    "id": "7a9d2c1b-3e4f-4a5b-8c6d-0e1f2a3b4c5d",
    "companyName": "Nube Canela Software",
    "description": null,
    "city": "Rancagua",
    "country": "Chile",
    "website": null,
    "logoFileId": null,
    "imageFileId": "5e8b1c2d-7a6f-4c3b-9d2e-8f1a0b9c7d6e",
    "imageShape": "WIDE"
  },
  "questions": [
    {
      "id": "c3b2a190-4d5e-4f60-9a7b-8c9d0e1f2a3b",
      "text": "¿Tienes experiencia con SQL?",
      "position": 1,
      "isRequired": true
    }
  ]
}
```

## Por completar

Las ofertas que le interesaron a esa persona y a las que nunca postuló. Una postulación retirada también cuenta: la oferta no vuelve a la lista. `PendingOffer` está en `@swipzen/shared/candidate`.

### GET /feed/pending
- Rol: CANDIDATE
- 200: `PendingOffer[]`, de la que marcó más recientemente a la más antigua. Sin perfil, lista vacía
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN
- `isOpen` es `false` si la oferta está pausada, cerrada o borrada. Sigue en la lista, pero solo se puede descartar.
- Ejemplo:

```http
GET /api/v1/feed/pending
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

[
  {
    "offer": {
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
    },
    "isOpen": true
  }
]
```

### POST /feed/pending/:id/discard
- Rol: CANDIDATE. `:id` es el id de la oferta
- 204: sin contenido. El swipe pasa a `LEFT` (D-009): la oferta no vuelve ni al mazo ni a la lista
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 404 NOT_FOUND (no está en su lista, ya la descartó o el id está mal formado)
- Sirve también para una oferta con `isOpen: false`.
- Ejemplo:

```http
POST /api/v1/feed/pending/2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69/discard
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 204 No Content
```

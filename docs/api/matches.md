# Matches

Rutas bajo `/api/v1/matches`. `CreateMatchInput` y `MatchesQuery` están en `@swipzen/shared/employer`; `MatchDetail` y `Paginated`, en `@swipzen/shared/common`.

`counterpart` y `counterpartContact` son siempre de la otra parte:

| Quien pregunta | `name` | `avatarFileId` | `counterpartContact` |
|---|---|---|---|
| Candidato | Nombre de la empresa en la oferta, el mismo de la tarjeta | Logo | `contact_email` y `phone` del perfil de empresa |
| Empresa | Nombre y apellido | Foto | Email de la cuenta y `phone` del perfil |

El email de la cuenta de la empresa nunca se devuelve (D-020).

`applicationId` es la postulación que terminó en Match (D-033). La empresa la abre con `GET /employer/applications/:id` y la persona con `GET /applications/:id`.

## Endpoints

### POST /matches
- Rol: CANDIDATE
- Body: `CreateMatchInput`, con `applicationId`
- 201: `MatchDetail`. La postulación queda en `MATCH`
- Errores: 401 UNAUTHENTICATED · 403 FORBIDDEN · 400 VALIDATION_ERROR (`applicationId` falta o no es un uuid) · 404 NOT_FOUND (la postulación no existe o es de otra persona) · 409 INVALID_TRANSITION (no está en `ACCEPTED`, incluido un segundo intento)
- De dos envíos a la vez, uno responde 201 y el otro 409: queda un solo Match.
- Sirve también si la oferta está pausada, cerrada o borrada.
- Ejemplo:

```http
POST /api/v1/matches
Authorization: Bearer <accessToken>
Content-Type: application/json

{ "applicationId": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d" }
```

```http
HTTP/1.1 201 Created

{
  "id": "4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d",
  "createdAt": "2026-12-28T15:04:05.000Z",
  "applicationId": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  "jobOffer": { "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69", "title": "Analista de datos" },
  "counterpart": { "name": "Nube Canela Software", "avatarFileId": null },
  "counterpartContact": { "email": "personas@nubecanela.test", "phone": null }
}
```

### GET /matches
- Rol: CANDIDATE o EMPLOYER
- Query: `MatchesQuery`

| Campo | Regla |
|---|---|
| `jobOfferId` | Opcional. Solo los Matches de esa oferta. Con una ajena, la lista viene vacía |
| `cursor` | Opcional. El `nextCursor` de la página anterior, pedida con el mismo `jobOfferId` |

- 200: `Paginated<MatchDetail>`, solo los propios, del más nuevo al más antiguo, 20 por página. Cada uno trae el contacto de la otra parte, igual que `GET /matches/:id` (D-032)
- Errores: 400 VALIDATION_ERROR (`cursor` o `jobOfferId` no es un uuid) · 401 UNAUTHENTICATED
- En la última página, `nextCursor` es null. Sin perfil, lista vacía.
- Ejemplo, visto por la empresa:

```http
GET /api/v1/matches
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
  "items": [
    {
      "id": "4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d",
      "createdAt": "2026-12-28T15:04:05.000Z",
      "applicationId": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
      "jobOffer": { "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69", "title": "Analista de datos" },
      "counterpart": { "name": "Rosa Fuentes", "avatarFileId": null },
      "counterpartContact": { "email": "rosa@correo.test", "phone": "+56 9 8765 4321" }
    }
  ],
  "nextCursor": null
}
```

### GET /matches/:id
- Rol: CANDIDATE o EMPLOYER
- 200: `MatchDetail`. `email` y `phone` pueden venir en null
- Errores: 401 UNAUTHENTICATED · 404 NOT_FOUND (no existe, no participa o el id está mal formado)
- Ejemplo, visto por la empresa:

```http
GET /api/v1/matches/4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d
Authorization: Bearer <accessToken>
```

```http
HTTP/1.1 200 OK

{
  "id": "4a5b6c7d-8e9f-4a0b-9c1d-2e3f4a5b6c7d",
  "createdAt": "2026-12-28T15:04:05.000Z",
  "applicationId": "9b8a7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d",
  "jobOffer": { "id": "2f1c6a4e-8f0b-4b6e-9a53-1d2f3c4b5a69", "title": "Analista de datos" },
  "counterpart": { "name": "Rosa Fuentes", "avatarFileId": null },
  "counterpartContact": { "email": "rosa@correo.test", "phone": "+56 9 8765 4321" }
}
```

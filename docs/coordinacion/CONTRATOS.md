# Contratos entre carriles

Lo que un carril produce y el otro consume. Cambiar un contrato exige un PR `chore(shared): <cambio> [C-xx]` aprobado por el otro desarrollador (ORQUESTACION.md, sección 6).

Estado: propuestos el 2026-12-16. Quedan confirmados cuando ambos aprueben los PRs de E1.0 (C-01, C-02, C-03, C-07 y C-08) y de E1.1 (C-04, C-05 y C-06). Si al implementarlos algo no calza, se ajusta en ese mismo PR y se anota aquí.

---

## C-01 · Transiciones de la postulación

**Dónde:** la tabla pura vive en `packages/shared/src/common/application-status.ts`; la aplicación sobre la base, en `apps/api/src/modules/applications/application-status.ts`.

```ts
// packages/shared/src/common/application-status.ts
export const APPLICATION_TRANSITIONS = {
  ACCEPT:        { from: ['PENDING'],             to: 'ACCEPTED',  actor: 'EMPLOYER' },
  REJECT:        { from: ['PENDING'],             to: 'REJECTED',  actor: 'EMPLOYER' },
  WITHDRAW:      { from: ['PENDING', 'ACCEPTED'], to: 'WITHDRAWN', actor: 'CANDIDATE' },
  CONFIRM_MATCH: { from: ['ACCEPTED'],            to: 'MATCH',     actor: 'CANDIDATE' },
} as const

export type ApplicationTransition = keyof typeof APPLICATION_TRANSITIONS
export function canTransition(status: ApplicationStatus, transition: ApplicationTransition): boolean
```

```ts
// apps/api/src/modules/applications/application-status.ts
export async function applyTransition(
  tx: Prisma.TransactionClient,
  applicationId: string,
  transition: ApplicationTransition,
): Promise<Application>
```

Reglas:
- Hace un `updateMany` con `where: { id, status: { in: from } }`. Si actualiza 0 filas, lanza `AppError('INVALID_TRANSITION')`.
- `ACCEPT` y `REJECT` además fijan `decided_at`.
- No revisa permisos. El servicio que la llama ya comprobó que el actor es dueño (si no lo es, responde 404 antes).
- Crear una postulación en `PENDING` no es una transición: lo hace `POST /applications` (A).
- `CONFIRM_MATCH` solo lo llama el módulo `matches` (B), en la misma transacción que crea la fila de `matches` (D-001).

---

## C-02 · Errores

Formato único de respuesta:

```json
{ "error": { "code": "APPLICATION_DUPLICATE", "message": "Ya postulaste a esta oferta.", "details": {} } }
```

`message` va en español y se puede mostrar en la UI. `details` es opcional. En un `VALIDATION_ERROR` por campos trae la lista de los que fallaron, `[{ "path": "answers.1.answer", "message": "..." }]`, con `path` como texto. Los códigos viven en `packages/shared/src/common/errors.ts` junto con su estado HTTP.

| Código | HTTP | Cuándo |
|---|---|---|
| `VALIDATION_ERROR` | 400 | La entrada no cumple el esquema o falta una respuesta obligatoria |
| `TOKEN_INVALID` | 400 | Token de restablecimiento usado o vencido |
| `UNAUTHENTICATED` | 401 | Sin sesión, token vencido o refresh inválido |
| `INVALID_CREDENTIALS` | 401 | Correo o contraseña incorrectos |
| `FORBIDDEN` | 403 | Rol incorrecto o archivo sin permiso |
| `NOT_FOUND` | 404 | No existe o no es del usuario |
| `EMAIL_TAKEN` | 409 | Registro con un correo que ya existe |
| `ALREADY_SWIPED` | 409 | Segundo swipe sobre la misma oferta |
| `JOB_NOT_OPEN` | 409 | La oferta no está `ACTIVE` |
| `INVALID_JOB_STATUS` | 409 | Cambio de estado de oferta no permitido (D-010) |
| `QUESTIONS_LOCKED` | 409 | Editar preguntas de una oferta con postulaciones |
| `APPLICATION_DUPLICATE` | 409 | Segunda postulación a la misma oferta |
| `ALREADY_REVIEWED` | 409 | Segunda evaluación de la misma postulación |
| `INVALID_TRANSITION` | 409 | Transición de postulación no permitida (C-01) |
| `FILE_TOO_LARGE` | 413 | Archivo sobre el límite (C-06) |
| `UNSUPPORTED_FILE_TYPE` | 415 | Tipo real del archivo no permitido |
| `PROFILE_INCOMPLETE` | 422 | Postular sin el perfil mínimo (C-08), o deslizar una oferta con una cuenta que aún no tiene perfil |
| `RESUME_REQUIRED` | 422 | Postular sin CV vigente |
| `RATE_LIMITED` | 429 | Demasiados intentos en `/auth/*`, demasiadas subidas u ofertas nuevas de una cuenta, o muchas imágenes a la vez (C-06) |
| `INTERNAL` | 500 | Error no controlado (sin detalles hacia afuera) |

---

## C-03 · Vistas compartidas

Esquemas Zod en `packages/shared/src/common/views/`. Los archivos se referencian por `fileId`; la web arma la URL con un helper `fileUrl(id)` que apunta a `GET /api/v1/files/:id`.

| Vista | Campos | Quién la produce | Quién la usa |
|---|---|---|---|
| `EmployerPublic` | `id`, `companyName`, `description`, `city`, `country`, `website`, `logoFileId`, `imageFileId`, `imageShape`. Sin `contactEmail` ni `phone` | B | A |
| `JobOfferCard` | `id`, `title`, `companyName`, `logoFileId`, `companyImageFileId`, `companyImageShape`, `imageFileId`, `location`, `modality`, `contractType`, `category`, `salaryMin`, `salaryMax`, `salaryCurrency`, `summary`, `publishedAt` | A (feed) | A, B |
| `JobOfferPublic` | Todo `JobOfferCard` más `workSchedule`, `experienceLevel`, `educationLevel`, `language`, `isInclusive`, `sectionExperience`, `sectionProfile`, `sectionResponsibilities`, `sectionBenefits`, `employer: EmployerPublic`, `questions: { id, text, position, isRequired }[]` | A (`GET /jobs/:id`) | A |
| `CandidateForEmployer` | `id`, `firstName`, `lastName`, `city`, `region`, `country`, `profession`, `areaOfInterest`, `skills`, `bio`, `photoFileId`, `experiences[]`, `educations[]`. Sin `email` ni `phone` | B (a partir de datos de A) | B |
| `ApplicationForEmployer` | `id`, `status`, `submittedAt`, `decidedAt`, `coverLetter`, `resumeFileId`, `answers: { questionId, questionText, answer }[]`, `candidate: CandidateForEmployer`, `jobOffer: { id, title }` | B | B |
| `ApplicationForCandidate` | `id`, `status`, `submittedAt`, `decidedAt`, `jobOffer: JobOfferCard` | A | A |
| `MatchSummary` | `id`, `createdAt`, `applicationId`, `jobOffer: { id, title }`, `counterpart: { name, avatarFileId }`. Solo es la base de `MatchDetail`: ninguna ruta lo devuelve (D-032) | B | - |
| `MatchDetail` | `MatchSummary` más `counterpartContact: { email, phone }`, los dos con null posible | B | A, B |
| `Paginated<T>` | `items: T[]`, `nextCursor: string \| null` | Ambos | Ambos |

En `JobOfferPublic`, `sectionExperience`, `sectionProfile` y `sectionResponsibilities` son obligatorias; solo `sectionBenefits` puede ser nula.

En `ApplicationForEmployer`, `answer` es booleano (preguntas Sí/No, como `application_answers.answer`).

`JobOfferCard.publishedAt` es nulo en una oferta que nunca se publicó (`DRAFT`); el mazo solo muestra ofertas `ACTIVE`, que siempre tienen fecha.

`category` en una oferta y `areaOfInterest` en un candidato toman un valor de `JOB_CATEGORIES` (`packages/shared/src/common/enums.ts`, D-025). Lo que entra se valida con `JobCategorySchema`: el formulario de oferta, el filtro del mazo y el perfil del candidato. En una oferta es obligatoria; en el perfil y en el filtro es opcional, y el perfil guarda null si no se eligió. Las vistas los devuelven como texto, para que una fila con un nombre antiguo no bote la pantalla completa.

`contractType`, `workSchedule`, `experienceLevel`, `educationLevel` y `language` siguen la misma regla (D-028): se eligen de una lista de `enums.ts` y las vistas los devuelven como texto. `educationLevel` y `language` en null significan que la oferta no lo pide. `workSchedule` y `experienceLevel` solo vienen en null en una oferta anterior a D-028.

`companyImageFileId` y `companyImageShape` son la imagen de la empresa (`imageFileId` e `imageShape` de `EmployerPublic`) y vienen las dos o ninguna. La forma es `WIDE`, de 3 a 1, o `SQUARE`, de 1 a 1. La tarjeta muestra esa imagen y no `JobOfferCard.imageFileId`, que es la imagen propia de la oferta y todavía no tiene pantalla.

En `MatchDetail`, el contacto del empleador es `contact_email` y `phone` de su perfil de empresa; el del candidato es el email de su cuenta y el `phone` de su perfil. Si la empresa no tiene `contact_email`, `email` va en null: nunca se revela el email de la cuenta del empleador (D-020). `GET /matches` devuelve cada Match con su contacto, igual que el detalle (D-032).

---

## C-04 · Endpoints que cruzan carriles

| Endpoint | Produce | Consume | Respuesta |
|---|---|---|---|
| `POST /matches {applicationId}` | B (B4.3) | A (A4.1) | 201 con `MatchDetail` |
| `GET /matches` | B (B4.3) | A (A4.2), B (B4.4) | `Paginated<MatchDetail>` (D-032) |
| `GET /matches/:id` | B (B4.3) | A (A4.2), B (B4.4) | `MatchDetail` |
| `GET /files/:id` | E1.1, luego A (A3.3) | B (B2.1, B2.3, B4.1) | El archivo, según C-06 |
| `GET /jobs/:id` | A (A2.3) con datos que escribe B | A | `JobOfferPublic` |

Además:
- A lee `job_offers`, `job_questions` y `employer_profiles`, que escribe B. B mantiene `status` y `deleted_at` según D-010 para que el mazo filtre bien.
- B lee `applications`, `application_answers` y los perfiles, que escribe A. Ninguno cambia columnas de esas tablas sin un `chore(shared)`.

---

## C-05 · Autenticación

- Después de `requireAuth`, el API expone `req.user = { id: string; role: 'CANDIDATE' | 'EMPLOYER' }`.
- Access token JWT de 15 minutos en `Authorization: Bearer <token>`. En la web vive solo en memoria.
- Refresh token rotativo, guardado hasheado en `refresh_tokens`:
  - Web: cookie httpOnly `swipzen_refresh`, `SameSite=Lax`, `Secure` en producción, `Path=/api/v1/auth`.
  - Móvil: el cliente lo envía en el body `{ "refreshToken": "..." }` y lo recibe en el body.
  - `/auth/refresh` acepta ambos: si llega por cookie responde con cookie; si llega por body responde en el body.
  - Al usarlo se cambia por uno nuevo. Durante los 10 segundos siguientes, el nuevo y el anterior devuelven ese mismo token nuevo: es lo que permite recargar dos veces o abrir varias pestañas. Después, un refresh que ya se cambió cierra la sesión (D-024).
  - Es opaco: el cliente guarda el que llega en cada respuesta y no depende de su formato.
- Login, registro y refresh responden `{ accessToken, user: { id, email, role } }`, más `refreshToken` en el modo móvil.
- En login y registro, el modo móvil se pide con el header `X-Client: mobile` (D-021). Sin él, modo web. Si llegan con la cookie de otra sesión, esa sesión se cierra, porque la nueva la reemplaza. El móvil no manda cookie: si al iniciar sesión o registrarse ya tiene un refresh guardado, llama antes a `/auth/logout` con él.
- Un refresh rechazado responde 401 y no toca la cookie: otra pestaña puede haber iniciado sesión de nuevo.
- `GET /auth/me` responde el usuario sin envolver: `{ id, email, role }`.
- `POST /auth/logout` no exige Bearer. Cierra la sesión del refresh que llegue por cookie o por body, aunque ya se haya cambiado (si llegan los dos, cierra ambas), y responde 204 aunque no haya sesión. Borra la cookie solo si llegó: si no, otro sitio podría sacar de la web a cualquiera.
- `POST /auth/forgot-password` y `POST /auth/reset-password` responden 204 sin cuerpo. El enlace del correo es `<primer origen de WEB_ORIGIN>/recuperar?token=<token>`.
- Registrarse no crea el perfil (D-022). Plazos y límite de intentos: D-023.

---

## C-06 · Archivos

```ts
// apps/api/src/storage/StorageProvider.ts
export interface StorageProvider {
  put(key: string, data: Buffer, mime: string): Promise<void>
  getStream(key: string): Promise<NodeJS.ReadableStream>
  delete(key: string): Promise<void>
}
```

- `LocalStorageProvider` guarda en `STORAGE_DIR` (por defecto `apps/api/storage`, ignorado por git) con una clave aleatoria. Nada de esa carpeta se sirve como estático.
- `S3StorageProvider` lo reemplaza con `STORAGE_PROVIDER=s3`: guarda en un bucket privado y la API sigue entregando cada archivo y revisando el permiso.
- `saveUpload({ ownerUserId, kind, buffer, mime, originalName })`, en `apps/api/src/storage/` (COMÚN), crea la fila en `files` (`owner_user_id`, `kind`, `storage_key`, `mime`, `size`, `original_name`) y llama al proveedor. Lo usan los dos carriles para subir. El nombre se guarda limpio: sin saltos de línea ni caracteres invisibles, hasta 120 caracteres, y con la extensión del tipo real aunque haya llegado con otra.
- La descarga es `GET /files/:id`, en `modules/files/`: E1.1 la deja con archivos públicos y del dueño, y A3.3 agrega el acceso del empleador.
- Límites: `CV` solo PDF hasta 5 MB. `PHOTO`, `LOGO`, `COMPANY_IMAGE` y `JOB_IMAGE`: jpg, png o webp hasta 3 MB. El tipo se decide por los primeros bytes, no por la extensión. Los 3 MB valen para lo que llega: al limpiarla, una imagen se vuelve a comprimir y lo guardado puede pesar más.
- Visibilidad en `GET /files/:id`: `LOGO`, `COMPANY_IMAGE` y `JOB_IMAGE` son públicos. `CV` y `PHOTO` los ve el dueño y, según D-008, el empleador con una postulación activa a una oferta suya.
- Para recibir un archivo, la ruta usa `upload(kind)` (`apps/api/src/middleware/upload.ts`), siempre después de `requireRole`. El formulario lleva un solo campo, `file`; un campo de texto da 400. Deja `req.file` con el tipo real, el nombre en UTF-8 y, si es una imagen, derecha y sin metadatos, listo para `saveUpload`. Si no, responde 413 `FILE_TOO_LARGE`, 415 `UNSUPPORTED_FILE_TYPE`, 429 `RATE_LIMITED` (30 subidas cada 15 minutos por cuenta, o 10 imágenes ya esperando) o 400 `VALIDATION_ERROR` (también una imagen dañada, hecha para que cueste mucho abrirla, o de más de 25 megapíxeles; el tope es menor en WebP, con transparencia, en CMYK o con 16 bits por canal: `docs/api/files.md`).
- Si después de `saveUpload` falla la base, el service llama a `discardUpload(file)`, para no dejar un archivo sin dueño.
- `CV` y `PHOTO` exigen `Authorization: Bearer`, así que un `<img>` o un enlace directo a `fileUrl(id)` no los carga: la web los pide con `fetch` y arma una URL local con `URL.createObjectURL`. El nombre del CV, ya limpio, viene en `Content-Disposition`. `LOGO`, `COMPANY_IMAGE` y `JOB_IMAGE` sí se cargan directo.

---

## C-07 · Rutas web y navegación

- Cada carril registra sus rutas solo en su archivo: `router/routes.candidate.ts` (A) o `router/routes.employer.ts` (B).
- Prefijos: `/candidato/...` y `/empresa/...`. Las de acceso son `/ingresar`, `/registro` y `/recuperar` (COMÚN).
- Nombres de ruta con prefijo `candidate.` o `employer.`, y `meta.role` con el rol permitido.
- Si una ruta va en el menú, lleva `meta.nav = { label, icon, order }`. Los layouts arman el menú con eso; nadie edita un layout para agregar una entrada.
- Si no va en el menú, lleva `meta.navParent` con el nombre de la ruta que queda encendida. El detalle de una oferta, por ejemplo, enciende Explorar.
- Toda ruta con nombre lleva `meta.title`, el título de la pestaña del navegador. Una del menú usa su `label` y no lo necesita.
- En cada cambio de pantalla, si nadie tiene el foco, va al `h1`, para que un lector de pantalla la anuncie. Una pantalla que cambia su `h1` al terminar de cargar lo vuelve a enfocar, solo si el foco estaba ahí.

---

## C-08 · Perfil mínimo para postular

- `isProfileComplete(profile)` en `packages/shared/src/common/profile.ts` devuelve `true` si `firstName`, `lastName`, `phone`, `city`, `country` y `profession` tienen contenido.
- Para postular se exige además un CV vigente. Lo revisa `POST /applications` (A3.1) y responde 422 `PROFILE_INCOMPLETE` o 422 `RESUME_REQUIRED`.

---

## C-09 · Filtros de Explorar

Con qué dato se responde cada filtro (D-028). Los usa A2.3; los de la oferta los llena el formulario de B2.2.

| Filtro | Dato | Regla |
|---|---|---|
| Modalidad | `job_offers.modality` | Una o varias |
| Distancia | `comuna_code` de `job_offers` y de `candidate_profiles` | `comunasWithin(comuna, km)` da los códigos dentro del radio. Una oferta `REMOTE` pasa siempre. Con un límite puesto, una con lugar y sin comuna no pasa |
| Sueldo desde | `salary_min`, `salary_max`, `salary_currency` | En la misma moneda, el máximo (o el mínimo, si no hay máximo) alcanza el monto |
| Con sueldo publicado | `salary_min`, `salary_max` | Alguno no es nulo |
| Área, jornada, contrato, experiencia | `category`, `work_schedule`, `contract_type`, `experience_level` | Igual al elegido |
| Estudios | `education_level` | Igual al elegido, o nulo: esa oferta no pide estudios |
| Otro idioma | `language` | Igual al elegido. "No piden" es nulo |
| Publicada | `published_at` | Desde ayer, últimos 3 días o última semana |
| Inclusión laboral | `is_inclusive` | Verdadero |
| Ocultar mi empresa actual | `candidate_experiences.company`, sin `end_date` | No pasa si es igual al nombre de la empresa de la oferta, sin contar tildes ni mayúsculas. No necesita columna. La comparación se hace en la API: en Postgres, el resultado cambia con la codificación de cada base |

- La API ya responde modalidad, área, sueldo, con sueldo publicado y fecha (`docs/api/feed.md`). El resto se suma en A2.3.
- `COMUNAS`, `ComunaCodeSchema` y `comunasWithin` están en `packages/shared/src/common/comunas.ts`. La distancia es en línea recta entre comunas, y la propia queda a 0 km.
- La oferta exige comuna si es `ONSITE` o `HYBRID`. `location` sigue siendo el texto que se muestra: "Rancagua", "Latinoamérica".
- En el candidato la comuna es opcional, en el perfil o en el mismo filtro. No va en `CandidateForEmployer`.

# Estado del carril B (empleador)

Dueño: Arnaldo González (@nalytox). Solo el orquestador de B edita este archivo, dentro de los PRs de sus tarjetas.

**Última actualización:** 2026-12-29, con el #31 y el #33 en `main`.

## Etapa actual

Etapa 4. El panel (B2.3) y la API de Matches (B4.3) ya están en `main`. Siguen, uno encima del otro, los postulantes (B4.1), decidir (B4.2), los Matches de la empresa (B4.4), el cambio de contrato D-033 y el enlace de un Match a su postulación. El contacto en la lista de Matches (D-032) sale directo de `main`. Las preguntas (B3.1) van aparte, y después queda el E2E del flujo completo (X4.1).

## Tarjetas

| ID | Estado | Rama | PR |
|---|---|---|---|
| E1.0 | Fusionada | feat/e1.0-monorepo | [#1](https://github.com/nalytox/SwipZen/pull/1) |
| E1.1 | Fusionada | feat/e1.1-api-base | [#4](https://github.com/nalytox/SwipZen/pull/4) |
| B2.1 | Fusionada | feat/b2.1-api-perfil-empresa, feat/b2.1-pantalla-perfil, feat/b2.1-imagen-empresa | [#8](https://github.com/nalytox/SwipZen/pull/8), [#17](https://github.com/nalytox/SwipeZen/pull/17), [#25](https://github.com/nalytox/SwipeZen/pull/25) |
| B2.2 | Fusionada | feat/b2.2-api-ofertas, feat/b2.2-formulario | [#9](https://github.com/nalytox/SwipZen/pull/9), [#26](https://github.com/nalytox/SwipeZen/pull/26) |
| B2.3 | Fusionada | feat/b2.3-panel | [#31](https://github.com/nalytox/SwipeZen/pull/31) |
| B4.1 | En revisión (PR abierto) | feat/b4.1-postulantes | [#32](https://github.com/nalytox/SwipeZen/pull/32) |
| B4.2 | En revisión (PR abierto), encima de B4.1 | feat/b4.2-decidir | [#37](https://github.com/nalytox/SwipeZen/pull/37) |
| B4.3 | Fusionada la API. En revisión el contacto en la lista (D-032) | feat/b4.3-matches, feat/b4.3-contacto-lista | [#33](https://github.com/nalytox/SwipeZen/pull/33), [#38](https://github.com/nalytox/SwipeZen/pull/38) |
| B4.4 | En revisión (PR abierto), encima de B4.2 y del contacto en la lista. El enlace a la postulación, encima de D-033 | feat/b4.4-matches-empresa, feat/b4.4-enlace-postulacion | [#39](https://github.com/nalytox/SwipeZen/pull/39), [#43](https://github.com/nalytox/SwipeZen/pull/43) |
| B3.1 | En curso | feat/b3.1-preguntas | |
| X4.1 | Bloqueada: espera B3.1 y las fusiones de la Etapa 4 | | |

Fuera de tarjeta, cada uno en su `chore(shared)`:

| Qué | Estado | PR |
|---|---|---|
| Email en un Match (D-020) | Fusionado | [#3](https://github.com/nalytox/SwipZen/pull/3) |
| Refresh token repetido (D-024) | Fusionado | [#6](https://github.com/nalytox/SwipZen/pull/6) |
| Lista fija de categorías (D-025) | Fusionado | [#10](https://github.com/nalytox/SwipZen/pull/10) |
| Identidad visual (D-026) | Fusionado. La reemplaza D-027 | [#11](https://github.com/nalytox/SwipZen/pull/11) |
| Diseño "Dos mitades" (D-027) | Fusionado | [#17](https://github.com/nalytox/SwipeZen/pull/17) |
| Datos para filtros e imagen de la empresa (D-028) | Fusionado | [#18](https://github.com/nalytox/SwipeZen/pull/18) |
| Niveles de afinidad (D-029) y contacto de la empresa (D-030) | Fusionado. Solo documentos | [#21](https://github.com/nalytox/SwipeZen/pull/21) |
| Reglas de los niveles (D-031) | Fusionado. Solo documentos | [#29](https://github.com/nalytox/SwipeZen/pull/29) |
| El Match trae el id de su postulación (D-033) | En revisión, encima del #39 | [#42](https://github.com/nalytox/SwipeZen/pull/42) |

Estados posibles: Bloqueada, Lista, En curso, En revisión (PR abierto), Fusionada.

## Bloqueos

Ninguno.

## Solicitudes al carril A

Ninguna. Las dos que había ya están resueltas: el contacto en la lista de Matches, en el #34, y la limpieza de los E2E, en el #35.

## Respuesta a los pedidos de A para E1.1

Los seis quedaron como los pediste. Están en C-05, C-06 y `docs/api/auth.md`. La web de E1.2 ya funciona contra esta API: login de los dos roles, sesión que sobrevive a recargar, cierre de sesión, guards y recuperación de contraseña.

- `refresh` tiene su propio límite de intentos, 30 veces mayor que el del login, porque la web lo llama en cada carga de página.
- Para los E2E de E1.3, sube `AUTH_RATE_LIMIT` en el entorno de la API: con 10 intentos por IP, varias corridas sobre la misma API dan 429 en el login.
- En los E2E, cada test inicia su propia sesión. Un `storageState` guardado trae un refresh que otro test ya rotó, y usarlo pasados 10 segundos cierra la sesión (D-024).
- Para que `webServer` sepa que la API está lista, sirve `GET /api/v1/auth/me`, que responde 401.
- `CV` y `PHOTO` exigen Bearer, así que un `<img>` no los carga (C-06). `LOGO` y `JOB_IMAGE` sí.

## Respuesta a los pedidos recientes de A

- **`GET /matches` con el contacto (D-032), que A4.2 (#36) espera:** está en el #38. Con él pasan los E2E del #36, incluido "Ver contacto".
- `GET /matches/:id` ya responde 404 con un id mal formado (B4.3).
- Si una empresa escribe dos teléfonos en el mismo campo, el enlace para llamar los junta (lo vio A en A4.2). Falta que el perfil de empresa acepte uno solo.
- En B3.1, cambiar las preguntas va a bloquear la oferta con `FOR UPDATE`, como `deleteJob`.
- Los detalles del kit y mover `employer/fields.ts` a `common` van en otro `chore(shared)`, que espera el OK de Arnaldo. A la lista de A se suman estos: en `AppModal`, que el botón que descarta diga "Volver" (en "Cerrar oferta", hoy hay dos que dicen "Cerrar"); llevar `comunas.ts` y `MODALITY_LABELS` a una zona común, porque las usan los dos carriles; y decidir un solo control para elegir comuna (hoy el candidato usa una lista y la empresa escribe con sugerencias). También va `wordWidth`: fuera de la tarjeta del mazo se queda corto en un 2 %, y con la letra al 200 % algunos títulos ("Coordinador") botan la última letra. La usan pantallas de los dos carriles.

## Notas

- **De alguien aceptado que todavía no confirma, la empresa no puede volver al CV ni a la carta.** Sale de postulantes al decidir y aparece en Matches recién cuando confirma. Con D-033 ya se puede volver desde un Match; falta una entrada para los aceptados, que la lámina tampoco dibuja, así que lo decide Arnaldo.
- Límites conocidos del enlace desde un Match (B4.4): al volver, la lista parte de cero y se pierde la oferta elegida en el filtro, igual que en el panel; se arregla para los dos guardando el filtro en la dirección, como en Explorar. Y en ese detalle el menú sigue marcando Ofertas, porque depende de la ruta: cambiarlo pide tocar `RoleLayout`, que es común.
- Matches de la empresa (B4.4) y del candidato (A4.2) son la misma pantalla con otros textos, salvo que en la de la empresa el nombre es un enlace. Con las dos en `main`, conviene llevar a una zona común la lista, el enlace del teléfono, el ajuste de las palabras largas y `isFocusLost`, que también usa el detalle de postulación. Mientras tanto, A puede sacarle a la suya el margen derecho en el teléfono: a 375 px parte en dos un correo de 26 letras, que en la lámina va en una línea. En el mismo `chore(shared)` se puede borrar `SampleNotice`, que ya no usa nadie.
- B2.3 es solo el panel. `POST /employer/jobs/:id/image` no se hizo: la tarjeta muestra la imagen de la empresa (D-028).
- Límites conocidos de la imagen y el logo: si la persona sale mientras sube y vuelve antes de que termine, no se ve hasta recargar (igual que el CV en A2.2). Si la base falla justo después de guardar el archivo nuevo, ese archivo queda huérfano; A2.2 lo resolvió con `discardUpload`, que se puede llevar a `storage/`.
- Propuesta de `chore(shared)`, de lo que apareció en B2.1: un email inválido responde "Inválido dirección de correo electrónico" (texto de Zod); las subidas no tienen límite por cuenta; y las imágenes públicas conservan sus metadatos (una foto de celular puede traer la ubicación) y no tienen tope de píxeles.
- Propuesta de `chore(shared)`: al rechazar un archivo, `useUpload` dice lo mismo para el CV y para el logo, y el aviso por tamaño llega recién cuando terminó de subir. Con los límites de cada tipo en `common`, la web puede avisar antes y con el texto que corresponde.
- Propuesta de `chore(shared)`: índice único en `token_hash` de `password_reset_tokens` y borrar las filas vencidas de las dos tablas de tokens. Con pocos usuarios no se nota. El refresh ya busca por clave primaria (D-024).
- Propuesta de `chore(shared)`, de lo que apareció en B4.1: llevar a `lib/` el cursor por fecha e id, que hoy está en `feed.service.ts` y en los postulantes, que son casi iguales; llevar `fetchFile` a una zona común, porque la empresa ya la usa; y un mínimo de 16 px para el título de `CardFace`, que con un apellido largo y la letra al 200 % queda en 12.
- Propuesta de `chore(shared)`, de lo que apareció en B4.2: en `SwipeDeck`, que un doble clic o un doble toque no decida también sobre la tarjeta siguiente. Hoy lo evita solo la pantalla de postulantes, y en Explorar descarta dos ofertas. En Explorar, además, una oferta que no se pudo guardar vuelve encima de la que se está mirando.
- Tras un rechazo o un retiro, la empresa sigue viendo el perfil y la carta: D-008 solo corta el CV y la foto.
- Pendiente de E1.1: un login con la contraseña antigua que se cruza con restablecerla deja una sesión abierta, y D-023 promete cerrarlas todas. Hay que crear la sesión solo si la contraseña no cambió entre medio.
- Cada worktree puede tener su base de test con `DATABASE_URL_TEST` en su `.env`: si no existe, se crea sola. Los tests de la API se corren desde `apps/api` o con `npm test`.
- Antes de desplegar:
  - Web y API en el mismo dominio (`app.` y `api.` de uno mismo sirven). En dominios distintos, `SameSite=Lax` no deja pasar la cookie y cada recarga cierra la sesión.
  - `NODE_ENV=production`. Sin eso la cookie sale sin `Secure`. Con eso, la API exige un `JWT_ACCESS_SECRET` propio.
  - `trust proxy`, para que el límite por IP no cuente a todos como uno.
  - Usuario y clave para el SMTP.
- Para M4b.3: `WEB_ORIGIN` solo acepta http y https, y la app de iOS usa `capacitor://localhost`.

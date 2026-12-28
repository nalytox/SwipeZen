# Estado del carril B (empleador)

Dueño: Arnaldo González (@nalytox). Solo el orquestador de B edita este archivo, dentro de los PRs de sus tarjetas.

**Última actualización:** 2026-12-28, con todo hasta el #30 en `main`.

## Etapa actual

Etapa 4. En revisión hay cuatro PR. Tres van uno encima del otro: el panel con datos reales (B2.3, lo último de la etapa 2), los postulantes (B4.1) y decidir (B4.2). La API de Matches (B4.3) sale directo de `main` y es la más urgente: con el #30 fusionado, el candidato ya ve "Confirmar Match". Sigue el contacto en la lista de Matches (D-032) y después B4.4, los Matches de la empresa.

## Tarjetas

| ID | Estado | Rama | PR |
|---|---|---|---|
| E1.0 | Fusionada | feat/e1.0-monorepo | [#1](https://github.com/nalytox/SwipZen/pull/1) |
| E1.1 | Fusionada | feat/e1.1-api-base | [#4](https://github.com/nalytox/SwipZen/pull/4) |
| B2.1 | Fusionada | feat/b2.1-api-perfil-empresa, feat/b2.1-pantalla-perfil, feat/b2.1-imagen-empresa | [#8](https://github.com/nalytox/SwipZen/pull/8), [#17](https://github.com/nalytox/SwipeZen/pull/17), [#25](https://github.com/nalytox/SwipeZen/pull/25) |
| B2.2 | Fusionada | feat/b2.2-api-ofertas, feat/b2.2-formulario | [#9](https://github.com/nalytox/SwipZen/pull/9), [#26](https://github.com/nalytox/SwipeZen/pull/26) |
| B2.3 | En revisión (PR abierto) | feat/b2.3-panel | [#31](https://github.com/nalytox/SwipeZen/pull/31) |
| B4.1 | En revisión (PR abierto), encima de B2.3 | feat/b4.1-postulantes | [#32](https://github.com/nalytox/SwipeZen/pull/32) |
| B4.2 | En revisión (PR abierto), encima de B4.1 | feat/b4.2-decidir | [#37](https://github.com/nalytox/SwipeZen/pull/37) |
| B4.3 | En revisión (PR abierto), directo desde `main` | feat/b4.3-matches | [#33](https://github.com/nalytox/SwipeZen/pull/33) |
| B4.4 | Lista cuando se fusionen B4.1 y B4.3 y `GET /matches` traiga el contacto | | |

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

- **`GET /matches` con el contacto (D-032), que A4.2 (#36) espera:** va en un PR propio, apenas se fusionen el #33 y el #34.
- `GET /matches/:id` ya responde 404 con un id mal formado (B4.3).
- Si una empresa escribe dos teléfonos en el mismo campo, el enlace para llamar los junta (lo vio A en A4.2). Falta que el perfil de empresa acepte uno solo.
- En B3.1, cambiar las preguntas va a bloquear la oferta con `FOR UPDATE`, como `deleteJob`.
- Los detalles del kit y mover `employer/fields.ts` a `common` van en otro `chore(shared)`, que espera el OK de Arnaldo. A la lista de A se suman estos: en `AppModal`, que el botón que descarta diga "Volver" (en "Cerrar oferta", hoy hay dos que dicen "Cerrar"); llevar `comunas.ts` y `MODALITY_LABELS` a una zona común, porque las usan los dos carriles; y decidir un solo control para elegir comuna (hoy el candidato usa una lista y la empresa escribe con sugerencias). También va `wordWidth`: fuera de la tarjeta del mazo se queda corto en un 2 %, y con la letra al 200 % algunos títulos ("Coordinador") botan la última letra. La usan pantallas de los dos carriles.

## Notas

- B2.3 es solo el panel. `POST /employer/jobs/:id/image` no se hizo: la tarjeta muestra la imagen de la empresa (D-028).
- Límites conocidos de la imagen y el logo: si la persona sale mientras sube y vuelve antes de que termine, no se ve hasta recargar (igual que el CV en A2.2). Si la base falla justo después de guardar el archivo nuevo, ese archivo queda huérfano; A2.2 lo resolvió con `discardUpload`, que se puede llevar a `storage/`.
- Propuesta de `chore(shared)`, de lo que apareció en B2.1: un nombre de archivo con un carácter nulo da 500 en cualquier subida; un email inválido responde "Inválido dirección de correo electrónico" (texto de Zod); las subidas no tienen límite por cuenta; y las imágenes públicas conservan sus metadatos (una foto de celular puede traer la ubicación) y no tienen tope de píxeles.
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

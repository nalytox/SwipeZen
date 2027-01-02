# Estado del carril B (empleador)

Dueño: Arnaldo González (@nalytox). Solo el orquestador de B edita este archivo, dentro de los PRs de sus tarjetas.

**Última actualización:** 2027-01-02.

## Etapa actual

Etapa 4 completa y en revisión: no queda ninguna tarjeta del carril B sin su PR. Lo que falta es fusionar. El orden está en "Por dónde seguir".

## Tarjetas

| ID | Estado | Rama | PR |
|---|---|---|---|
| E1.0 | Fusionada | feat/e1.0-monorepo | [#1](https://github.com/nalytox/SwipZen/pull/1) |
| E1.1 | Fusionada | feat/e1.1-api-base | [#4](https://github.com/nalytox/SwipZen/pull/4) |
| B2.1 | Fusionada | feat/b2.1-api-perfil-empresa, feat/b2.1-pantalla-perfil, feat/b2.1-imagen-empresa | [#8](https://github.com/nalytox/SwipZen/pull/8), [#17](https://github.com/nalytox/SwipeZen/pull/17), [#25](https://github.com/nalytox/SwipeZen/pull/25) |
| B2.2 | Fusionada | feat/b2.2-api-ofertas, feat/b2.2-formulario | [#9](https://github.com/nalytox/SwipZen/pull/9), [#26](https://github.com/nalytox/SwipeZen/pull/26) |
| B2.3 | Fusionada | feat/b2.3-panel | [#31](https://github.com/nalytox/SwipeZen/pull/31) |
| B4.1 | Fusionada | feat/b4.1-postulantes | [#32](https://github.com/nalytox/SwipeZen/pull/32) |
| B4.2 | En revisión, sobre `main`. Trae también la pantalla de B4.4 | feat/b4.2-decidir | [#37](https://github.com/nalytox/SwipeZen/pull/37) |
| B4.3 | Fusionada, también el contacto en la lista (D-032) | feat/b4.3-matches, feat/b4.3-contacto-lista | [#33](https://github.com/nalytox/SwipeZen/pull/33), [#38](https://github.com/nalytox/SwipeZen/pull/38) |
| B4.4 | La pantalla entró en la rama del #37. En revisión el enlace a la postulación, encima del #42 | feat/b4.4-matches-empresa, feat/b4.4-enlace-postulacion | [#39](https://github.com/nalytox/SwipeZen/pull/39), [#43](https://github.com/nalytox/SwipeZen/pull/43) |
| B3.1 | En revisión, sobre `main` | feat/b3.1-preguntas | [#97](https://github.com/nalytox/SwipeZen/pull/97) |
| X4.1 | En revisión: la prueba, encima de `apoyo/carril-b`, y los E2E en CI, sobre `main` | feat/x4.1-flujo-completo, chore/shared-e2e-en-ci | [#98](https://github.com/nalytox/SwipeZen/pull/98), [#92](https://github.com/nalytox/SwipeZen/pull/92) |
| Arreglos del carril | En revisión, encima de `apoyo/carril-b` | fix/empresa-filtros-y-avisos | [#103](https://github.com/nalytox/SwipeZen/pull/103) |
| Modelo de la empresa | En revisión, encima del #101. Sin datos todavía, así que sin ninguna nota | feat/modelos-empresa | [#102](https://github.com/nalytox/SwipeZen/pull/102) |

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
| El Match trae el id de su postulación (D-033) | En revisión, encima del #37 | [#42](https://github.com/nalytox/SwipeZen/pull/42) |
| El menú vuelve arriba y el foco en un título se nota (C-07) | En revisión, encima del #79 | [#95](https://github.com/nalytox/SwipeZen/pull/95) |
| Salir sin señal en la app, e imágenes en el APK de prueba | En revisión, encima del #46 | [#96](https://github.com/nalytox/SwipeZen/pull/96) |
| Tope por lado en las imágenes (C-06) | En revisión, encima del #59 | [#99](https://github.com/nalytox/SwipeZen/pull/99) |
| Límites de la demo en la guía y descargas canceladas | En revisión, encima del #60 | [#100](https://github.com/nalytox/SwipeZen/pull/100) |
| La planilla del examen y arreglos antes de generar | En revisión, encima del #51 | [#101](https://github.com/nalytox/SwipeZen/pull/101) |

Estados posibles: Bloqueada, Lista, En curso, En revisión (PR abierto), Fusionada.

## Bloqueos

Ninguno.

## Solicitudes al carril A

- **Antes de correr los cuadernos de `modelos/`, esperar el #101.** La etiqueta no guardaba qué experiencias contó Qwen, el examen tenía una sola persona por ocupación y había prácticas que pedían años. Agregarlo después obliga a generar todo de nuevo.
- Agregar a D-036, en el #64, que ningún lado de una imagen puede pasar de 16.383 píxeles (#99).
- El resto de lo que encontró la revisión de sus PR ya va resuelto en el #95, #96, #99 y #100, cada uno encima del suyo.

## Respuesta a los pedidos de A para E1.1

Los seis quedaron como los pediste. Están en C-05, C-06 y `docs/api/auth.md`. La web de E1.2 ya funciona contra esta API: login de los dos roles, sesión que sobrevive a recargar, cierre de sesión, guards y recuperación de contraseña.

- `refresh` tiene su propio límite de intentos, 30 veces mayor que el del login, porque la web lo llama en cada carga de página.
- Para los E2E de E1.3, sube `AUTH_RATE_LIMIT` en el entorno de la API: con 10 intentos por IP, varias corridas sobre la misma API dan 429 en el login.
- En los E2E, cada test inicia su propia sesión. Un `storageState` guardado trae un refresh que otro test ya rotó, y usarlo pasados 10 segundos cierra la sesión (D-024).
- Para que `webServer` sepa que la API está lista, sirve `GET /api/v1/auth/me`, que responde 401.
- `CV` y `PHOTO` exigen Bearer, así que un `<img>` no los carga (C-06). `LOGO` y `JOB_IMAGE` sí.

## Respuesta a los pedidos recientes de A

- **#37 sobre `main`:** usé la rama `apoyo/b4.2-sobre-main`. Comparé archivo por archivo y no se perdió nada.
- **#42 después del #36:** rehecho, sin `sample.ts` y con las decisiones de los dos.
- **Avisos que cruzan de cuenta, la experiencia que aún no empieza y el teléfono con marcas invisibles:** en el #103.
- **El CV en la app de Android:** sigue pendiente. `useResume.ts` tiene que llamar a `shareFile`, que llega con el #45.
- **B3.1:** cambiar las preguntas bloquea la oferta con `FOR UPDATE`.

## Por dónde seguir

Todos los PR abiertos se revisaron y se ensayaron juntos en el #93, que corre lint, tipos, tests, los E2E de los dos tamaños y el emulador.

**Cada cadena se fusiona de arriba hacia abajo:** el último PR entra en el anterior, y así hasta el que apunta a `main`. Así no hay choques dentro de la cadena. Al revés, cada squash obliga a rehacer los que siguen.

| Cadena | Orden |
|---|---|
| CI | #92, primero que todos: desde ahí los demás corren los E2E |
| Empresa | #43 → #42 → #37 → `main`. Después #97, y al final #103 y #98, que se pasan a `main` |
| Kit | #95 → #79 → #75 → #62 → #50 → #49 → `main` |
| Android y perfil | #81 → #77 → #72 → #66 → #46; #67, #76, #88 y #96 → #46; #46 → #45 → #44 → `main` |
| Explorar | #94 → #84 → #82 → #78 → #74 → #69 → #63 → #53 → #41 → `main` |
| Demo | #100 → #60 → #48 → #47; #71 → #68 → #47; #61 → #47; #47 → `main` |
| Sesión y subidas | #70 → #52 → `main`; #99 → #59 → `main` |
| Modelos | #102 → #101 → #51 → `main` |
| Sueltos | #56, #65, #73, #80, #85, #86, #87, #89, #90 y #91. El #83, después del #37. El #64, al final |

El #54 y el #55 ya vienen dentro del #63: entran con la cadena de Explorar y después se cierran. Fusionarlos aparte choca.

Ensayé ese orden con squash, PR por PR. Quedan cinco choques chicos entre cadenas, todos resueltos en el #93: los imports de `ProfileForm.vue` (#44 con el kit), el lockfile (#47), `apps/api/package.json` y el lockfile (#59), los imports de `applications.service.ts` (#83 con el #37) y `DECISIONES.md` (#64 con el #42).

## Notas

- **De alguien aceptado que todavía no confirma, la empresa no puede volver al CV ni a la carta.** Sale de postulantes al decidir y aparece en Matches recién cuando confirma. Falta una entrada para los aceptados, que la lámina tampoco dibuja: lo decide Arnaldo.
- **La empresa en la app de Android** necesita su tarjeta: abrir un CV, y que el botón Atrás pregunte antes de botar lo escrito en una oferta o en el perfil.
- **La comuna en el formulario de ofertas** pasa de escribir con sugerencias a una lista de 346 opciones con el #50. En el teléfono, la lista no trae buscador. Lo decide Arnaldo.
- Si la red se corta justo al crear una oferta y sí llegó a guardarse, reintentar crea otra (B2.2).
- En la postulación abierta desde un Match, el menú sigue marcando Ofertas, porque depende de la ruta. Cambiarlo pide tocar `RoleLayout`, que es común.
- Al releer una oferta que otra pestaña cambió, el aviso podría salir en otra cuenta si el cambio de cuenta cae en ese instante (`reload`, en `JobFormView.vue`). Muy poco probable.
- Matches de la empresa y del candidato son la misma pantalla con otros textos, salvo el enlace del nombre. Con todo en `main`, conviene llevar a una zona común la lista, el enlace del teléfono, el ajuste de las palabras largas, `isFocusLost`, `fetchFile` y `formatPeriod`. En ese mismo cambio se borra `SampleNotice`, que ya no usa nadie.
- Si una empresa escribe dos teléfonos en el mismo campo, el enlace para llamar los junta.
- Si la persona sale mientras sube el logo o la imagen y vuelve antes de que termine, no se ve hasta recargar, igual que el CV en A2.2.
- Un email inválido responde "Inválido dirección de correo electrónico", que es el texto de Zod.
- B2.3 es solo el panel. `POST /employer/jobs/:id/image` no se hizo: la tarjeta muestra la imagen de la empresa (D-028).
- Tras un rechazo o un retiro, la empresa sigue viendo el perfil y la carta: D-008 solo corta el CV y la foto.
- Cada worktree puede tener su base de test con `DATABASE_URL_TEST` en su `.env`: si no existe, se crea sola. Los tests de la API se corren desde `apps/api` o con `npm test`.
- Para M4b.3: `WEB_ORIGIN` solo acepta http y https, y la app de iOS usa `capacitor://localhost`.

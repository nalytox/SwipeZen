# Estado del carril B (empleador)

Dueño: Arnaldo González (@nalytox). Solo el orquestador de B edita este archivo, dentro de los PRs de sus tarjetas.

**Última actualización:** 2027-01-02.

## Etapa actual

Etapa 4 terminada. Todo lo que estaba abierto en los dos carriles entró junto, con el [#93](https://github.com/nalytox/SwipeZen/pull/93): cada PR se revisó por separado, y el conjunto pasó lint, tipos, tests, los E2E de los dos tamaños y el emulador de Android. Abajo, cada tarjeta nombra el PR donde está su detalle.

Encima del #93 hay cuatro PR en revisión: #107 y #109, que van en ese orden, #108 y #110.

## Tarjetas

| ID | Estado | Rama | PR |
|---|---|---|---|
| E1.0 | Fusionada | feat/e1.0-monorepo | [#1](https://github.com/nalytox/SwipZen/pull/1) |
| E1.1 | Fusionada | feat/e1.1-api-base | [#4](https://github.com/nalytox/SwipZen/pull/4) |
| B2.1 | Fusionada | feat/b2.1-api-perfil-empresa, feat/b2.1-pantalla-perfil, feat/b2.1-imagen-empresa | [#8](https://github.com/nalytox/SwipZen/pull/8), [#17](https://github.com/nalytox/SwipeZen/pull/17), [#25](https://github.com/nalytox/SwipeZen/pull/25) |
| B2.2 | Fusionada | feat/b2.2-api-ofertas, feat/b2.2-formulario | [#9](https://github.com/nalytox/SwipZen/pull/9), [#26](https://github.com/nalytox/SwipeZen/pull/26) |
| B2.3 | Fusionada | feat/b2.3-panel | [#31](https://github.com/nalytox/SwipeZen/pull/31) |
| B4.1 | Fusionada | feat/b4.1-postulantes | [#32](https://github.com/nalytox/SwipeZen/pull/32) |
| B4.2 | Fusionada | feat/b4.2-decidir | [#37](https://github.com/nalytox/SwipeZen/pull/37) |
| B4.3 | Fusionada, también el contacto en la lista (D-032) | feat/b4.3-matches, feat/b4.3-contacto-lista | [#33](https://github.com/nalytox/SwipeZen/pull/33), [#38](https://github.com/nalytox/SwipeZen/pull/38) |
| B4.4 | Fusionada, con el enlace a la postulación | feat/b4.4-matches-empresa, feat/b4.4-enlace-postulacion | [#39](https://github.com/nalytox/SwipeZen/pull/39), [#43](https://github.com/nalytox/SwipeZen/pull/43) |
| B3.1 | Fusionada | feat/b3.1-preguntas | [#97](https://github.com/nalytox/SwipeZen/pull/97) |
| X4.1 | Fusionada: la prueba y los E2E en CI | feat/x4.1-flujo-completo, chore/shared-e2e-en-ci | [#98](https://github.com/nalytox/SwipeZen/pull/98), [#92](https://github.com/nalytox/SwipeZen/pull/92) |
| Arreglos del carril | Fusionados | fix/empresa-filtros-y-avisos | [#103](https://github.com/nalytox/SwipeZen/pull/103) |
| La empresa en la app de Android | En revisión. Abre el CV y pregunta antes de botar lo escrito | feat/empresa-android | [#107](https://github.com/nalytox/SwipeZen/pull/107) |
| Auditoría de la empresa | En revisión. Encima del #107 | fix/auditoria-empresa-completa | [#109](https://github.com/nalytox/SwipeZen/pull/109) |
| Modelo de la empresa | Fusionado el código, y en revisión los arreglos del #110. Sin datos todavía, así que sin ninguna nota | feat/modelos-empresa, fix/modelos-antes-de-correr | [#102](https://github.com/nalytox/SwipeZen/pull/102), [#110](https://github.com/nalytox/SwipeZen/pull/110) |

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
| El Match trae el id de su postulación (D-033) | Fusionado | [#42](https://github.com/nalytox/SwipeZen/pull/42) |
| El menú vuelve arriba y el foco en un título se nota (C-07) | Fusionado | [#95](https://github.com/nalytox/SwipeZen/pull/95) |
| Salir sin señal en la app, e imágenes en el APK de prueba | Fusionado | [#96](https://github.com/nalytox/SwipeZen/pull/96) |
| Tope por lado en las imágenes (C-06) | Fusionado | [#99](https://github.com/nalytox/SwipeZen/pull/99) |
| Límites de la demo en la guía y descargas canceladas | Fusionado | [#100](https://github.com/nalytox/SwipeZen/pull/100) |
| La planilla del examen y arreglos antes de generar | Fusionado | [#101](https://github.com/nalytox/SwipeZen/pull/101) |
| Lo que la auditoría encontró en zonas comunes: doble clic en los diálogos, menú con filtro y topes que protegen la memoria | En revisión | [#108](https://github.com/nalytox/SwipeZen/pull/108) |

Estados posibles: Bloqueada, Lista, En curso, En revisión (PR abierto), Fusionada.

## Bloqueos

Ninguno.

## Solicitudes al carril A

- Poner al día `estado-dev-a.md` con lo que entró en el #93.

## Respuesta a los pedidos de A para E1.1

Los seis quedaron como los pediste. Están en C-05, C-06 y `docs/api/auth.md`. La web de E1.2 ya funciona contra esta API: login de los dos roles, sesión que sobrevive a recargar, cierre de sesión, guards y recuperación de contraseña.

- `refresh` tiene su propio límite de intentos, 30 veces mayor que el del login, porque la web lo llama en cada carga de página.
- Para los E2E de E1.3, sube `AUTH_RATE_LIMIT` en el entorno de la API: con 10 intentos por IP, varias corridas sobre la misma API dan 429 en el login.
- En los E2E, cada test inicia su propia sesión. Un `storageState` guardado trae un refresh que otro test ya rotó, y usarlo pasados 10 segundos cierra la sesión (D-024).
- Para que `webServer` sepa que la API está lista, sirve `GET /api/v1/auth/me`, que responde 401.
- `CV` y `PHOTO` exigen Bearer, así que un `<img>` no los carga (C-06). `LOGO` y `JOB_IMAGE` sí.

## Respuesta a los pedidos recientes de A

- **Avisos que cruzan de cuenta, la experiencia que aún no empieza y el teléfono con marcas invisibles:** en el #103.
- **El CV en la app de Android:** en el #107.
- **B3.1:** cambiar las preguntas bloquea la oferta con `FOR UPDATE`.

## Por dónde seguir

1. En cada copia del repo: traer `main`, `npm ci` y `npm run db:migrate`. Hay dependencias nuevas y una migración (#52).
2. Llevar a una zona común lo que quedó repetido entre los carriles (ver Notas).
3. Los modelos, **cuando haya entrado el #110**: correr los cuadernos de `modelos/comun`, una sola persona, y compartir la carpeta como dice `modelos/README.md`.
4. La demo en línea, con `docs/DESPLIEGUE.md`.

## Notas

- **De alguien aceptado que todavía no confirma, la empresa no puede volver al CV ni a la carta.** Sale de postulantes al decidir y aparece en Matches recién cuando confirma. Falta una entrada para los aceptados, que la lámina tampoco dibuja: lo decide Arnaldo.
- **La empresa en la app de Android** no se ha probado en un teléfono ni en el emulador: el recorrido de CI es el del candidato.
- **El mazo de postulantes en escritorio** va centrado y sin el detalle al lado, como sí lo tiene el del candidato. Lo decide Arnaldo.
- Con la letra al 200 %, un aviso largo tapa buena parte de la pantalla.
- **La comuna en el formulario de ofertas** pasó de escribir con sugerencias a una lista de 346 opciones (#50). En el teléfono, la lista no trae buscador. Arnaldo puede pedir que vuelva.
- Si la red se corta justo al crear una oferta y sí llegó a guardarse, reintentar crea otra (B2.2).
- En la postulación abierta desde un Match, el menú sigue marcando Ofertas, porque depende de la ruta. Cambiarlo pide tocar `RoleLayout`, que es común.
- Al releer una oferta que otra pestaña cambió, el aviso podría salir en otra cuenta si el cambio de cuenta cae en ese instante (`reload`, en `JobFormView.vue`). Muy poco probable.
- Matches de la empresa y del candidato son la misma pantalla con otros textos, salvo el enlace del nombre. Conviene llevar a una zona común la lista, el enlace del teléfono, el ajuste de las palabras largas, `isFocusLost`, `fetchFile` y `formatPeriod`. En ese mismo cambio se borra `SampleNotice`, que ya no usa nadie.
- Si una empresa escribe dos teléfonos en el mismo campo, el enlace para llamar los junta.
- Si la persona sale mientras sube el logo o la imagen y vuelve antes de que termine, no se ve hasta recargar, igual que el CV en A2.2.
- Un email inválido responde "Inválido dirección de correo electrónico", que es el texto de Zod.
- B2.3 es solo el panel. `POST /employer/jobs/:id/image` no se hizo: la tarjeta muestra la imagen de la empresa (D-028).
- Tras un rechazo o un retiro, la empresa sigue viendo el perfil y la carta: D-008 solo corta el CV y la foto.
- Cada worktree puede tener su base de test con `DATABASE_URL_TEST` en su `.env`: si no existe, se crea sola. Los tests de la API se corren desde `apps/api` o con `npm test`.
- Para M4b.3: `WEB_ORIGIN` solo acepta http y https, y la app de iOS usa `capacitor://localhost`.

# Estado del carril A (candidato)

Dueño: Felipe Scanda (@FelipeScanda). Solo el orquestador de A edita este archivo, dentro de los PRs de sus tarjetas.

**Última actualización:** 2026-12-28, al cerrar A4.1.

## Etapa actual

Etapa 4. Las Etapas 2 y 3 están fusionadas. A4.1 se cierra con sus E2E contra la API real de B4.3. A4.2 está en curso y depende de que `GET /matches` traiga el contacto (D-032).

## Tarjetas

| ID | Estado | Rama | PR |
|---|---|---|---|
| E1.2 | Fusionada | feat/e1.2-web-base | #2 |
| Correcciones de E1.2 | Fusionada | chore/shared-ajustes-web | #5 |
| E1.3 | Fusionada | feat/e1.3-integracion | #7 |
| A2.1 | Fusionada | feat/a2.1-perfil-candidato | #13 |
| A2.2 | Fusionada (API #16, pantallas #19) | feat/a2.2-pantallas | #19 |
| A2.3 | Fusionada (API #15, pantallas #20, filtros e imagen #22) | feat/a2.3-filtros-imagen | #22 |
| A2.4 | Fusionada | feat/a2.4-por-completar | #23 |
| A3.1 | Fusionada | feat/a3.1-asistente | #24 |
| A3.2 | Fusionada | feat/a3.2-postulaciones | #28 |
| A3.3 | Fusionada | feat/a3.3-archivos-empresa | #27 |
| A4.1 | Fusionada (#30). E2E con la API real, en revisión | feat/a4.1-api-real | #30 |
| A4.2 | En revisión: PR en borrador, a la espera de D-032 en la API | feat/a4.2-matches | |

Estados posibles: Bloqueada, Lista, En curso, En revisión (PR abierto), Fusionada.

## Bloqueos

- Ninguno.

## Solicitudes al carril B

- `GET /matches` con el contacto de la otra parte (D-032). A4.2 no se puede fusionar antes.
- B3.1: `PUT /employer/jobs/:id/questions` tiene que bloquear la oferta con `FOR UPDATE`, como `deleteJob`, antes de contar postulaciones y cambiar preguntas. `POST /applications` la bloquea con `FOR SHARE`: así nadie postula con las preguntas viejas.
- Detalles del kit que aparecieron al armar las pantallas:
  - En escritorio, `ToastHost` tapa el menú y bloquea sus clics mientras dura el aviso.
  - Con letra al 200 %, el texto de `AppTextarea` se encima con su ayuda, y los botones de la tarjeta quedan bajo el menú o cortados.
  - `AppSelect` lista "Selecciona una opción" aunque ya haya "Cualquiera".
  - En 360×640, el menú corta el contorno del foco de "Me interesa".
  - La regla de "Contrato indefinido" está dentro de `OfferCard` y el detalle la repite: conviene llevarla a `format.ts`.
  - `scrollBehavior`, en `router/index.ts`, sube la página también cuando solo cambia la query. Explorar lo compensa al filtrar.
  - `AppSelect` guarda mucho espacio a la derecha: en dos columnas corta "Universitarios" y "Por obra o faena".
  - A 320×568, una tarjeta con cargo y lugar muy largos deja los botones 44 px bajo el menú.
- Propuesta de `chore(shared)`: mover `employer/fields.ts` y la regla del teléfono a `common`. A2.1 las importa desde `employer/`, solo para leer, y así las dos fichas validan igual. Conviene hacerlo cuando #9 y #12 estén fusionados, porque también usan ese archivo. En el mismo PR pueden ir a `tests/helpers/` los helpers `loginWithoutProfile` y `raceOnProfiles`, que hoy están repetidos.

## Pendientes conocidos

- **Refresh y login cruzados:** si un refresh de la sesión anterior y un login se cruzan, la web descarta la respuesta vieja, pero su cookie podría llegar después y pisar la nueva; se notaría al recargar. Deducido del código, sin reproducir. En la práctica es difícil: la pantalla de ingreso aparece cuando el refresh inicial ya terminó.
- **Carga inicial sin respuesta:** si la API acepta la conexión y no contesta, el spinner sigue hasta que el navegador corte. Ponerle un límite al refresh exige decidir el tiempo según dónde se despliegue la API.
- **Subida de CV al salir de Perfil (A2.2):** si se sale mientras sube y se vuelve antes de que termine, el CV nuevo no aparece hasta recargar. El archivo sí queda guardado. Resolverlo exige que `useUpload` siga la subida fuera de la pantalla.
- **Descarga del CV en Android (A2.2):** usa un enlace `blob:` con `download`, que puede no funcionar en el WebView de Capacitor. Hay que probarla en un teléfono.

- **PDF de los E2E (A2.2 y A3.1):** los CV que suben los E2E quedan en la carpeta local de archivos aunque se borren sus filas. Es solo en desarrollo y se puede vaciar a mano.

- **Aceptada mientras se retira (A3.2):** si la empresa acepta con la confirmación de retiro abierta, el retiro igual se hace, sin avisarle a la persona que la habían elegido. C-01 lo permite. Evitarlo exige que la API reciba el estado que vio la persona.

## Notas

- Explorar (A2.3): los endpoints están en `docs/api/feed.md`. El feed filtra por modalidad (una o varias), área, sueldo desde con su moneda, con sueldo publicado y fecha de publicación. Felipe pidió adelantar los tres últimos, que la propuesta dejaba para la Etapa 5. La web manda solo los filtros en uso y repite el parámetro para varias modalidades (`modality=HYBRID&modality=REMOTE`). En la web, los filtros viven en la URL de `/candidato`. Los E2E insertan sus ofertas con `e2e/pages/candidate/offers.ts`, solo en localhost, y las borran al terminar. La imagen de la empresa se arma en `OfferCard.vue`, alrededor de `CardFace`: la vista previa de B2.1 puede usar esa misma tarjeta. En pantallas de menos de 640 px de alto no se muestra.
- Por completar (A2.4): `GET /feed/pending` trae las ofertas con interés y sin ninguna postulación, tampoco retirada. "Postular" abre el asistente.
- Asistente (A3.1): `POST /applications` está en `docs/api/applications-candidate.md`. El borrador vive en `applyDraft.ts`, por cuenta y por oferta, en `sessionStorage`. Al enviar muestra "Postulación enviada", con enlace a Postulaciones. En los E2E, `own.signUp({ isReady: true })` crea una cuenta con perfil y CV.
- Mis postulaciones (A3.2): "Retirar postulación" y "Declinar" llaman a `POST /applications/:id/withdraw`, y es definitivo. "Confirmar Match" llama a `POST /matches` y lleva a "Hay Match" (A4.1). En los E2E, `own.decide(offer, status)` acepta o rechaza como lo haría la empresa.
- Archivos (A3.3): la empresa ve el CV de la postulación y la foto vigente mientras la postulación esté en `PENDING`, `ACCEPTED` o `MATCH`. B4.1 los pide con la sesión, no con un `<img>` ni un enlace directo.
- Perfil del candidato (A2.1): los endpoints están en `docs/api/candidates.md`. `CandidateProfile` es `CandidateForEmployer` más `phone` y `comunaCode`, que la empresa no recibe, y el email de la cuenta viene de `auth.user`. Las fotos y los CV exigen la sesión, así que la web los pide con `fetchFile` (`api/candidate/files.ts`), no con un `<img>` ni un enlace directo.
- La web arranca con `npm run dev -w @swipzen/web`. La demo del mazo está en `/demo/explorar`, solo en desarrollo.
- `SwipeDeck` es común: el carril B lo puede usar para el mazo de postulantes cambiando `acceptLabel` y `rejectLabel` ("Aceptar" y "Rechazar").
  - Recuerda los ids ya decididos: la pantalla puede agregar, quitar o filtrar ítems sin que se salten ni se repitan tarjetas. Un arreglo nuevo con los mismos ítems ya no reinicia el mazo.
  - Si una decisión no se pudo guardar, `restore(id)` (expuesto por el componente) vuelve a mostrar la tarjeta. Quitar el ítem de la lista y reponerlo hace lo mismo.
  - La tarjeta restaurada queda arriba de la actual, así que la pantalla debe avisar con un toast. Si la pantalla recarga la lista tras cada decisión, debe descartar las respuestas antiguas: una que traiga de vuelta un ítem ya quitado lo mostraría otra vez. Explorar no lo usa: repone la oferta detrás de la que está a la vista, con `useFeed.restore`.
  - `swipe-left` y `swipe-right` salen al decidir, no al terminar la animación. `empty` sale al terminar.
- `AppInput` siempre emite texto, también con `type="number"`: la pantalla convierte a número antes de validar.
- Si el refresh falla por algo que no es un 401 (red, 429 o 500), la sesión se conserva y la llamada rechaza con ese error, para que la pantalla ofrezca reintentar.
- Playwright levanta la web y la API. Usa la base `swipzen` con el seed; los pasos están en el README. `e2e/support/auth.ts` trae `loginAs`, `logout`, `menu` y `expectNoHorizontalOverflow`. Cada test inicia su sesión, sin `storageState` (D-024).
- Las pantallas del candidato ya usan datos reales: A4.2 borró `features/candidate/sample.ts`. Las del empleador que sigan con `features/employer/sample.ts` lo avisan con `SampleNotice`: cada tarjeta que conecte una quita su import y su aviso, y la última borra el archivo.
- Si `auth.logout()` falla, rechaza y la sesión sigue. Una petición que quedó en curso al cambiar de sesión se rechaza con su 401 y no se repite con la cuenta nueva; las subidas de `useUpload` hacen lo mismo. Si otra pestaña entró con otra cuenta, el siguiente refresh cierra esta sesión y lleva a `/ingresar`.
- Los enlaces y botones dentro de una tarjeta del mazo reciben el clic, y arrastrar desde ellos decide la tarjeta sin navegar.
- `tests/components/ui/contrast.test.ts` mide el contraste de cada par de colores del kit.
- `npm run test:e2e` no arranca si hay otro `vite` del proyecto corriendo (Vite 8 usa un lock por proyecto). `reuseExistingServer` reutiliza uno que ya esté en el puerto 5173.

# Estado del carril A (candidato)

Dueño: Felipe Scanda (@FelipeScanda). Solo el orquestador de A edita este archivo, dentro de los PRs de sus tarjetas.

**Última actualización:** 2027-01-02.

## Etapa actual

Etapa 4 terminada. La Etapa 4b partió antes, con el acuerdo de los dos: M4b.1 y M4b.2 están en revisión. También están en revisión la demo, el kit, la API común, el modelo y los arreglos de una auditoría del carril.

Para seguir, ver "Por dónde seguir".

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
| A4.1 | Fusionada, también sus E2E con la API real | feat/a4.1-api-real | #30 y #35 |
| A4.2 | Fusionada | feat/a4.2-matches | #36 |
| M4b.1 y M4b.2 | En revisión, con un flujo de prueba en el emulador | feat/m4b-emulador | #44, #45 y #46 |
| Demo en línea | En revisión | feat/demo-imagen, docs/despliegue, chore/shared-salud | #47, #48, #68 y #71 |
| Kit de la web | En revisión (1, 2, navegación y avisos). El 3 espera a otros PR | chore/shared-formularios, chore/shared-navegacion | #49, #50, #62, #75 y #79 |
| API común y archivos | En revisión | chore/shared-sesion, chore/shared-subidas, feat/storage-s3 | #52, #59, #60, #61, #70 y #83 |
| Modelo del candidato | En revisión | feat/modelos-candidato | #51 |
| Arreglos de la auditoría | En revisión | fix/… | #41, #53 a #56, #63, #65 a #67, #69, #72, #73, #74, #76 a #78, #80 a #82 y #84 a #91 y #94 |

Estados posibles: Bloqueada, Lista, En curso, En revisión (PR abierto), Fusionada.

## Bloqueos

- Ninguno.

## Solicitudes al carril B

- El #37 chocaba con `main` en 24 archivos, casi todos por el squash del #32. La rama `apoyo/b4.2-sobre-main` lo trae resuelto: basta con juntarla en `feat/b4.2-decidir`.
- El #42 va después del #36. Choca con él en `sample.ts`, que A4.2 borra, y con el #34 en `CONTRATOS.md` y `DECISIONES.md`: se conservan las filas de los dos.
- En la app Android, la empresa no puede abrir el CV de un postulante: `employer/applications/useResume.ts` usa un enlace `blob:`, que el WebView no descarga. Con el #45 en `main`, basta con llamar a `shareFile` de `native/` cuando `isNative()`, como hace el perfil del candidato. Hace falta antes de repartir el APK a empresas.
- #37: si una decisión sobre un postulante falla después de cerrar sesión y entrar con otra cuenta, el aviso sale en la cuenta nueva con el nombre del postulante (`ApplicantsDeckView.vue`, y por lectura también `review` en `ApplicationDetailView.vue`). Basta con comparar `currentSession()` antes de avisar, como en el mazo del candidato.
- El detalle del postulante (`formatPeriod` en `ApplicationDetailView.vue`) muestra "mar 2028 – actualidad" si la experiencia aún no empieza. En Perfil ya dice "desde mar 2028" (#90).
- La regla del teléfono (`packages/shared/src/employer/profile.ts`) rechaza un número pegado con marcas invisibles de dirección, que en pantalla se ve correcto. Es poco frecuente: bastaría quitar `\p{Cf}` antes de validar.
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
- **Descarga del CV en Android (A2.2):** la resuelve el #45.

- **PDF de los E2E (A2.2 y A3.1):** los CV que suben los E2E quedan en la carpeta local de archivos aunque se borren sus filas. Es solo en desarrollo y se puede vaciar a mano.

- **Aceptada mientras se retira (A3.2):** si la empresa acepta con la confirmación de retiro abierta, el retiro igual se hace, sin avisarle a la persona que la habían elegido. C-01 lo permite. Evitarlo exige que la API reciba el estado que vio la persona.

- **Encontrados en la auditoría, sin arreglar.** Del carril A:
  - Un perfil no tiene tope de experiencias ni de estudios. Si se corta la respuesta al agregar uno y se reintenta, queda repetido.
  - `resumes.test.ts` falla con la zona horaria `Pacific/Auckland`. Dos tests de foco de `matches.test.ts` no prueban el foco.
  - El detalle no muestra jornada ni experiencia. Al terminar de cargar, pierde el foco.
  - La carta de una postulación queda en `sessionStorage` después de cerrar sesión.
  - `applications.spec.ts` falló una vez en su línea 86, porque apareció el ingreso. No se repitió y no se sabe la causa.
  - Con un token de una cuenta borrada, guardar el perfil da 500. La app no permite borrar cuentas.
  - La sesión de la app se cierra si se pierde la respuesta al renovarla y la red sigue caída más de 10 segundos. Evitarlo pide cambiar D-024.
  - Con la misma experiencia abierta en dos pestañas, gana la última que guarda.
  - Avisar si un Match no se pudo confirmar cuando la persona ya cambió de pantalla: hecho en el #78, falta que Felipe lo confirme.
  - Dos avisos que pueden salir en otra pantalla no nombran la oferta ("Ya habías decidido sobre esta oferta."), y "Más tarde" no muestra que está esperando.
  - Al salir y volver a Perfil con el CV o la foto subiendo, se ven los anteriores hasta recargar.
  - Al terminar un envío, Postulaciones suma la nueva, pero no actualiza el estado de las otras.
  - `isFocusLost` y `showSaveError` repiten un criterio, y `mayHaveArrived` está dos veces, porque salieron de ramas distintas. Se unen cuando las dos estén en `main`.
  - `GET /feed/pending` puede dar 500 si la empresa borra una oferta justo entre sus dos lecturas.
- **Encontrados en la auditoría, sin arreglar.** Comunes:
  - `CardFace` achica demasiado un cargo con una palabra muy larga: 7 px en un teléfono de 320. Las otras pantallas ya tienen un mínimo de 12.
  - `ToastHost` no corta las palabras largas, y 4 segundos son pocos para un aviso con el nombre de la oferta.
  - Si la sesión vence al guardar, la app lleva al ingreso sin explicar por qué.
  - Al ingresar con campos vacíos, el foco no va al primer error. Si falla cerrar sesión, o si la API rechaza el ingreso o el registro, el foco se pierde.
  - "Cerrar sesión" borra lo escrito en Perfil sin preguntar.
  - En recuperar la contraseña: con la sesión abierta dice "Ya puedes ingresar" y lleva a Inicio, y el foco se pierde al pedir el correo y en "Pedir un enlace nuevo".
  - Cerrar sesión en una pestaña vieja podría cerrar la de otra cuenta. No se reprodujo.
  - El aviso de que una pantalla no se pudo descargar sale también cuando el asistente ya decidió no avisar.
  - Si la red con la base queda muda, una consulta que ya estaba en curso puede seguir esperando.
  - En Ingresar, con pantallas angostas, "Olvidé mi contraseña" tapa el borde de "Crear cuenta".
  - `docs/api/README.md` nombra `CreateApplicationInput`; se llama `ApplicationInput`. La parte de filtros de `CONTRATOS.md` está atrasada.

## Por dónde seguir

1. Tras cada fusión, pasar la rama siguiente a `main` y volver a correr todo. El orden está en la primera línea de cada PR.
2. En Explorar, el orden es #41, #53, #63, #69, #74, #78, #82 y #84.
3. Al entrar #53, #54 y #55: pasar el #63 a `main` y marcarlo como listo. Después los que siguen, igual.
4. Choques esperados: #59 con #60 en `package.json` (van las dos dependencias, y `npm install`), y #50 con #58 en los imports de `ProfileForm.vue`.
5. Después del #52, correr `npm run db:migrate`.
6. Kit 3: llevar a una zona común lo que usan los dos carriles (comunas, `MODALITY_LABELS`, `fetchFile`, la regla del teléfono, la lista de Matches, `wordWidth` y los límites de archivos). Espera a #37, #39 y B3.1.
7. Auditoría: van dieciséis rondas. La API lleva tres seguidas sin fallos (quinta, sexta y novena). En la web, la novena encontró un texto equivocado en Matches (#84) y la décima, en navegador, los botones del mazo fuera de la pantalla en un portátil (#85). La undécima, que ampliar con dos dedos descartaba la oferta (#86, común) y unos botones de los filtros encimados a 1180 px (#85). La duodécima, que al reintentar una postulación ya guardada, si la empresa había borrado la oferta, parecía que no llegó (#87). La decimotercera, que en la app Android la carta se perdía si el sistema la cerraba en segundo plano (#88). La decimocuarta comparó los documentos con el código: dos textos que no decían todo (#89). La decimoquinta no encontró fallos en los arreglos recientes, pero sí que el lector de pantalla no decía qué oferta viene tras decidir (#91, común) y una fecha futura mal descrita en Perfil (#90). La decimosexta, con lector de pantalla y teclado, que con cero ofertas los filtros no avisaban (#94) y que "Borrar" no decía que es definitivo (#81). Termina con dos seguidas sin nada nuevo.
8. Modelo: multilingual-e5-small sin entrenar ya está medido, en `modelos/candidato/RESULTADOS.md` (#51). Sigue lo que corre Felipe en Colab.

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

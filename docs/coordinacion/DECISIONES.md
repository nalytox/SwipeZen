# Decisiones

Ajustes a `docs/PROPUESTA_TECNICA.md`. Donde una decisión contradice la propuesta, gana la decisión. Solo se agregan entradas nuevas (con el siguiente número) dentro de un PR; una decisión vieja no se edita: se reemplaza con otra que la nombre.

"Origen" dice quién la tomó. Las marcadas como propuesta de Claude se pueden discutir en la revisión del PR inicial; si nadie objeta, quedan vigentes.

---

### D-001 · Trigger diferido en lugar de CHECK para los Matches
- **Fecha:** 2026-12-16 · **Origen:** diseño aprobado por Arnaldo.
- **Decisión:** la regla "`matches` solo se inserta en la misma transacción que pone la postulación en `MATCH`" se implementa con un trigger de restricción diferido sobre `matches`, más un test (E1.0).
- **Motivo:** un CHECK de PostgreSQL no puede consultar otra tabla, así que la restricción de la sección 6 de la propuesta no se puede escribir como CHECK.

```sql
CREATE FUNCTION check_match_application_status() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM applications WHERE id = NEW.application_id AND status = 'MATCH'
  ) THEN
    RAISE EXCEPTION 'match requires application in MATCH status' USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

CREATE CONSTRAINT TRIGGER matches_require_match_status
  AFTER INSERT ON matches
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW EXECUTE FUNCTION check_match_application_status();
```

### D-002 · Repo público
- **Fecha:** 2026-12-16 · **Origen:** Arnaldo creó `nalytox/SwipZen` como público.
- **Decisión:** el repo es público. Todo lo que se sube queda a la vista, así que nada de secretos ni datos reales (ORQUESTACION.md, regla 7).
- **Nota:** en un repo público la protección de `main` funciona con la cuenta gratis de GitHub. Si algún día pasa a privado, esa protección requiere GitHub Pro, que viene con el GitHub Student Developer Pack.

### D-003 · Etapa 1 dividida
- **Fecha:** 2026-12-16 · **Origen:** diseño aprobado por Arnaldo.
- **Decisión:** E1.0 (monorepo, shared, schema, CI) y E1.1 (API base, auth, seed) las hace Dev B; E1.2 (web base, kit de UI, swipe) y E1.3 (integración) las hace Dev A. E1.1 y E1.2 corren en paralelo.

### D-004 · Estructura ajustada para que los carriles no se pisen
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude al redactar el manual.
- **Decisión:** sobre la estructura de la sección 5 de la propuesta:
  - `apps/api/src/modules/applications/` se divide en `candidate/` (A) y `employer/` (B); `application-status.ts` queda común.
  - Las rutas web se registran en `router/routes.candidate.ts` y `router/routes.employer.ts`.
  - `packages/shared/src/` se divide en `common/`, `candidate/` y `employer/`, con exports por subruta.
  - Las llamadas web a la API se separan en `api/candidate/` y `api/employer/`.
  - `docs/API.md` se reemplaza por un archivo por módulo en `docs/api/`.
- **Motivo:** cada archivo queda con un solo dueño, así que los PRs de los dos carriles casi no chocan.

### D-005 · Android primero
- **Fecha:** 2026-12-16 · **Origen:** diseño aprobado por Arnaldo.
- **Decisión:** la Etapa 4b empieza por Android. iOS (M4b.3) espera a un Mac o se compila con un runner macOS de GitHub Actions.
- **Motivo:** compilar y probar en el simulador de iOS requiere macOS, y el equipo trabaja en Windows.

### D-006 · Entorno de los chats en la nube
- **Fecha:** 2026-12-16 · **Origen:** comprobado al preparar el repo.
- **Decisión:** en los chats de claude.ai se aceptan Postgres 16 del sistema (sin Docker), `MAIL_TRANSPORT=memory` y Playwright con el Chrome del sistema. CI y los PCs usan Postgres 17.
- **Motivo:** ese entorno no tiene Docker y bloquea la descarga de navegadores de Playwright. El schema no usa nada exclusivo de Postgres 17.

### D-007 · CODEOWNERS y protección de main
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** CODEOWNERS asigna todo a ambos, así que cada PR pide revisión al otro. La protección de `main` exige PR, 1 aprobación y CI en verde, pero no "Require review from Code Owners".
- **Motivo:** con dos personas, exigir code owners por carril dejaría PRs que nadie puede aprobar (nadie aprueba su propio PR). La propiedad por carril se define en ORQUESTACION.md, sección 4.

### D-008 · Quién ve el CV y la foto del candidato
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** el CV y la foto los ve el dueño y el empleador que tiene una postulación de ese candidato a una oferta suya en `PENDING`, `ACCEPTED` o `MATCH`. Tras un rechazo o un retiro, el empleador deja de verlos. Logos e imágenes de oferta son públicos.
- **Motivo:** la propuesta solo regula el CV; la foto es dato personal y sigue la misma regla.

### D-009 · Descartar desde "Por completar"
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** `POST /feed/pending/:jobId/discard` cambia el swipe de esa oferta a `LEFT`. La oferta no vuelve ni al mazo ni a la lista.
- **Motivo:** la propuesta pide poder descartar pero no define el endpoint.

### D-010 · Estados de una oferta
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** se permiten `DRAFT → ACTIVE`, `ACTIVE → PAUSED`, `PAUSED → ACTIVE` y `DRAFT`, `ACTIVE` o `PAUSED → CLOSED`. `CLOSED` es final. Cualquier otro cambio responde 409 `INVALID_JOB_STATUS`.

### D-011 · Límites de contenido
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** hasta 10 preguntas por oferta, cada una de 1 a 200 caracteres; carta de interés de hasta 2000 caracteres.

### D-012 · Perfil mínimo para postular
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** nombre, apellido, teléfono, ciudad, país y profesión, más un CV vigente (C-08).
- **Motivo:** la propuesta exige "un perfil mínimo" sin definirlo. El teléfono se pide porque es el contacto que el empleador recibe al haber Match.

### D-013 · Prisma 7
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** Prisma ORM 7 con generador `prisma-client`, `output` en `apps/api/src/generated/prisma` (ignorado por git), `prisma.config.ts` (carga `.env` de forma explícita y define el seed) y adaptador `@prisma/adapter-pg`.
- **Motivo:** es la versión estable actual; los agentes tienden a copiar patrones de Prisma 6, que ya no sirven.

### D-014 · Swipes
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** un segundo swipe sobre la misma oferta responde 409 `ALREADY_SWIPED`. `POST /applications` crea el swipe a la derecha si no existía, para que una postulación hecha desde el detalle no deje la oferta en el mazo.

### D-015 · Sin ROADMAP.md
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** el backlog de ORQUESTACION.md, sección 7, cumple el papel de `docs/ROADMAP.md`.

### D-016 · El estado de cada carril viaja en los PRs
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** cada orquestador actualiza su `estado-dev-x.md` dentro de los PRs de sus tarjetas, no con PRs aparte.
- **Motivo:** evita PRs que solo cambian el estado y que igual necesitarían la aprobación del otro.

### D-017 · Nombres
- **Fecha:** 2026-12-16 · **Origen:** propuesta de Claude.
- **Decisión:** workspaces `@swipzen/api`, `@swipzen/web` y `@swipzen/shared`; rutas web bajo `/candidato` y `/empresa` (C-07).

### D-018 · Node ^22.22.2 || ^24.15.0 || >=26
- **Fecha:** 2026-12-17 · **Origen:** propuesta de Claude en E1.0.
- **Decisión:** el proyecto declara `node: "^22.22.2 || ^24.15.0 || >=26"`, el mínimo que exigen las herramientas del repo (eslint 10, lint-staged 17 y jsdom 31), y usa `@types/node` ^22 para no usar APIs que Node 22 no tiene. Los PCs y el CI usan Node 24 (`.nvmrc`).
- **Motivo:** los chats de claude.ai en la nube traen Node 22, y la propuesta pedía Node 24. Así el código corre en ambos sin cambios.

### D-019 · Reinicio de la base de test sin `migrate reset`
- **Fecha:** 2026-12-17 · **Origen:** decisión de Arnaldo en E1.0.
- **Decisión:** los tests de la API reinician solo la base de pruebas. El globalSetup borra y recrea el schema `public` con `pg` y luego corre `prisma migrate deploy`. El setup y los helpers se niegan a correr si el nombre de la base no termina en `_test`. Ningún agente pone `PRISMA_USER_CONSENT_FOR_DANGEROUS_AI_ACTION`, y `npm run db:reset` queda para los humanos.
- **Motivo:** Prisma bloquea `prisma migrate reset` cuando lo corre un agente de IA y pide el consentimiento del humano en cada corrida, así que con ese comando los agentes no podrían correr los tests solos. Los tests nunca tocan la base de desarrollo `swipzen`.

### D-020 · Email del empleador en un Match
- **Fecha:** 2026-12-24 · **Origen:** decisión de Arnaldo.
- **Decisión:** en `MatchDetail`, el email que ve el candidato es el `contact_email` del perfil de empresa. Si la empresa no lo llenó, `counterpartContact.email` va en null y la vista muestra solo lo que haya (el teléfono, si existe). Nunca se usa el email de la cuenta del empleador.
- **Motivo:** el email de la cuenta sirve para entrar y recibir avisos, y la empresa no lo eligió como contacto público.

### D-021 · Cómo sabe la API que un login viene del móvil
- **Fecha:** 2026-12-24 · **Origen:** propuesta de Claude, aprobada por Arnaldo para E1.1.
- **Decisión:** login y registro responden en modo móvil (`refreshToken` en el body y sin cookie) solo si la petición trae el header `X-Client: mobile`. Sin él responden en modo web, con la cookie `swipzen_refresh`. `/auth/refresh` y `/auth/logout` no lo necesitan: el modo lo da el lugar por donde llega el token.
- **Motivo:** C-05 define los dos modos, pero no cómo distinguirlos antes de que exista un refresh token. Con el modo web por defecto, un cliente que olvide el header nunca deja el token al alcance de JavaScript.

### D-022 · El registro no crea el perfil
- **Fecha:** 2026-12-24 · **Origen:** propuesta de Claude, aprobada por Arnaldo para E1.1.
- **Decisión:** `POST /auth/register` crea solo el usuario. El perfil nace con el primer `PUT /candidates/me` (A2.1) o `PUT /employers/me` (B2.1). Hasta entonces, su `GET` responde 404 `NOT_FOUND`.
- **Motivo:** el registro pide email, contraseña y rol, pero la base exige nombre y apellido, o nombre de empresa. Crear un perfil con textos vacíos obligaría a cada pantalla a distinguirlo de uno real.

### D-023 · Plazos de sesión y límite de intentos
- **Fecha:** 2026-12-24 · **Origen:** propuesta de Claude, aprobada por Arnaldo para E1.1.
- **Decisión:**
  - El refresh token dura 30 días desde la última renovación.
  - El enlace para restablecer la contraseña dura 1 hora y sirve una vez. Al usarlo se cierran todas las sesiones de esa cuenta.
  - Login, registro, pedir y restablecer contraseña admiten 10 intentos cada 15 minutos por IP, contados por separado. `refresh`, `logout` y `me` comparten un límite 30 veces mayor.
  - El 10 se cambia con la variable `AUTH_RATE_LIMIT`.
- **Motivo:** ni la propuesta ni C-05 fijaban estos valores. El límite de `refresh` es más amplio porque la web lo llama en cada carga de página, también sin sesión. Quienes comparten una red comparten IP, así que para una demo o para los E2E conviene subir `AUTH_RATE_LIMIT`.

### D-024 · Un refresh token repetido
- **Fecha:** 2026-12-24 · **Origen:** propuesta de Claude, aprobada por Arnaldo. Cambia un criterio de aceptación de E1.1.
- **Decisión:**
  - Al usar un refresh token, la API lo cambia por uno nuevo. Durante los 10 segundos siguientes no lo vuelve a cambiar: el nuevo y el anterior reciben ese mismo token nuevo.
  - Cualquier otro refresh token que ya se cambió indica que hay dos copias. La API cierra esa sesión, responde 401 y lo deja en el log. Las demás sesiones de la cuenta siguen abiertas.
  - Cerrar sesión con un refresh token que ya se cambió también cierra la sesión.
  - Para que sea más difícil evitar esa señal:
    - Iniciar sesión o registrarse cierra la sesión de la cookie que reemplaza.
    - Cerrar sesión borra la cookie solo si llegó. Antes, un formulario en otro sitio podía borrarla.
    - Las respuestas no dicen cuántos intentos quedan por IP. Con ese dato, alguien en la misma red sabía cuándo refrescaba el dueño.
- **Motivo:** la rotación estricta de E1.1 perdía la sesión al recargar dos veces seguidas y, con dos pestañas a la vez, mandaba una al login. Además no sacaba a un ladrón: si usaba el token robado antes que el dueño, seguía dentro aunque el dueño volviera a iniciar sesión. Un token ya usado que reaparece indica que hay dos copias, y cerrar la sesión en ese caso es lo que recomienda el RFC 9700 (sección 4.14.2). Los 10 segundos separan ese caso de una recarga doble, y no volver a cambiar el token en ese plazo impide que un ladrón que renueva sin parar lo mantenga siempre abierto.
- **Límites:**
  - La API no sabe cuál de los dos es el dueño, así que él también tiene que volver a entrar en ese dispositivo.
  - El robo se nota recién cuando se usa la segunda copia, y un access token ya entregado sirve hasta 15 minutos más.
  - No se nota si quien copió la cookie también la borró del navegador del dueño, ni si logra usar su copia justo después de cada refresh de él. Restablecer la contraseña cierra todas las sesiones de la cuenta.
  - Un uso legítimo también cierra la sesión si el token anterior llega a la API más de 10 segundos después del cambio. Pasa al cerrar la pestaña mientras carga y volver más tarde, o con una petición atascada en una red muy lenta, y saca también a la pestaña que ya tenía el nuevo.
  - Los 10 segundos se miden con `updated_at` de `refresh_tokens`. Si otra función escribe en esa tabla, los alarga.
  - Cada token nuevo se calcula con `JWT_ACCESS_SECRET`. Si esa clave se filtra, además de cambiarla hay que cerrar todas las sesiones.

### D-025 · Lista fija de categorías
- **Fecha:** 2026-12-25 · **Origen:** propuesta de Claude, aprobada por Arnaldo.
- **Decisión:** la categoría de una oferta y el área de interés de un candidato se eligen de una misma lista, `JOB_CATEGORIES`: Administración y finanzas, Agricultura y agroindustria, Atención al cliente, Comercio y ventas, Construcción, Diseño y marketing, Educación, Gastronomía y turismo, Logística y transporte, Operaciones y producción, Salud, Tecnología y datos, y Otra. Se guarda el texto en español y no un código, porque las pantallas lo muestran tal cual y así nadie mantiene una tabla de nombres. Va en las columnas que ya existen, sin migración.
- **Motivo:** el mazo filtra por categoría (A2.3) y con texto libre cada forma de escribirla queda como una distinta. Ya pasaba entre los dos carriles: "Atención a clientes" en el seed y "Atención al cliente" en los datos de ejemplo de la web.
- **Límites:** agregar una categoría es sumar una línea. Cambiarle el nombre a una exige actualizar también las filas guardadas, y desde la Etapa 4b una app sin actualizar seguiría enviando el nombre antiguo. El seed no pisa lo que ya existe: una base local creada antes conserva las categorías antiguas hasta que una persona corra `npm run db:reset`, que la borra completa, y después `npm run db:seed`.

### D-026 · Identidad visual
- **Fecha:** 2026-12-25 · **Origen:** pedido de Arnaldo: morado suave como color principal, original y profesional, sin los patrones típicos del diseño hecho con IA. La dirección es propuesta de Claude.
- **Decisión:** la web se ve como papel volantín en capas. Las reglas, los colores y las piezas están en `docs/IDENTIDAD.md`, y las siguen los dos carriles.
- **Qué cambia en el uso:**
  - La tarjeta del mazo ya no gira. Al arrastrar, el papel de quien decide cruza la tarjeta.
  - Los botones del mazo llevan su texto además de ✓ y ✗, y en el celular quedan fijos sobre el menú.
  - El verde y el rojo dejan de significar aceptar y rechazar. El rojo queda para errores y para borrar.
- **Motivo:** la base de E1.2 funcionaba, pero se veía genérica: fondo crema con verde, tarjetas redondeadas con sombra, encabezados en degradado e iniciales en cuadritos.

### D-027 · Diseño "Dos mitades" y nombre SwipeZen
- **Fecha:** 2026-12-25 · **Origen:** mockups aprobados por Arnaldo. Reemplaza a D-026.
- **Decisión:** la interfaz sigue `docs/diseno/DISENO.md`, que trae las reglas, las medidas y cada pantalla. Vale para los dos carriles. El producto y el repo se llaman **SwipeZen**, con e; los paquetes siguen siendo `@swipzen/*`.
- **Qué cambia en el uso:**
  - "Explorar" en vez de "Mazo", en el menú y en los textos.
  - Al decir que sí, la tarjeta avanza hasta que su medio círculo calza con el del botón, y recién ahí sale. La decisión se guarda al soltar, no al terminar la animación.
  - En el teléfono no hay barra superior. "Cerrar sesión" queda en Perfil.
  - El estado de una postulación es un dibujo y una frase, en vez de una etiqueta.
- **Motivo:** en D-026 los papeles se encimaban y cargaban la pantalla. Arnaldo pidió algo minimalista, sin figuras solapadas y propio. Con dos mitades, el logo, el gesto, el menú y los estados cuentan el Match con la misma forma.
- **Límites:**
  - El logo lleva el nombre adentro de las dos mitades. Lo eligió Arnaldo entre seis propuestas. Su figura no tiene igual entre las marcas registradas en Chile que se revisaron.
  - El nombre está libre en INAPI y en las tiendas de apps de Chile, revisado el 25 de diciembre de 2026. Las marcas más parecidas son "Swipe" (clases 36 y 42), "SWIPE IT" (35) y "SWIPE NIGHT" (9, 41, 42 y 45). Afuera ya existe Swipezen, un sitio de series cortas. Antes de pedir el registro conviene que lo mire un abogado.
  - Decir que sí toma 1,1 segundos hasta ver la tarjeta siguiente. Descartar, 0,6.

### D-028 · Datos para los filtros y la imagen de la empresa
- **Fecha:** 2026-12-25 · **Origen:** pedido de Arnaldo al aprobar el diseño. La forma de guardarlo es propuesta de Claude.
- **Decisión:**
  - Una oferta guarda su jornada, la experiencia y los estudios que pide, otro idioma, si está abierta a inclusión laboral y su comuna. El tipo de contrato pasa de texto libre a una lista.
  - Las listas se guardan en español, igual que las categorías (D-025). La de contrato suma "Por obra o faena" a las cuatro opciones del diseño: es un contrato común en construcción y agricultura, y sin ella esas ofertas tendrían que mentir.
  - La distancia se mide en línea recta entre comunas. `COMUNAS` trae las 346 con su código oficial y un punto aproximado. No se pide ninguna dirección.
  - La imagen es de la empresa y aparece en todas sus ofertas. Se guarda junto con su forma, `WIDE` o `SQUARE`, para que la tarjeta reserve el espacio antes de cargarla.
- **Motivo:** con texto libre cada forma de escribir un contrato o una ciudad queda como una distinta y no se puede filtrar, lo mismo que pasaba con las categorías. Para un radio de 5 a 100 km basta la comuna: no hace falta un servicio de mapas ni una extensión de Postgres, y la app no sabe dónde vive nadie.
- **Qué adelanta:** la propuesta dejaba los filtros avanzados para la Etapa 5. El diseño aprobado los trae a la A2.3, que los suma de a poco: cada uno funciona por separado.
- **Límites:**
  - Dos lugares de una misma comuna quedan a 0 km, aunque en una comuna grande estén lejos.
  - Solo cubre Chile. Una oferta presencial en otro país no se puede crear mientras la comuna sea obligatoria.
  - La imagen por oferta de la propuesta (`job_offers.image_file_id`, `JOB_IMAGE`) sigue en el schema, sin uso y sin forma. Si algún día se muestra, necesita la suya.
  - Una base local creada antes conserva los contratos antiguos y las ofertas sin comuna, hasta que una persona corra `npm run db:reset`, que la borra completa, y después `npm run db:seed`.
  - De dónde sale cada punto: 246 son la ciudad principal en GeoNames (CC BY 4.0); 47, la de una lista abierta (`comunas-chile-mjt`, MIT); 28, el centro de una comuna de menos de 60 km²; y 25 se corrigieron a mano. Todos se compararon con los límites de la Biblioteca del Congreso Nacional y con otras dos listas de ciudades. El error normal es de 1 km, y en alguna comuna rural puede llegar a 3.

### D-029 · Niveles de afinidad, después del MVP
- **Fecha:** 2026-12-26 · **Origen:** pedido de Arnaldo.
- **Decisión:** cuando la app esté terminada se suman dos modelos, uno por lado. El de la empresa ordena a quienes postularon a cada oferta; el del candidato, las ofertas de Explorar. Tienen tres niveles, uno dentro del otro, y cada persona los puede apagar. Los hacen Arnaldo y Felipe, uno cada uno, con ayuda de IA. `docs/AFINIDAD.md` trae los niveles y una propuesta de cómo hacerlos, que todavía no está decidida.
- **Motivo:** buscar por etiquetas satura. Hay muchos nombres para una misma carrera, y una carrera sirve para varios cargos.
- **Qué cambia ahora:** nada en los datos ni en las pantallas. La categoría (D-025) sigue siendo una sola y amplia, y no se agregan otras etiquetas.

### D-030 · La empresa deja un medio de contacto
- **Fecha:** 2026-12-26 · **Origen:** decisión de Arnaldo.
- **Decisión:** el perfil de una empresa no se guarda sin un correo o un teléfono. Basta con uno. Llega con B2.1.
- **Motivo:** en un Match se muestra el contacto que la empresa escribió, nunca el email de su cuenta (D-020). Si los dos estaban vacíos, el candidato no tenía cómo escribirle.
- **Límites:** un perfil guardado antes puede seguir sin contacto hasta que se edite.

### D-031 · Reglas para los casos dudosos de los niveles
- **Fecha:** 2026-12-27 · **Origen:** pedido de Arnaldo. Felipe las confirma al aprobar el PR.
- **Decisión:** cuatro reglas completan los niveles de D-029 y quedan en `docs/AFINIDAD.md`. Un curso cuenta como conocimiento, no como experiencia laboral. Con 2 años de los 3 que piden, nivel 2. Si falta un solo requisito por completo, nivel 2; con dos o más, nivel 1. Quien cumple todo lo deseable y tiene los años que piden sube al 3.
- **Motivo:** los dos modelos aprenden de los mismos ejemplos. Si cada uno resuelve estos casos a su manera, los ejemplos se contradicen.
- **Falta decidir:** si quien tiene un requisito sin cumplir puede llegar al 3 por lo deseable, y hasta cuántos años de diferencia valen. Las dos preguntas están en "Por decidir".
- **Qué cambia ahora:** nada en los datos ni en las pantallas.

### D-032 · La lista de Matches trae el contacto
- **Fecha:** 2026-12-28 · **Origen:** lo encontraron los dos carriles, en A4.1 y en B4.3. Arnaldo lo confirma al aprobar el PR.
- **Decisión:** `GET /matches` responde `Paginated<MatchDetail>`: cada Match llega con el contacto de la otra parte, igual que en `GET /matches/:id`.
- **Motivo:** las láminas `candidato/09` y `empresa/05` muestran el correo y el teléfono en la lista. Sin esto, cada pantalla tendría que pedir un detalle por Match.
- **Privacidad:** no cambia quién ve qué. La lista trae solo Matches propios, y quien participa en uno ya podía ver ese contacto en su detalle. Sigue valiendo D-020.
- **Qué hay que cambiar:** `list`, en `modules/matches/`, su test "sin contacto" y `docs/api/matches.md`. Lo hace el carril B. A4.2 y B4.4 dependen de ese cambio.

### D-033 · El Match dice a qué postulación corresponde
- **Fecha:** 2026-12-28 · **Origen:** apareció en B4.4. Arnaldo dio el OK y Felipe lo confirma al aprobar el PR.
- **Decisión:** `MatchSummary`, y con él `MatchDetail`, trae `applicationId`.
- **Motivo:** después de aceptar a alguien, la empresa no tenía cómo volver a su CV, su carta y sus respuestas. Con ese id, el nombre en Matches lleva al detalle de la postulación (B4.1).
- **Privacidad:** no entrega nada nuevo. Cada parte ya recibía ese id en su vista de la postulación, y la API comprueba de quién es al pedirla.
- **Qué cambia:** C-03, `modules/matches/` y los datos de prueba de los dos carriles. La pantalla del candidato queda igual.

### D-034 · Un solo servicio para la demo
- **Fecha:** 2026-12-29 · **Origen:** pedido de Felipe.
- **Decisión:** una imagen de Docker entrega la API y la web desde el mismo dominio, aplica las migraciones al partir y corre sin privilegios. Los pasos están en `docs/DESPLIEGUE.md`.
- **Motivo:** la cookie de sesión es `SameSite=Lax`. Con dominios distintos, cada recarga cierra la sesión.
- **Límites:** el seed no corre en la imagen, y fuera de localhost la sesión necesita https.
- **Falta decidir:** dónde alojarla, y qué ofertas y cuentas se ven en la demo.

### D-035 · Sesión: login cruzado y limpieza
- **Fecha:** 2026-12-29 · **Origen:** pedido de Felipe, de las notas de Arnaldo.
- **Decisión:** un login revisado con una contraseña que cambió entre medio responde 401 y no abre sesión. Las sesiones y los enlaces vencidos se borran al crear otros, sin tareas programadas.
- **Motivo:** así, restablecer la contraseña cierra todas las sesiones (D-023).

### D-036 · Límites de las subidas
- **Fecha:** 2026-12-29 · **Origen:** pedido de Felipe, de las notas de Arnaldo.
- **Decisión:** las imágenes se guardan derechas, sin metadatos y en un solo cuadro. El tope es de 25 megapíxeles, y menor en los formatos que ocupan más memoria al abrirlos. Ningún lado puede pasar de 16.383 píxeles. Cada cuenta puede subir 30 archivos cada 15 minutos. Las imágenes se procesan de a una, con 10 en espera.
- **Motivo:** una foto de celular puede traer la ubicación, y una imagen enorme puede agotar la memoria del servidor.

### D-037 · Archivos en S3
- **Fecha:** 2026-12-29 · **Origen:** pedido de Felipe.
- **Decisión:** con `STORAGE_PROVIDER=s3`, los archivos van a un bucket privado. La API los sigue entregando y revisa el permiso. No hay enlaces directos al bucket.
- **Motivo:** el servicio de la demo puede perder su disco al reiniciar, y un CV no puede quedar en un enlace público.

### D-038 · Tope de enlaces de recuperación
- **Fecha:** 2027-01-02 · **Origen:** propuesta de Claude en la auditoría. La confirman Felipe y Arnaldo al revisar el #106.
- **Decisión:** a cada cuenta le llegan a lo más 3 enlaces cada 15 minutos. Pasado el tope, la API responde 204 igual.
- **Motivo:** el límite de D-023 es por IP. Sin este, cualquiera podía llenarle el correo a otra persona y gastar el cupo de envíos de la demo.

### D-039 · Al eliminar una oferta, quienes esperaban quedan como no seleccionados
- **Fecha:** 2027-01-02 · **Origen:** lo encontró una auditoría del carril B. Decisión de Arnaldo; Felipe la confirma al aprobar el PR.
- **Decisión:** las postulaciones en `PENDING` pasan a `REJECTED` junto con la oferta, y el diálogo lo dice antes de eliminar. Quien ya fue aceptado todavía puede confirmar.
- **Motivo:** esas personas se quedaban esperando una respuesta que ya nadie podía dar, y la empresa seguía viendo su CV.
- **Dónde:** `deleteJob`, en el #109.

### D-040 · La comuna se elige de una lista
- **Fecha:** 2027-01-02 · **Origen:** decisión de Arnaldo, sobre el cambio del #50.
- **Decisión:** la oferta, el perfil y el filtro de distancia usan la misma lista con las 346 comunas. No vuelve el campo para escribir con sugerencias.
- **Motivo:** es una sola pieza para los dos carriles, y no hay cómo escribir una que no existe.
- **Límite:** en el teléfono, la lista no trae buscador.

### D-041 · El examen de los modelos tiene 400 parejas, 100 en común
- **Fecha:** 2027-01-02 · **Origen:** decisión de Arnaldo. Felipe la confirma al aprobar el PR.
- **Decisión:** el examen pasa de 200 a 400 parejas de oferta y persona, con 80 ofertas. Se marcan a mano, como dice `docs/AFINIDAD.md`. Las primeras 100 las marcan los dos, cada uno por su lado, y conversan donde no coincidan. Las otras 300 se reparten, 150 para cada uno.
- **Motivo:** la nota depende menos de la suerte. Un 80 % medido con 200 puede ser en verdad entre 74 y 86; con 400, entre 76 y 84. Con 100 en común alcanza para ver cuánto coinciden.
- **Costo:** unas 12 horas y media por persona. Marcando los dos todas serían unas 20.
- **Límite:** 300 parejas las mira una sola persona. Por eso se acuerda el criterio con las comunes antes de seguir.
- **Dónde:** `modelos/comun`, en el #110.

### D-042 · La empresa ve a quienes aceptó y aún no confirman
- **Fecha:** 2027-01-02 · **Origen:** apareció en el carril B. Aprobado por Arnaldo; Felipe lo confirma al aprobar el PR.
- **Decisión:** Matches tiene la entrada "Por confirmar", con esas personas y el enlace a su postulación. La API suma `GET /employer/applications`, que trae las de todas las ofertas de la empresa, también las eliminadas.
- **Motivo:** al aceptar a alguien salía de Postulantes y no aparecía en ninguna parte hasta que confirmaba.
- **Privacidad:** va sin correo ni teléfono, igual que en Postulantes (C-04).

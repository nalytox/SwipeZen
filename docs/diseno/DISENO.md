# Diseño de SwipeZen

Estilo aprobado por Arnaldo el 25 de diciembre de 2026 (D-027). Reemplaza al de D-026.

- `candidato/`, `empresa/` y `comun/` traen cada pantalla dos veces: la imagen muestra cómo se ve y el HTML del mismo nombre trae las medidas exactas, escritas en cada elemento.
- `logo/` y `fuentes/` son los archivos definitivos. `img/` son imágenes de ejemplo: dos dibujos propios y una foto CC0 de Rachel Michetti.
- Para tocarlo funcionando: https://claude.ai/artifact/9NTbNWkWBzDXTmMM9cESUs

El producto y el repo se llaman **SwipeZen**, con e. Los paquetes siguen siendo `@swipzen/*`.

## La idea

Dos mitades: arriba va la otra parte y abajo vas tú. Cada bloque se arma igual. En la mitad de arriba, lila, está lo que la otra parte te dice. En la de abajo, tinta, lo que haces tú. Las separa un corte blanco de 4 px y nada se encima. Cuando las mitades se alinean forman un círculo, y eso es un Match.

## Logo

Las dos mitades con el nombre adentro: "Swipe" arriba y "Zen" abajo. La versión principal es blanco y tinta sobre lila. Está en `comun/05-logo`.

| Dónde | Qué va | Archivos | En el código |
|---|---|---|---|
| Ingresar, crear cuenta y cualquier lugar donde se vea grande | El logo con el nombre, desde 40 px de alto | `logo/logo*.svg` | `BrandLogo` |
| Barra de escritorio | El símbolo, con "SwipeZen" escrito al lado | `logo/simbolo*.svg` | `BrandMark` |
| Ícono de la app y del navegador | El símbolo solo | `logo/icono-app.svg` | `public/favicon.svg` |

En el teléfono mide 104 × 72 y en escritorio, 150 × 104. Sus letras son dibujo, así que no dependen de ninguna fuente. No se gira, no cambia de colores y nada lo toca.

## Colores

| Nombre | Valor | Uso |
|---|---|---|
| tinta | `#1c1230` | Texto, acción principal, opción elegida |
| lila | `#cdbcf5` | Color principal. Lo que dice la otra parte y lo que espera respuesta |
| lila50 | `#f6f2fe` | Campos, acciones secundarias y lo que ya se respondió |
| lila100 | `#ebe3fc` | La tarjeta cuando se arrastra a la izquierda, y líneas finas |
| suave | `#5e5376` | Texto de apoyo sobre blanco o lila50. Sobre lila no: queda en 4,1:1 |
| gris | `#8b80a3` | Línea inferior de los campos e íconos apagados del menú |
| vivo | `#a386ea` | Solo dibujos chicos: el logo y los estados. Nunca texto |
| blanco | `#ffffff` | Fondo, el corte y la mitad que falta |
| rojo | `#b3243b` | Errores y borrar |

Sin degradados, sin sombras y sin bordes alrededor de los bloques.

## Letra

Stack Sans Headline en títulos y Stack Sans Text en lo demás (`@fontsource-variable/stack-sans-headline` y `@fontsource-variable/stack-sans-text`, licencia OFL).

| Uso | Letra | Tamaño / alto de línea | Entre letras |
|---|---|---|---|
| Cargo en la tarjeta | Headline 600 | 46 / 0.98 | -0.027em |
| Título de pantalla | Headline 600 | 32 / 1.05 | -0.023em |
| Título de pantalla en escritorio, salvo donde va la tarjeta | Headline 600 | 58 / 1 | -0.028em |
| Título de bloque | Headline 600 | 28 / 1.06 | -0.02em |
| Título de sección, sueldo | Headline 550 | 19 / 1.2 | -0.012em |
| Texto y botones | Text 400, y 550 para destacar | 16 / 1.45 | |
| Valor de un campo | Text 500 | 17 / 1.35 | |
| Apoyo | Text 400 | 14 / 1.4 | |
| Rótulo de un campo | Text 400 | 13 / 1.35 | |

Los títulos llevan `word-spacing: 0.05em` y `text-wrap: balance`. En el código los tamaños van en `rem`, para que la pantalla crezca con quien agranda la letra del teléfono.

El mockup usa cargos cortos y los reales no lo son. A 46 px caben palabras de hasta 12 letras. Si el cargo trae una más larga ("Administrativa", "Electromecánico") o pasa de 40 letras en total, baja a 38 px; si trae una de más de 15 o pasa de 70, a 30. Si en un teléfono chico todavía no cabe, sale el resumen y el cargo puede llegar a 24. Una palabra nunca se corta.

## Medidas

- Margen de pantalla 16, aire interior 24, esquinas 28. En pantalla de 375, un bloque mide 343 de ancho.
- Corte de 4 px entre mitades y entre celdas vecinas. Entre bloques, 14.
- El título de la pantalla va a 26 px del borde superior y a 24 del izquierdo.
- Un bloque es redondo solo por fuera: arriba en su primera fila y abajo en la última.
- Botones de 60 px de alto y campos de 68. Los enlaces miden 45 de alto para el dedo.

## Piezas

**Botones de un bloque.** Dos botones pegados: el secundario en lila50 y el principal en tinta, 1,7 veces más ancho. Si hay uno solo, ocupa todo el ancho.

**Elegir** (Sí o No, modalidad, busco empleo o talento). Botones iguales. El elegido va en tinta con texto blanco. Si se elige uno solo, por dentro son radios; si se pueden varios, botones con `aria-pressed`. La pregunta sin responder está en lila y al responderla pasa a lila50.

**Campo.** Rótulo arriba y valor abajo, sobre lila50, con una línea inferior de 1,5 px en gris. Con foco lleva un contorno de 2,5 px en tinta, por dentro. Con error, la línea va en rojo y el mensaje aparece bajo el valor. Los campos se pegan en una grilla con cortes de 4 px. Una lista lleva a la derecha un medio círculo de 12 × 6.

**Botón suelto.** Esquinas de 28. Si falta algo, queda en lila50 y dice qué falta: "Te falta una respuesta".

**Enlace.** Peso 550, subrayado de 1,5 px a 5 px del texto. Los secundarios ("Cerrar sesión", "Más tarde") van en suave y sin subrayar.

**Menú inferior.** 78 px de alto. El candidato ve Explorar, Por completar, Postulaciones, Matches y Perfil. La empresa, Ofertas, Matches y Perfil. La entrada activa va en tinta. En escritorio el menú pasa arriba, junto al logo. En el teléfono no hay barra superior: "Cerrar sesión" está en Perfil, a la derecha del título.

**Estado de una postulación.** Un dibujo de dos mitades y una frase. Nunca una etiqueta de color.

| Estado | Dibujo | Frase |
|---|---|---|
| `PENDING` | Mitad de arriba en línea, la tuya corrida | "Cooperativa Río Claro aún no responde" |
| `ACCEPTED` | Mitad de arriba llena, la tuya corrida | "Le interesas a Mercado Quilla" |
| `MATCH` | Las dos alineadas | "Hiciste Match con Aula Cometa" |
| `REJECTED` | Solo tu mitad, en lila | "Editorial Tinta Nube no siguió contigo" |
| `WITHDRAWN` | Solo tu mitad, en línea gris | "Te retiraste de Hotel Bruma del Sur" |

### En el código

Los colores y tamaños son los tokens de `apps/web/src/styles/main.css`. No hay otros: una clase con un color que no esté en esta tabla no pinta nada.

| Diseño | Clase | | Diseño | Clase |
|---|---|---|---|---|
| tinta | `ink` | | vivo | `vivid` |
| suave | `ink-muted` | | gris | `dim` |
| lila | `lilac` | | blanco | `white` |
| lila50, lila100 | `lilac-50`, `lilac-100` | | rojo | `danger` |

| Pieza | Componente |
|---|---|
| Bloque con sus botones | `SplitCard`, con los `AppButton` en el slot `actions` |
| Bloque entero | `AppCard` |
| Elegir | `ChoiceGroup` |
| Campo | `AppInput`, `AppSelect`, `AppTextarea`, pegados dentro de `SplitCard tone="fields"` |
| Botón suelto | `AppButton`, `LinkButton` |
| Enlace | clases `link` y `link-quiet` |
| Título de pantalla con su enlace | `PageHeader`; con `compact`, donde va la tarjeta |
| Estado de una postulación | `StatusLine` |
| Las dos mitades dibujadas | `HalvesFigure` |
| Nada que mostrar, algo falló | `EmptyState`, `ErrorState` |
| Tarjeta y gesto | `SwipeDeck`, con un `CardFace` adentro |

## La tarjeta y el gesto

En un teléfono de 375 × 812 la tarjeta mide 343 × 536. Lleva un medio círculo blanco de 152 × 76 pegado al borde de abajo, a 24 px de la izquierda. Tras el corte está el botón "Me interesa", que es la otra mitad: 152 × 76, corrida 100 px a la derecha. "Descartar" es texto, a la izquierda.

- **A la derecha.** La tarjeta sigue al dedo. A los 92 px salta a 100, las mitades calzan y la de arriba pasa a tinta en 140 ms. Al soltar ahí queda decidido: el círculo se sostiene 560 ms, la tarjeta sale en 280 y la siguiente aparece en 260.
- **A la izquierda.** La tarjeta se aclara hacia lila100 y "Descartar" se subraya. Se decide a los 92 px.
- **Si se suelta antes**, vuelve en 260 ms.
- **El botón** hace el mismo recorrido solo. Las flechas del teclado también.
- Para llegar y volver, `cubic-bezier(.2,.8,.2,1)`. Para salir, `cubic-bezier(.5,0,.9,.6)`. Con `prefers-reduced-motion` no hay animación.
- La tarjeta siguiente no se asoma por detrás.
- En teléfonos bajos se achica la tarjeta y no las mitades. Lo primero que se corta es el resumen, y los botones nunca quedan bajo el menú.
- En escritorio la tarjeta mide 456 × 498 y las mitades 176 × 88, corridas 110. A la derecha va el detalle.

## Imagen de la empresa

La empresa sube una imagen, horizontal (3 a 1) o cuadrada (1 a 1). Ocupa su propia celda, separada por el corte. Nunca lleva texto encima ni toca el medio círculo.

- **Horizontal.** 343 × 114, a todo el ancho de la tarjeta. Debajo sigue la celda lila con el resto.
- **Cuadrada.** 170 × 170 a la izquierda. A su lado, una celda con la empresa arriba y el lugar abajo. Más abajo, otra con el cargo, el sueldo y el contrato.
- **Sin imagen.** La tarjeta de siempre.
- Con imagen y un cargo de tres líneas, el resumen no va.
- El perfil de la empresa se arma igual que la tarjeta.
- En escritorio miden 456 × 152 y 190 × 190.

Al subirla, la forma se elige sola según la foto y se puede cambiar. La persona la arrastra para encuadrarla sobre la misma tarjeta que verá el postulante. El recorte se hace en el navegador y a la API llega la imagen ya recortada: JPG, PNG o WebP de hasta 3 MB.

## Filtros

Se abren con el enlace "Filtros", a la derecha del título. Si hay filtros puestos, el enlace los cuenta: "2 filtros". En el teléfono ocupan la pantalla, con el botón fijo abajo. En escritorio van a la derecha, en el lugar del detalle, y la tarjeta cambia al momento.

- El botón dice cuántas ofertas hay: "Ver 2 ofertas". Con cero queda en lila50.
- La modalidad admite varias a la vez y se lee como frase: "Solo híbrido", "Híbrido o remoto", "Cualquier modalidad".
- La distancia avanza en 5, 10, 25, 50, 100 km y sin límite, y el medio círculo crece con ella. Una oferta remota nunca se descarta por distancia. Si solo se busca remoto, el bloque dice "No aplica" y sus botones se deshabilitan.
- Sin resultados: "Nada con estos filtros", con "Cambiar filtros" y "Quitar filtros".

"Volver a empezar", al final del recorrido, es solo de la demostración: en la app una oferta ya deslizada no vuelve.

### Con qué dato se filtra

Está en C-09 (`docs/coordinacion/CONTRATOS.md`), que llega con el #18 junto con los campos que faltaban para los filtros y para la imagen de la empresa (D-028). Mientras un filtro no filtre de verdad, la app no lo muestra.

## Palabras

"Explorar" en vez de "Mazo", en el menú y en los textos. El candidato dice "Descartar" y "Me interesa"; la empresa, "Rechazar" y "Aceptar". Se tutea, con frases cortas. Los botones dicen lo que hacen: "Confirmar Match", "Quitar de la lista".

Los montos van con punto y sin decimales: "USD 1.800 a 2.400". El signo $ solo es para pesos chilenos: "$900.000 a 1.200.000".

## Accesibilidad

- Tinta sobre lila da 10,3:1 y suave sobre lila50, 6,4:1.
- El foco siempre se ve: contorno de 3 px en tinta, a 3 px del elemento.
- Todo lo que se hace arrastrando se puede hacer con un botón y con el teclado.
- El color nunca va solo: cada estado tiene su frase y cada opción elegida lo dice también al lector de pantalla.
- Con la letra del teléfono muy grande, las dos mitades no caben en la pantalla. Ahí la tarjeta pierde el medio círculo y abajo quedan los dos botones de un bloque.

## De quién es cada pantalla

| Pantalla | Archivo | Tarjeta |
|---|---|---|
| Explorar, con sus tres tarjetas | `candidato/01` y `02` | A2.3 |
| Filtros | `candidato/03` | A2.3 |
| Detalle de la oferta | `candidato/04` | A2.3 |
| Preguntas. Los otros pasos del asistente usan las mismas piezas | `candidato/05` | A3.1 |
| Por completar | `candidato/06` | A2.4 |
| Postulaciones | `candidato/07` | A3.2 y A4.1 |
| Hay Match | `candidato/08` | A4.1 |
| Matches | `candidato/09` | A4.2 |
| Perfil | `candidato/10` | A2.1 y A2.2 |
| Ofertas y nueva oferta | `empresa/01` y `02` | B2.2 y B2.3 |
| Postulantes y postulación | `empresa/03` y `04` | B4.1 y B4.2 |
| Matches | `empresa/05` | B4.4 |
| Por confirmar, que sale de Matches. Usa el dibujo de `ACCEPTED` | Sin lámina | B4.4 |
| Perfil e imagen de la empresa | `empresa/06` a `08` | B2.1 |
| Ingresar, crear cuenta, menú, piezas y logo | `comun/` | COMÚN |

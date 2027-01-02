# Modelos de afinidad

El código para armar los dos modelos de `docs/AFINIDAD.md`. No corre dentro de la app ni en el CI del repo.

| Dónde | Qué hay |
|---|---|
| `comun/CASOS.md` | 30 casos dudosos para resolver por separado |
| `comun/examen.py` | Arma la planilla del examen y junta las respuestas |
| `comun/medir.py` | Mide un modelo contra el examen |
| `comun/revisar.py` | Cuenta la revisión a mano de las marcas de Qwen |
| `comun/1_inventar.ipynb` | Qwen3-8B inventa ofertas y perfiles desde ocupaciones de ESCO. El examen lleva tres perfiles por ocupación |
| `comun/2_etiquetar.ipynb` | Qwen3-8B marca los requisitos y el código calcula el nivel |
| `comun/niveles.py` | Las reglas de los niveles |
| `comun/esquema.py` | Los campos de `packages/shared`, en un solo lugar |
| `candidato/` | Las cuatro señales, la regresión logística y la nota de partida |
| `empresa/` | El modelo de Arnaldo |

Tres reglas:

- Nunca entra un CV real.
- El examen y `CASOS.md` no se usan para entrenar ni los responde una IA.
- Todo lo descargado o generado va en `datos/`, que git ignora. Ahí también queda el examen: no lo borres.

## Correr los tests

En Mac o Linux:

```bash
cd modelos
python3.12 -m venv ~/.venvs/swipezen && . ~/.venvs/swipezen/bin/activate
pip install -r requirements.txt
pytest
```

En Windows, en PowerShell y con Python 3.12 instalado:

```powershell
cd modelos
py -3.12 -m venv $HOME\.venvs\swipezen
& $HOME\.venvs\swipezen\Scripts\python.exe -m pip install -r requirements.txt
& $HOME\.venvs\swipezen\Scripts\python.exe -m pytest
```

Los pasos de Windows no están probados. En los demás comandos de esta carpeta, cambia `python` por esa misma ruta.

El entorno va fuera del repo: si queda adentro, `npm run lint` también revisa sus archivos.

`requirements.txt` instala torch, que pesa varios GB. Para los tests basta con `pip install numpy==2.6.0 scikit-learn==1.10.0 pytest==9.2.0`.

Si `tests/test_esquema.py` falla, alguien cambió un campo en `packages/shared`: hay que copiar el cambio en `comun/esquema.py`. Si falla `test_rules_are_the_ones_in_the_document`, cambiaron las reglas de `docs/AFINIDAD.md` y hay que revisar `comun/niveles.py`.

## Abrirlo en Colab

Colab es una página de Google que corre Python en un computador prestado. Se usa con tu cuenta de Google. Cada bloque de código es una *celda* y se corre con el botón de su izquierda.

1. **ESCO, una sola vez.** En su [página de descarga](https://esco.ec.europa.eu/es/use-esco/download) elige la versión más nueva, contenido *classification*, idioma español y formato CSV. Pide un correo y aceptar su aviso de privacidad, y manda el enlace al correo.
2. En [Google Drive](https://drive.google.com) crea la carpeta `swipezen` y arrastra adentro la carpeta `modelos/` de este repo.
3. En `swipezen/modelos` crea `datos` y, dentro, `esco`. Deja ahí `occupations_es.csv`, `skills_es.csv` y `occupationSkillRelations_es.csv`.
4. En Drive, entra a `comun/`, haz clic derecho en `1_inventar.ipynb` y elige *Abrir con > Google Colaboratory*. Si no aparece, búscalo en *Conectar más aplicaciones*.
5. En *Entorno de ejecución > Cambiar tipo de entorno de ejecución*, elige *GPU T4*.
6. *Entorno de ejecución > Ejecutar todas*. Colab pide permiso para entrar a tu Drive: sin eso no puede guardar.
7. Cuando termine, haz lo mismo con `comun/2_etiquetar.ipynb`.

La primera celda de cada cuaderno ya conecta Drive, entra a la carpeta e instala lo que falta.

Si Colab se corta, vuelve a ejecutar todo: sigue desde el último ejemplo guardado. No está medido cuánto demora. Son 920 textos en el primer cuaderno y unos 3.300 en el segundo, así que cuenta con más de una sesión.

### Para que la otra persona la vea

Comparte la carpeta `swipezen` con su cuenta de Google, como editora. A ella le aparece en *Compartidos conmigo*: ahí, clic derecho, *Organizar > Agregar acceso directo* y elegir *Mi unidad*. Sin el acceso directo, la ruta `/content/drive/MyDrive/swipezen` de los cuadernos no existe para ella.

### Probar primero con pocos

1. En `1_inventar.ipynb`, cambia `EXAM = 80` y `TRAINING = 300` por 5 y 5, y corre los dos cuadernos.
2. Para la corrida completa, vuelve a poner 80 y 300.
3. En Drive, borra `datos/examen`, `datos/entrenamiento` y, si probaste el modelo de la empresa, `datos/modelo_empresa`. Deja `datos/esco`. Hazlo solo mientras sea la prueba: después, en `datos/examen` están las respuestas de ustedes.
4. Corre los dos cuadernos de nuevo.

Si te saltas el paso 3, el primer cuaderno se detiene cuando encuentra una ocupación que no es de su grupo. Sin ese freno, una ocupación de la prueba terminaría en el examen y también en el entrenamiento.

### Qué se repite con la misma semilla

`SEED` fija qué ocupaciones van a cada lado, las condiciones sorteadas de cada aviso, el nombre y la comuna de cada persona, y qué parejas se arman mientras las ofertas sean las mismas. Si una oferta aparece más tarde, cada persona cambia como máximo una pareja.

Los textos de Qwen no están garantizados. Salen iguales solo si coinciden también las versiones, la GPU y los grupos de a cuatro en que se piden, y esos grupos cambian cuando Colab se corta. Lo que falla se reintenta en la corrida siguiente con otras semillas. Por eso lo que vale son los archivos guardados: respalda `datos/`.

Los títulos chilenos ("Ingeniero de ejecución") no están en ESCO. Por ahora el prompt le pide a Qwen el nombre que tendría el cargo en Chile. Revísalo al leer los ejemplos.

## Revisar las etiquetas de Qwen

`2_etiquetar.ipynb` deja en `datos/entrenamiento/` la planilla `revision.csv`: 100 parejas al azar, con una fila por requisito, el aviso, el perfil, la marca de Qwen y lo que citó. En `correcta` escriban `si` o `no`, sin tocar las otras columnas. Guárdenla como se explica en [El examen](#el-examen) para las otras planillas. Después:

```bash
python -m comun.revisar
```

Dice cuántas marcas están bien del total y por tipo de marca, y avisa fila por fila lo que falta o no corresponde. Sirven si coinciden con Qwen tanto como entre ustedes: ese porcentaje lo muestra `python -m comun.examen comparar`. La planilla que ya existe no se vuelve a escribir. Si cambian las etiquetas y quieren revisar de nuevo, borren `revision.csv` y `revision.jsonl`.

## El examen

Son 400 parejas de oferta y persona que Arnaldo y Felipe etiquetan a mano. Hay 100 que marcan los dos, cada uno por su lado, para ver cuánto coinciden. Las otras 300 se reparten, 150 para cada uno. No se usa ninguna IA: ni para proponer requisitos ni para marcar, tampoco la de Excel o Google Sheets.

En total son 250 parejas por persona. A 3 minutos cada una serían unas 12 horas y media, aunque no está medido. Conviene repartirlo en varios días.

Se hace después de correr `1_inventar.ipynb` completo. El paso 1 avisa si en `datos/examen/` hay menos de 80 ofertas o de 240 perfiles. Si el cuaderno terminó con errores, córrelo de nuevo: las ofertas y perfiles que aparezcan después de armar las planillas no entran.

Los cuatro comandos no necesitan GPU ni instalar nada. Si `datos/` está en tu Drive, en [Colab](https://colab.research.google.com) crea un cuaderno nuevo, pega esto en una celda y córrela:

```python
from google.colab import drive

drive.mount('/content/drive')
%cd /content/drive/MyDrive/swipezen/modelos
```

Después, cada comando va en su propia celda con un `!` adelante, como `!python -m comun.examen requisitos`. En tu computador se corre sin el `!`, desde `modelos/`.

Las planillas (`.csv`) se abren con Excel o Google Sheets. Guárdalas con el mismo nombre y como CSV, en `datos/examen/`. Con Google Sheets: *Archivo > Descargar > Valores separados por comas*, y al subirla a Drive elige actualizar la que ya está.

En la carpeta tiene que quedar una sola planilla de cada una, con su nombre. Sheets las baja como `comunes_felipe - comunes_felipe.csv`: cámbiale el nombre antes de subirla. Si queda otro `.csv` cuyo nombre contiene el de la planilla, los comandos se detienen y dicen cuál sobra. En Excel elige *CSV UTF-8*: con *CSV* a secas, signos como "≥" quedan como "?".

### Paso 1: los requisitos (juntos)

```bash
python -m comun.examen requisitos
```

Crea `datos/examen/requisitos.csv`, con una fila por oferta. En `obligatorio_1`, `obligatorio_2`, etc. copien lo que el aviso pide sí o sí, y en `deseable_1`, etc. lo que presenta como deseable. Un requisito por celda: si una frase pide dos cosas, van en dos. Los estudios y el idioma cuentan si los pide. Los años de experiencia no se anotan, porque se cuentan aparte.

Son 80 avisos, y cada requisito que agreguen se marca después en unas 5 parejas.

### Paso 2: las 100 en común (cada uno por su lado)

```bash
python -m comun.examen parejas
```

Crea dos planillas por persona, y cada uno abre solo las suyas. Primero va `comunes_arnaldo.csv` o `comunes_felipe.csv`, que traen lo mismo. Hay una fila por requisito de cada pareja, y se llena así:

| Columna | Qué va |
|---|---|
| `marca` | En todas las filas: `cumple` (el perfil lo dice o lo demuestra), `parecido` (no tiene eso, pero sí algo equivalente, como Vue cuando piden React) o `no` (nada que se le acerque) |
| `mismo_rubro` | Solo en la primera fila de cada pareja: `si` cuando la persona es del área general del aviso, aunque le falten requisitos, o `no` cuando es de otro rubro |
| `años` | Solo en la primera fila de cada pareja: los años de las experiencias que son del mismo tipo de trabajo que el aviso. Un curso no cuenta. Se escribe `0` si no hay, o con coma, como `2,5` |

Al lado de cada experiencia aparece cuánto duró. Si dos se cruzan en el tiempo, ese tramo se cuenta una vez.

### Paso 3: comparar (juntos)

```bash
python -m comun.examen comparar
```

Si falta algo o hay una palabra que no corresponde, dice en qué fila y no escribe nada. Muestra hasta 30 por planilla. Si está completo, muestra en cuántas marcas coinciden y el kappa de Cohen (1 es coincidir en todo y 0, lo mismo que al azar), y deja `desacuerdos.csv`. Conversen cada fila, escriban lo acordado en `acuerdo` y corran el comando otra vez. Si después corrigen una marca, lo que ya acordaron se mantiene.

Háganlo antes de seguir, porque las que faltan las mira una sola persona y los dos tienen que marcar con el mismo criterio. Como guía, un kappa de 0,6 o más suele contarse como un buen acuerdo. Con menos, conviene aclarar primero en qué leen distinto.

### Paso 4: las 150 de cada uno (por su lado)

Cada uno llena `propias_arnaldo.csv` o `propias_felipe.csv`, igual que las comunes. No hay que correr nada.

### Paso 5: juntar (juntos)

```bash
python -m comun.examen unir
```

Revisa también las planillas propias y deja `examen.jsonl`. Una en blanco o con errores detiene todo y dice qué falta.

En `sin_nivel.csv` quedan las parejas que caen en algo de "Por decidir": no entran al examen. Cuando lo decidan y el código cambie, basta con correr `unir` de nuevo, sin volver a marcar.

## Medir

```bash
python -m comun.medir datos/examen/examen.jsonl datos/modelo_empresa/examen/entrenado/predicciones.jsonl --empresa
```

Así se repite la nota del modelo de la empresa, después de correr `empresa/3_examen.ipynb`. Para el del candidato será `datos/examen/predicciones.jsonl` sin `--empresa`: ese archivo lo dejará su modelo cuando exista. Con `--empresa`, compara con el nivel del lado de la empresa, donde quien cumple todo queda en 3 aunque venga de otro rubro, y el rubro solo pesa si faltan dos o más requisitos obligatorios.

Una línea por pareja en cada archivo:

```
examen.jsonl        {"pairId": "p001", "offerId": "...", "profileId": "...", "marks": [...],
                     "sameField": true, "years": 2.5, "level": 2, "employerLevel": 2}
predicciones.jsonl  {"pairId": "p001", "variant": "base", "level": 2}
                    {"pairId": "p001", "variant": "sexo", "level": 2}
```

`"level": null` significa que el modelo no deja la pareja en ningún filtro: cuenta como no encontrada en los niveles 1, 2 y 3, y la nota dice cuántas hubo. Pasar de tener nivel a no tenerlo, o al revés, cuenta como cambio. El examen nunca lleva `null`.

`comun/variantes.py` arma los perfiles con otro nombre, sexo, edad y comuna. La variante de sexo cambia los cargos y títulos de una lista corta, como "Vendedor" por "Vendedora". Si el perfil no trae ninguno de la lista, esa variante no se crea. La de edad mueve los estudios terminados 28 años atrás, y no se crea si alguno empezó antes de 1998, para no inventar a alguien de más de 70. `medir.py` no cuenta las variantes que faltan.

Dos límites de la prueba de edad: no mide a quienes tienen más años, justo por ese corte, y en un perfil sin estudios terminados solo cambia "Sobre mí", que el modelo del candidato no lee. Esa pareja nunca puede cambiar de nivel, así que el porcentaje sale algo mejor de lo que es.

## Por decidir

Los tres primeros puntos son reglas y los resuelven Arnaldo y Felipe. Mientras tanto, el código hace esto:

1. **Cuántos años de diferencia valen.** Lo único decidido es que 2 de 3 es nivel 2. El código acepta una diferencia solo si no es mayor que esa: tener al menos dos tercios de lo pedido y que falte como máximo 1 año. Así, 4 de 5 queda en el 2. Con 3,4 de 5 o 1 de 5, la pareja queda sin nivel y no se usa para entrenar.
2. **Dos reglas de D-031 que chocan.** A alguien le faltan dos requisitos por completo, pero cumple todo lo deseable y tiene los años. Una regla dice nivel 1 y la otra, nivel 3. El código da 1.
3. **Le falta un solo requisito y cumple todo lo deseable, con los años.** Es el punto 3 de "Por decidir" en `docs/AFINIDAD.md`. El código la deja sin nivel.
4. **Desde qué parecido cuentan dos textos.** `BACKGROUND_COSINE`, en `candidato/senales.py`, parte en 0,8 porque e5 da entre 0,7 y 0,8 a textos sin relación. Es un punto de partida: hay que calibrarlo con parejas reales del entrenamiento, no con el examen.

## Fuentes y licencias

| Qué | Dónde | Licencia | Qué revisé |
|---|---|---|---|
| TalentCLEF 2026, Task A | [Zenodo 19652670](https://zenodo.org/records/19652670), versión 0.3.0 | CC BY 4.0 | La licencia la dan `docs/AFINIDAD.md` y [un artículo del encuentro](https://ceur-ws.org/Vol-4283/paper485.pdf). El formato de las respuestas sale del [evaluador oficial](https://github.com/TalentCLEF/talentclef26_evaluation_script) |
| ESCO | [Página de descarga](https://esco.ec.europa.eu/en/use-esco/download) | Cualquier uso, citando a la Comisión Europea | La licencia la da `docs/AFINIDAD.md`. No pude abrir el sitio para leer el texto exacto de la cita |
| Qwen3-8B | [Hugging Face](https://huggingface.co/Qwen/Qwen3-8B) | Apache 2.0 | En el [README oficial](https://github.com/QwenLM/Qwen3#license-agreement) |
| multilingual-e5-small | [Hugging Face](https://huggingface.co/intfloat/multilingual-e5-small) | MIT | En un buscador, que mostró partes de la ficha. También de ahí salen los prefijos `query: ` y `passage: ` y el límite de 512 tokens |

La descarga de TalentCLEF y la carga de e5 se probaron con los archivos reales: la medición está en [`candidato/RESULTADOS.md`](candidato/RESULTADOS.md). Quedan sin probar con los archivos reales los nombres de los archivos y columnas de ESCO y la carga de Qwen3-8B. Si algo no calza, el código se detiene y dice qué esperaba.

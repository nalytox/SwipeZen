# Modelos de afinidad

El código para armar los dos modelos de `docs/AFINIDAD.md`. No corre dentro de la app ni en el CI del repo.

| Dónde | Qué hay |
|---|---|
| `comun/CASOS.md` | 30 casos dudosos para resolver por separado |
| `comun/medir.py` | Mide un modelo contra el examen |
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

Si Colab se corta, vuelve a ejecutar todo: sigue desde el último ejemplo guardado. No está medido cuánto demora. Son 760 textos en el primer cuaderno y unos 3.300 en el segundo, así que cuenta con más de una sesión.

### Probar primero con pocos

1. En `1_inventar.ipynb`, cambia `EXAM = 40` y `TRAINING = 300` por 5 y 5, y corre los dos cuadernos.
2. Para la corrida completa, vuelve a poner 40 y 300.
3. En Drive, borra `datos/examen` y `datos/entrenamiento`, las dos. Deja `datos/esco`. Hazlo solo mientras sea la prueba: después, en `datos/examen` están las respuestas de ustedes.
4. Corre los dos cuadernos de nuevo.

Si te saltas el paso 3, el primer cuaderno se detiene cuando encuentra una ocupación que no es de su grupo. Sin ese freno, una ocupación de la prueba terminaría en el examen y también en el entrenamiento.

### Qué se repite con la misma semilla

`SEED` fija qué ocupaciones van a cada lado, las condiciones sorteadas de cada aviso, el nombre y la comuna de cada persona, y qué parejas se arman mientras las ofertas sean las mismas. Si una oferta aparece más tarde, cada persona cambia como máximo una pareja.

Los textos de Qwen no están garantizados. Salen iguales solo si coinciden también las versiones, la GPU y los grupos de a cuatro en que se piden, y esos grupos cambian cuando Colab se corta. Lo que falla se reintenta en la corrida siguiente con otras semillas. Por eso lo que vale son los archivos guardados: respalda `datos/`.

Los títulos chilenos ("Ingeniero de ejecución") no están en ESCO. Por ahora el prompt le pide a Qwen el nombre que tendría el cargo en Chile. Revísalo al leer los ejemplos.

## Medir

Todavía falta una pieza: no hay herramienta que arme las parejas del examen, ni la planilla para etiquetarlas, ni `examen.jsonl`. El primer cuaderno solo deja las ofertas y los perfiles en `datos/examen/`. `medir.py` funciona cuando exista ese archivo:

```bash
python -m comun.medir datos/examen/examen.jsonl datos/examen/predicciones.jsonl
```

Una línea por pareja en cada archivo:

```
examen.jsonl        {"pairId": "p1", "level": 2}
predicciones.jsonl  {"pairId": "p1", "variant": "base", "level": 2}
                    {"pairId": "p1", "variant": "sexo", "level": 2}
```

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

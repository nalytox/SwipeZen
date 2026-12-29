# Modelos de afinidad

El código para armar los dos modelos de `docs/AFINIDAD.md`. No corre dentro de la app ni en el CI del repo.

| Dónde | Qué hay |
|---|---|
| `comun/CASOS.md` | 30 casos dudosos para resolver por separado |
| `comun/medir.py` | Mide un modelo contra el examen |
| `comun/1_inventar.ipynb` | Qwen3-8B inventa ofertas y perfiles desde ocupaciones de ESCO |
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

```bash
cd modelos
python3.12 -m venv ~/.venvs/swipezen && . ~/.venvs/swipezen/bin/activate
pip install -r requirements.txt
pytest
```

El entorno va fuera del repo: si queda adentro, `npm run lint` también revisa sus archivos.

`requirements.txt` instala torch, que pesa varios GB. Para los tests basta con `pip install numpy==2.6.0 scikit-learn==1.10.0 pytest==9.2.0`.

Si `tests/test_esquema.py` falla, alguien cambió un campo en `packages/shared`: hay que copiar el cambio en `comun/esquema.py`. Si falla `test_rules_are_the_ones_in_the_document`, cambiaron las reglas de `docs/AFINIDAD.md` y hay que revisar `comun/niveles.py`.

## Abrirlo en Colab

1. **ESCO, una sola vez.** En su [página de descarga](https://esco.ec.europa.eu/es/use-esco/download) elige la versión más nueva, contenido *classification*, idioma español y formato CSV. Pide un correo y aceptar su aviso de privacidad, y manda el enlace al correo.
2. Sube la carpeta `modelos/` a tu Drive, en `swipezen/modelos`.
3. Deja `occupations_es.csv`, `skills_es.csv` y `occupationSkillRelations_es.csv` en `swipezen/modelos/datos/esco`.
4. Abre `comun/1_inventar.ipynb` desde Drive con Colab. En *Entorno de ejecución > Cambiar tipo de entorno*, elige *GPU T4*.
5. *Ejecutar todas*. Colab pide permiso para entrar a tu Drive.
6. Cuando termine, haz lo mismo con `comun/2_etiquetar.ipynb`.

Si Colab se corta, vuelve a ejecutar todo: sigue desde el último ejemplo guardado. No está medido cuánto demora. Son 680 textos en el primer cuaderno y unos 3.300 en el segundo, así que cuenta con más de una sesión. Para probar, baja `EXAM` y `TRAINING` a 5 y después borra `datos/examen` y `datos/entrenamiento`.

Los títulos chilenos ("Ingeniero de ejecución") no están en ESCO. Por ahora el prompt le pide a Qwen el nombre que tendría el cargo en Chile. Revísalo al leer los ejemplos.

## Medir

```bash
python -m comun.medir datos/examen/examen.jsonl datos/examen/predicciones.jsonl
```

Una línea por pareja en cada archivo:

```
examen.jsonl        {"pairId": "p1", "level": 2}
predicciones.jsonl  {"pairId": "p1", "variant": "base", "level": 2}
                    {"pairId": "p1", "variant": "sexo", "level": 2}
```

`comun/variantes.py` arma los perfiles con otro nombre, sexo, edad y comuna.

## Fuentes y licencias

| Qué | Dónde | Licencia | Qué revisé |
|---|---|---|---|
| TalentCLEF 2026, Task A | [Zenodo 19652670](https://zenodo.org/records/19652670), versión 0.3.0 | CC BY 4.0 | La licencia la dan `docs/AFINIDAD.md` y [un artículo del encuentro](https://ceur-ws.org/Vol-4283/paper485.pdf). El formato de las respuestas sale del [evaluador oficial](https://github.com/TalentCLEF/talentclef26_evaluation_script) |
| ESCO | [Página de descarga](https://esco.ec.europa.eu/en/use-esco/download) | Cualquier uso, citando a la Comisión Europea | La licencia la da `docs/AFINIDAD.md`. No pude abrir el sitio para leer el texto exacto de la cita |
| Qwen3-8B | [Hugging Face](https://huggingface.co/Qwen/Qwen3-8B) | Apache 2.0 | En el [README oficial](https://github.com/QwenLM/Qwen3#license-agreement) |
| multilingual-e5-small | [Hugging Face](https://huggingface.co/intfloat/multilingual-e5-small) | MIT | En un buscador, que mostró partes de la ficha. También de ahí salen los prefijos `query: ` y `passage: ` y el límite de 512 tokens |

Sin acceso a `huggingface.co`, `zenodo.org` ni `esco.ec.europa.eu`, quedó sin probar con los archivos reales: la descarga de TalentCLEF, los nombres de los archivos y columnas de ESCO, y la carga de los dos modelos. Si algo no calza, el código se detiene y dice qué esperaba.

# Modelo de la empresa

Revisa cada requisito del aviso contra el perfil y marca `cumple`, `parecido` o `no`. De las marcas salen el nivel y una frase como "Cumple 3 de 4. React no, pero sabe Vue.". Las reglas están en `docs/AFINIDAD.md`.

| Archivo | Qué hace |
|---|---|
| `textos.py` | Pasa el perfil a evidencias cortas y cada requisito a una afirmación |
| `nli.py` | Carga mDeBERTa y busca los dos cortes |
| `modelo.py` | Junta las piezas: marcas, años, rubro, nivel y frase de cada pareja |
| `resultado.py` | La regla del nivel de la empresa y la frase |
| `datos.py` | Lee las etiquetas y reparte las ofertas |
| `entrenar.py` | Arma los ejemplos y reentrena |
| `medir_requisitos.py` | Confusión, "cumple" falsos, niveles 2 y 3 y la lista de errores |
| `examen.py` | Mide el examen con `comun/medir.py` |
| `1_partida.ipynb` | La nota del modelo sin entrenar |
| `2_entrenar.ipynb` | Entrena y compara con esa nota |
| `RESULTADOS.md` | Donde anotas lo que salió |

## Antes de empezar

En `datos/entrenamiento/` de tu Drive tienen que estar `ofertas.jsonl`, `perfiles.jsonl`, `requisitos.jsonl` y `etiquetas.jsonl`. Los dejan `comun/1_inventar.ipynb` y `comun/2_etiquetar.ipynb`. Antes de entrenar, revisen las 100 parejas de `revision.jsonl`: si Qwen se equivoca mucho, el modelo va a aprender esos errores.

## Pasos

1. Copia la carpeta `modelos/` de este repo a `swipezen/modelos` en Drive. Si ya estaba, reemplaza el código y **no borres `datos/`**.
2. Abre `empresa/1_partida.ipynb` con Colab, elige *GPU T4* y usa *Ejecutar todas*.
3. Copia la nota en `RESULTADOS.md` y lee los 20 errores.
4. Deja unos 12 GB libres en Drive y corre `empresa/2_entrenar.ipynb` igual. Si Colab se corta, ejecuta todo de nuevo.
5. Copia las dos notas en `RESULTADOS.md` y lee los 30 errores. El modelo nuevo se acepta solo si le gana al de partida.
6. Cuando exista el examen y no quede nada por ajustar, prende la última celda de `1_partida.ipynb` y córrela una vez.

Lo que se genera queda en `datos/modelo_empresa/`: el modelo en `mejor/`, sus cortes en `cortes.json` y las notas. Cuando termines de entrenar puedes borrar `puntos/`, que es lo que más pesa.

## Qué mide la nota y qué no

- Compara contra las etiquetas de Qwen, no contra personas. Solo el examen dice si acierta.
- El nivel "real" se calcula de esas marcas con la regla de la empresa. No es el `level` que guarda `comun/`, que manda a 0 a quien viene de otro rubro aunque cumpla todo.
- El 10 % de las ofertas se aparta para medir y otro 10 % para validar. Ninguna de las que se miden sirvió para entrenar.

## Cómo decide lo que las etiquetas no enseñan

- **Años.** El modelo dice qué experiencias son "un puesto de" el título del aviso y `years_worked` suma esas.
- **Rubro.** El modelo dice si alguna evidencia muestra que la persona trabajó o se formó en esa área.

Las dos usan el corte de `parecido` y no se entrenan aparte. La nota muestra cuánto coinciden con Qwen.

Para entrenar, la etiqueta es de todo el perfil pero el modelo lee una evidencia a la vez. Se usa la que citó Qwen, buscada por palabras en común; si no citó ninguna, la que el modelo sin entrenar cree que más confirma.

## El examen

`examen.py` espera en `datos/examen/`:

- `examen.jsonl`, con `pairId` igual a `perfil__oferta`: `{"pairId": "<id del perfil>__<id de la oferta>", "level": 2}`.
- `requisitos.jsonl`, con el mismo formato que el del entrenamiento.

Todavía no hay herramienta en `comun/` que los arme.

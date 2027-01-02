# Modelo de la empresa

Revisa cada requisito del aviso contra el perfil y marca `cumple`, `parecido` o `no`. De las marcas salen el nivel y una frase como "Cumple 3 de 4. React no, pero sabe Vue.". Las reglas están en `docs/AFINIDAD.md`.

| Archivo | Qué hace |
|---|---|
| `textos.py` | Pasa el perfil a evidencias cortas y cada requisito a una afirmación |
| `nli.py` | Carga mDeBERTa y busca los dos cortes |
| `modelo.py` | Junta las piezas: marcas, años, rubro, nivel y frase de cada pareja |
| `resultado.py` | El nivel, con `employer_level` de `comun/niveles.py`, y la frase |
| `datos.py` | Lee las etiquetas y reparte las ofertas |
| `entrenar.py` | Arma los ejemplos y reentrena |
| `medir_requisitos.py` | F1 macro, confusión, "cumple" falsos, niveles 2 y 3, la comparación y la lista de errores |
| `examen.py` | Lee el examen de `comun/examen.py` y lo mide con `comun/medir.py` |
| `1_partida.ipynb` | La nota del modelo sin entrenar |
| `2_entrenar.ipynb` | Entrena y compara con esa nota |
| `3_examen.ipynb` | Mide los dos modelos contra el examen, una sola vez |
| `RESULTADOS.md` | Donde anotas lo que salió |

## Antes de empezar

En `datos/entrenamiento/` de tu Drive tienen que estar `ofertas.jsonl`, `perfiles.jsonl`, `requisitos.jsonl` y `etiquetas.jsonl`. Los dejan `comun/1_inventar.ipynb` y `comun/2_etiquetar.ipynb`. Antes de entrenar, revisen las 100 parejas de `revision.csv` ([cómo](../README.md#revisar-las-etiquetas-de-qwen)): si Qwen se equivoca mucho, el modelo va a aprender esos errores.

## Pasos

1. Copia la carpeta `modelos/` de este repo a `swipezen/modelos` en Drive. Si ya estaba, mira [Actualizar el código](#actualizar-el-código).
2. Abre `empresa/1_partida.ipynb` con Colab, elige *GPU T4* y usa *Ejecutar todas*.
3. Copia la nota en `RESULTADOS.md` y lee los 20 errores.
4. Deja unos 12 GB libres en Drive y corre `empresa/2_entrenar.ipynb` igual. Si Colab se corta, ejecuta todo de nuevo.
5. Copia las dos notas y la comparación en `RESULTADOS.md` y lee los 30 errores. El modelo nuevo se acepta solo si le gana al de partida: la última celda lo dice.
6. Armen el examen con `comun/examen.py` (ver el [README de `modelos/`](../README.md#el-examen)).
7. Cuando no quede nada por ajustar, abre `empresa/3_examen.ipynb` con Colab, cambia `MEASURE_EXAM = False` por `True`, elige *GPU T4* y usa *Ejecutar todas*. Se hace una sola vez. Si todavía no hay modelo entrenado, lo dice y mide solo el de partida.

Lo que se genera queda en `datos/modelo_empresa/`: el modelo en `mejor/`, sus cortes en `cortes.json` y las notas. Cuando termines de entrenar puedes borrar `puntos/`, que es lo que más pesa.

Si las etiquetas cambian después, como al pasar de la prueba chica a la corrida completa, los ejemplos y los puntos guardados ya no sirven: el cuaderno se detiene y dice qué borrar.

## Actualizar el código

1. Descarga una copia de `datos/examen` a tu computador: ahí están las respuestas de ustedes.
2. Arrastra a `swipezen/modelos` solo `comun/`, `empresa/`, `candidato/` y los `requirements*.txt`, y reemplaza lo que había.

No arrastres la carpeta `modelos/` entera ni toques `datos/`. Drive puede dejar dos archivos con el mismo nombre en vez de reemplazar: si pasa, deja solo el nuevo.

## Qué mide la nota y qué no

- Decide el F1 macro por requisito, siempre que los "cumple" falsos (de los que el modelo marcó `cumple`, cuántos no lo eran) no suban. La diferencia entre los dos modelos lleva un intervalo del 95 %, sacando ofertas completas con reemplazo 1.000 veces. Si el intervalo pasa por cero, puede ser azar.
- Compara contra las etiquetas de Qwen, no contra personas. Solo el examen dice si acierta.
- El nivel "real" se calcula de esas marcas con `employer_level`, la regla de la empresa. El `level` de las etiquetas es el del candidato.
- El 10 % de las ofertas se aparta para medir y otro 10 % para validar. Ninguna de las que se miden sirvió para entrenar.
- Las personas sí se repiten entre las partes, pero nunca con el mismo requisito entre lo que se entrena y lo que se mide o valida. Esas filas se sacan del entrenamiento y el cuaderno dice cuántas fueron.

## Cómo decide lo que las etiquetas no enseñan

- **Años.** El modelo dice qué experiencias son "un puesto de" el título del aviso y `years_worked` suma esas.
- **Rubro.** El modelo dice si alguna evidencia muestra que la persona trabajó o se formó en esa área.

Las dos usan el corte de `parecido` y no se entrenan aparte. La nota muestra cuánto coinciden con Qwen, y compara las experiencias que eligió el modelo con `relevantExperiences`.

Para entrenar, la etiqueta es de todo el perfil pero el modelo lee una evidencia a la vez. Son candidatas las que comparten palabras con la cita de Qwen, o todas si ninguna comparte, y de ellas se usa la que el modelo sin entrenar cree que más confirma.

## El examen

`examen.py` lee `datos/examen/examen.jsonl` tal como lo deja `python -m comun.examen unir`, con las ofertas y los perfiles de esa carpeta. Compara con `employerLevel`.

Cada modelo deja `predicciones.jsonl` y `nota.txt` en su carpeta: `datos/modelo_empresa/examen/partida/` y `.../entrenado/`. La nota se puede repetir desde `modelos/`:

```bash
python -m comun.medir datos/examen/examen.jsonl datos/modelo_empresa/examen/entrenado/predicciones.jsonl --empresa
```

A las parejas que caen en algo de "Por decidir" el modelo no les pone nivel. Van con `"level": null`: la nota las cuenta como no encontradas y dice cuántas fueron.

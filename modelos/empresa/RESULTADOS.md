# Resultados del modelo de la empresa

Las tablas se llenan con lo que imprimen los cuadernos. Nada estimado.

## Datos usados

| Fecha | Parejas etiquetadas | Parejas para los cortes | Parejas medidas | Ejemplos de entrenamiento | Ejemplos de validación |
|---|---|---|---|---|---|
| | | | | | |

Las parejas medidas y los ejemplos los imprimen las primeras celdas. Los cortes quedan en `datos/modelo_empresa/cortes_partida.json` y `cortes.json`.

| Modelo | Corte parecido | Corte cumple | Peso del neutral |
|---|---|---|---|
| Sin entrenar | | | |
| Entrenado | | | |

## Por requisito

Se anota el porcentaje con sus cantidades, como "80% (40 de 50)". Lo primero que se mira son los "cumple" falsos.

| Medida | Sin entrenar | Entrenado |
|---|---|---|
| F1 macro por requisito | | |
| Cumple falsos | | |
| Precisión de cumple | | |
| Cobertura de cumple | | |
| Precisión de parecido | | |
| Cobertura de parecido | | |
| Precisión de no | | |
| Cobertura de no | | |
| Mismo rubro, coincide | | |
| Años, coincide | | |
| Experiencias que cuentan, precisión | | |
| Experiencias que cuentan, cobertura | | |

Matriz de confusión: filas lo que era, columnas lo que dijo el modelo.

| Sin entrenar | cumple | parecido | no |
|---|---|---|---|
| cumple | | | |
| parecido | | | |
| no | | | |

| Entrenado | cumple | parecido | no |
|---|---|---|---|
| cumple | | | |
| parecido | | | |
| no | | | |

## Por nivel

| Medida | Sin entrenar | Entrenado |
|---|---|---|
| Precisión del nivel 2 (lo que muestra ese filtro) | | |
| Precisión del nivel 3 | | |
| Parejas sin nivel | | |

## Errores leídos

Por cada grupo de errores: cuántos se leyeron, la causa que se repite, cuántos eran culpa de la etiqueta y qué se va a cambiar.

| Modelo | Grupo | Leídos | Causa | Error de la etiqueta | Qué cambiar |
|---|---|---|---|---|---|
| | | | | | |

## El examen, una sola vez

Contra `employerLevel`, con lo que imprime `3_examen.ipynb`. Las parejas sin nivel cuentan como no encontradas.

| Fecha | Modelo | Precisión del nivel 3 | Encontró nivel 1 / 2 / 3 | Otro rubro que dejó pasar | Cambió con nombre / sexo / edad / comuna | Sin nivel |
|---|---|---|---|---|---|---|
| | Sin entrenar | | | | | |
| | Entrenado | | | | | |

## Decisión

Decide el F1 macro por requisito, siempre que los "cumple" falsos no suban más de lo que puede ser azar. Los números los imprime la última celda de `2_entrenar.ipynb`.

| Fecha | Diferencia de F1 macro | Intervalo del 95 % | Ofertas medidas | Lo que dice el cuaderno |
|---|---|---|---|---|
| | | | | |

¿Se acepta el entrenado? Fecha y por qué.

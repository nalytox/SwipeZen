# Niveles de afinidad

Dos modelos que ordenan la búsqueda cuando la app esté terminada (D-029). Arnaldo hace el de la empresa y Felipe el del candidato, con mucha ayuda de IA. "Qué queremos" es lo que pidió Arnaldo. Lo demás es una propuesta de Claude que todavía nadie ha probado.

## Qué queremos

Buscar sin elegir etiquetas. "Ingeniero civil en computación", "Ingeniero en computación" e "Ingeniero en programación" son casi lo mismo, y quien estudió eso también puede trabajar en procesos, en IA o como Project Manager. La app tiene que saberlo sola.

Hay un modelo por lado, y cada persona lo puede apagar o cambiarle el nivel:

| | Empresa | Candidato |
|---|---|---|
| Qué ordena | Quienes ya postularon a cada oferta | Las ofertas de Explorar |
| Dónde se ajusta | En los postulantes de esa oferta | En Filtros |
| Apagado | Se ven todos | Se ven todas |

Los niveles van uno dentro del otro: lo que entra en el 3 también está en el 2, y lo del 2, en el 1.

| Nivel | Quién entra | Si se busca a alguien que programe en JavaScript con React |
|---|---|---|
| 3 | Cumple todo lo que se pide | Solo quien sabe React |
| 2 | Es del área específica, con alguna diferencia | También quien usa Vue o Angular |
| 1 | Es del área general | También quien hace desarrollo web en PHP |

Del lado del candidato, a un desarrollador web no le aparecen avisos de bodega ni de caja en ningún nivel. El sueldo, la distancia y los demás filtros siguen aparte y se aplican igual.

Cuatro reglas para los casos dudosos (D-031):

- Un curso cuenta como conocimiento, pero no como experiencia laboral.
- Si piden 3 años y la persona tiene 2, queda en el nivel 2.
- Si a alguien le falta un solo requisito por completo, sigue en el nivel 2. Con dos o más, baja al 1.
- Quien cumple todo lo deseable sube al nivel 3, siempre que tenga los años que piden.

## Un modelo para cada uno

Los niveles son los mismos, pero el problema no. La empresa mira a unas decenas de postulantes y necesita precisión. El candidato tiene al frente todas las ofertas, y ahí importa responder rápido.

| | Empresa (Arnaldo) | Candidato (Felipe) |
|---|---|---|
| Pregunta | ¿Esta persona tiene lo que pide el aviso? | ¿Qué ofertas son para esta persona? |
| Cómo responde | Revisa cada requisito por separado: lo cumple, tiene algo parecido o no lo tiene | Compara a la persona con cada oferta y entrega el nivel |
| De dónde parte | [mDeBERTa para NLI](https://huggingface.co/MoritzLaurer/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7): lee dos textos y dice si el primero confirma el segundo, por ejemplo "Esta persona sabe React" | [multilingual-e5-small](https://huggingface.co/intfloat/multilingual-e5-small): convierte un texto en números, y dos textos parecidos quedan cerca |
| Qué se entrena | Ese mismo modelo, con ejemplos de ustedes | Un clasificador chico encima, con cuatro señales: oficio, habilidades, experiencia y estudios |
| Cuándo calcula | Una vez, al postular | Los números, al guardar la oferta o el perfil; el nivel, al buscar |
| Su peor error | Decir que cumple todo cuando le falta algo | Esconder un trabajo que sí era para esa persona |

En el de la empresa, el nivel sale de una regla. Quien cumple todos los requisitos queda en el 3. Si lo que no cumple lo tiene parecido, como Vue en vez de React, o le falta un solo requisito por completo, queda en el 2. Sube al 3 si cumple todo lo deseable y tiene los años que piden. Si le faltan dos o más pero trabaja en el mismo rubro, en el 1. Con eso también puede explicarse: "Cumple JavaScript. React no, pero sabe Vue."

## Cómo se hacen

La IA escribe casi todo el código. Lo que hace bueno al modelo lo ponen ustedes: qué significa cada nivel, qué ejemplos están bien y por qué falla.

| Paso | Ustedes | La IA |
|---|---|---|
| 1. Guía de niveles (juntos) | Resuelven unos 30 casos dudosos más. Si piden 5 años, ¿sirve alguien con 1? | Propone los casos y redacta la guía con lo que decidieron |
| 2. Examen (juntos) | Etiquetan a mano 400 parejas de oferta y persona. Primero 100 los dos, cada uno por su lado, y conversan donde no coincidan. Las otras 300 se las reparten | Inventa las ofertas y los perfiles, y arma la planilla. No propone respuestas |
| 3. Punto de partida | Corren el modelo tal como viene y anotan cuánto acierta en el examen | Escribe el cuaderno y explica cada parte |
| 4. Ejemplos para entrenar (juntos) | Revisan 100 al azar. Si coinciden con la IA tanto como entre ustedes, sirven | Etiqueta unas 3.000 parejas siguiendo la guía |
| 5. Entrenar | Leen los errores uno por uno y deciden qué cambiar | Escribe el entrenamiento y agrupa los errores por causa |
| 6. Decidir | Lo aceptan solo si le gana al punto de partida | Repite perfiles con otro nombre, sexo y comuna: el nivel no puede cambiar |
| 7. Llevarlo a la app | Comprueban que responde igual que en el cuaderno | Lo conecta en la API |

Las cantidades son estimaciones para partir. Si el modelo mejora al darle más ejemplos, faltan ejemplos.

Dos reglas sostienen todo lo anterior. El examen no se usa para entrenar ni lo etiqueta la IA, porque entonces la nota no dice nada. Y nunca entra un CV real, ni al repo ni a un chat: se trabaja con perfiles inventados.

Se etiqueta una sola vez para los dos modelos. En cada pareja se marca requisito por requisito (cumple, parecido, no) y si la persona es del mismo rubro. El nivel sale de esas marcas.

### Con qué herramientas

- Python, con `sentence-transformers` y `scikit-learn`, en cuadernos de [Google Colab](https://research.google.com/colaboratory/faq.html). Es gratis y presta GPU cuando hay disponible.
- El código, en `modelos/`: una carpeta por persona y una común con la guía, los ejemplos y el programa que mide.
- En la app, los dos corren dentro de la API con [Transformers.js](https://huggingface.co/docs/transformers.js/en/tutorials/node), sin levantar otro servidor. El de la empresa tiene 279 millones de parámetros. Si pesa mucho para el servidor, hay [uno parecido de 107 millones](https://huggingface.co/MoritzLaurer/multilingual-MiniLMv2-L6-mnli-xnli).
- Claude, para escribir y explicar el código, y para buscar por qué falla. Los perfiles inventados y las etiquetas que entran al entrenamiento conviene sacarlos de un modelo abierto, como [Qwen3-8B](https://huggingface.co/Qwen/Qwen3-8B). Los [términos de Claude](https://www.anthropic.com/legal/consumer-terms) prohíben usarlo para crear productos que compitan con los de Anthropic, y como ejemplo nombran entrenar modelos. Este no compite, pero con uno abierto no queda la duda.

## Con qué datos

**Listas públicas.** [ESCO](https://esco.ec.europa.eu/es) trae unas 3.000 ocupaciones con sus otros nombres en español, y las habilidades esenciales y opcionales de cada una. Se puede usar para cualquier fin, citando a la Comisión Europea. Como es europea, los títulos chilenos ("Ingeniero civil en", "Ingeniero de ejecución") hay que sumarlos a mano.

**Ejemplos de esta misma tarea.** [TalentCLEF 2026](https://zenodo.org/records/19652670) publica ofertas y currículums en español, inventados y con licencia CC BY 4.0: 10 ofertas y 472 currículums para desarrollar. Dicen si calza o no, sin niveles. Sirven para probar el paso 3 antes de tener el examen propio.

Sus [resultados](https://ceur-ws.org/Vol-4283/paper474.pdf) también orientan. En español, un modelo de textos sin entrenar sacó 0,37 de 1 (MAP, que premia poner primero a quienes calzan). Los mejores equipos llegaron a entre 0,64 y 0,72, sumando el currículum separado por campos, ESCO o una segunda lectura más lenta. SwipeZen ya pide el perfil por campos, así que esa parte está hecha.

**Lo que pase en la app.** Deslizar, postular, aceptar y rechazar muestran qué le interesa a cada uno, pero sirven recién cuando hay volumen. También enseñan sesgos: si una empresa rechaza por la edad, el modelo aprende a rechazar por la edad.

No conviene sacar avisos de otros portales: sus condiciones suelen prohibirlo.

## Qué cuidar desde ahora

- **No hace falta cambiar nada en los datos.** El aviso, el perfil, la experiencia y los estudios ya se guardan tal como los escribe cada persona, y también cada decisión con su fecha. No hay que pedir más etiquetas.
- **Nadie desaparece en silencio.** Con un nivel puesto, la pantalla dice cuántos quedaron fuera y deja ampliar. Si no, alguien postula, la empresa nunca lo ve y su postulación queda pendiente para siempre.
- **El modelo no mira** nombre, foto, edad, sexo, nacionalidad ni comuna.
- **Hay que avisarlo.** La nueva ley de datos personales, la 21.719, rige [desde el 15 de octubre de 2027](https://www.dmcia.cl/insights/ley-21855-vigencia-ley-datos-personales). Pide informar cuando hay decisiones automatizadas o perfiles, y da [derecho a una explicación](https://www.diarioconstitucional.cl/2026/07/17/la-nueva-ley-de-proteccion-de-datos-y-sus-impactos-inadvertidos-para-los-sindicatos-por-diego-varas-villalon/). Si se va a entrenar con datos de la app, el registro tiene que decirlo desde antes de juntarlos. Conviene que lo revise un abogado.

## Por decidir

1. Cómo parte cada lado. Propuesta: el candidato en nivel 1, para que no vea avisos de otro rubro, y la empresa apagado, para que nadie quede fuera sin que ella lo haya elegido.
2. De dónde salen los requisitos de un aviso. Propuesta: la app muestra lo que encontró ("JavaScript, React") y la empresa confirma qué no puede faltar.
3. Dos casos de las reglas de D-031. Tal como están, alguien a quien le falta un requisito por completo llega igual al nivel 3 si cumple todo lo deseable y tiene los años. Propuesta: que no llegue, porque el 3 es para quien cumple todo lo que se pide. Y falta decir hasta cuántos años de diferencia valen: 2 de 3 entra, pero no se sabe si 1 de 5 también.
4. Si alguno lo va a presentar en un ramo o en la tesis. Ahí hay que preguntar antes cuánta ayuda de IA se permite y qué métricas piden.
5. Dónde marca la empresa lo deseable. La oferta ya pide los años por tramos, pero no separa lo deseable de lo que no puede faltar.

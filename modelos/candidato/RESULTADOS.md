# Resultados del modelo del candidato

## multilingual-e5-small sin entrenar, TalentCLEF 2026 en español

**Falta correr.** La sesión donde se escribió el código no tenía acceso a `huggingface.co` ni a `zenodo.org`.

Desde `modelos/`, en tu computador o en Colab, con `requirements.txt` instalado:

```bash
python -m candidato.talentclef --descargar && python -m candidato.talentclef
```

El segundo comando imprime todo lo que va en la tabla.

| Fecha | Versión del modelo | Ofertas | Currículums | MAP | P@10 | Currículums cortados |
|---|---|---|---|---|---|---|
| Falta correr | | | | | | |

**Cómo se mide.** Se usa el conjunto de desarrollo en español, el que trae respuestas. Cada oferta lleva `query: `, cada currículum `passage: `, y se ordenan por coseno. El modelo lee 512 tokens y corta el resto: por eso se anota cuántos quedaron cortados.

**Comprobarlo con el evaluador oficial.** El comando deja el orden en `datos/talentclef/e5-small-es.run`, en el formato de [talentclef26_evaluation_script](https://github.com/TalentCLEF/talentclef26_evaluation_script). El MAP tiene que dar lo mismo:

```bash
python talentclef_evaluate.py --task A --lang-mode es --qrels <carpeta es>/qrels.tsv --run <modelos>/datos/talentclef/e5-small-es.run
```

**Con qué compararlo.** `docs/AFINIDAD.md` cita 0,37 para un modelo de textos sin entrenar en español. Antes de comparar, revisa en el informe de TalentCLEF si esa nota es del conjunto de desarrollo o del de prueba: son distintos.

Esta nota dice qué tan bien ordena currículums para una oferta. La app hace lo contrario, ordena ofertas para una persona. Sirve como punto de partida, no como nota del modelo final: esa la da el examen propio.

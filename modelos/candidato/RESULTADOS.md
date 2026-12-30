# Resultados del modelo del candidato

## multilingual-e5-small sin entrenar, TalentCLEF 2026 en español

| Fecha | Versión del modelo | Ofertas | Currículums | MAP | P@10 | Currículums cortados |
|---|---|---|---|---|---|---|
| 2026-12-30 | `614241f` | 10 | 472 | 0,8138 | 0,9300 | 467 |

**Cómo leerla.** De los 10 primeros currículums de cada oferta, 9 sí calzaban. La oferta más difícil sacó 0,58 y la más fácil, 1.

- **No se compara con el 0,37 de `docs/AFINIDAD.md`.** Son 10 ofertas de oficios muy distintos, y la prueba de TalentCLEF tiene 40. Separar a un cajero de una directora de ventas es fácil. Falta confirmar en su informe con qué ofertas se midió ese 0,37.
- **No dice nada de los niveles.** Aquí cada currículum calza o no calza. El examen propio es el que mide si distingue un 2 de un 3.
- **Casi todos los currículums quedan cortados:** 467 de 472 pasan de los 512 tokens que lee el modelo. En SwipeZen el perfil es más corto y va por campos.

## Cómo repetirla

**En Colab**, con `modelos/` ya en tu Drive (pasos 1 a 3 de "Abrirlo en Colab" en el [README](../README.md); ESCO no hace falta aquí):

1. Entra a [colab.research.google.com](https://colab.research.google.com) y crea un cuaderno nuevo.
2. En *Entorno de ejecución > Cambiar tipo de entorno de ejecución*, elige *GPU T4*. Es para que demore menos: también corre sin GPU.
3. Pega esto en la primera celda, córrela con el botón de su izquierda y acepta el permiso para entrar a tu Drive:

   ```python
   from google.colab import drive

   drive.mount('/content/drive')
   %cd /content/drive/MyDrive/swipezen/modelos
   %pip install -q sentence-transformers==6.3.0 transformers==5.27.1
   ```

4. Agrega otra celda con *+ Código*, pega esto y córrela. El `!` del comienzo es para usar un comando de terminal dentro de Colab:

   ```python
   !python -m candidato.talentclef --descargar
   !python -m candidato.talentclef
   ```

**En tu computador**, desde `modelos/` y con `requirements.txt` instalado (el README dice cómo, también en Windows):

```bash
python -m candidato.talentclef --descargar
python -m candidato.talentclef
```

El segundo comando imprime todo lo que va en la tabla.

**Cómo se mide.** Se usa el conjunto de desarrollo en español, el que trae respuestas. Cada oferta lleva `query: `, cada currículum `passage: `, y se ordenan por coseno. El modelo lee 512 tokens y corta el resto: por eso se anota cuántos quedaron cortados.

**Comprobarlo con el evaluador oficial.** El comando deja el orden en `datos/talentclef/e5-small-es.run`, en el formato de [talentclef26_evaluation_script](https://github.com/TalentCLEF/talentclef26_evaluation_script). El MAP tiene que dar lo mismo:

```bash
python talentclef_evaluate.py --task A --lang-mode es --qrels <carpeta es>/qrels.tsv --run <modelos>/datos/talentclef/e5-small-es.run
```

Esta nota dice qué tan bien ordena currículums para una oferta. La app hace lo contrario, ordena ofertas para una persona. Sirve como punto de partida, no como nota del modelo final: esa la da el examen propio.

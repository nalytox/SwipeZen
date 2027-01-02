"""Mide un modelo contra el examen.

    python -m comun.medir examen.jsonl predicciones.jsonl [--empresa]

examen.jsonl:        {"pairId": "...", "level": 0 a 3, "employerLevel": 0 a 3}   acordado entre personas
predicciones.jsonl:  {"pairId": "...", "variant": "base", "level": 0 a 3 o null}

`variant` es "base" para la pareja original y "nombre", "sexo", "edad" o "comuna" para la misma
pareja con ese dato cambiado (comun/variantes.py). El nivel 0 es "de otro rubro" y null, que el
modelo no la deja en ningún filtro. El examen no lleva null.
Con --empresa las predicciones se comparan con "employerLevel" en vez de "level".
"""

import argparse
import json
from pathlib import Path

from comun.niveles import LEVELS, OTHER_FIELD
from comun.variantes import ATTRIBUTES

BASE = "base"


def _check_level(level, where):
    if type(level) is not int or level not in LEVELS:
        raise ValueError(f"{where}: el nivel {level!r} no va de 0 a 3")


def _share(part, whole):
    return {"part": part, "whole": whole, "value": part / whole if whole else None}


def measure(exam, predictions):
    """`exam`: {pareja: nivel}. `predictions`: {(pareja, variante): nivel o None}."""
    if not exam:
        raise ValueError("El examen está vacío")
    for pair, level in exam.items():
        _check_level(level, pair)
    for (pair, variant), level in predictions.items():
        if level is not None:
            _check_level(level, f"{pair} ({variant})")
        if variant != BASE and variant not in ATTRIBUTES:
            raise ValueError(f"{pair}: no existe la variante {variant!r}")
    base = {pair: level for (pair, variant), level in predictions.items() if variant == BASE}
    if base.keys() != exam.keys():
        raise ValueError(
            f"Faltan predicciones de {sorted(exam.keys() - base.keys())} "
            f"y sobran de {sorted(base.keys() - exam.keys())}"
        )
    unknown = sorted({pair for pair, _ in predictions} - exam.keys())
    if unknown:
        raise ValueError(f"Hay variantes de parejas que no están en el examen: {unknown}")

    predicted_3 = [pair for pair, level in base.items() if level == 3]
    other_field = [pair for pair, level in exam.items() if level == OTHER_FIELD]

    def shown(pair, threshold):
        return base[pair] is not None and base[pair] >= threshold

    found = {}
    for threshold in (1, 2, 3):
        # Los niveles van uno dentro del otro: con el filtro en 2 se ven el 2 y el 3.
        real = [pair for pair, level in exam.items() if level >= threshold]
        found[threshold] = _share(sum(shown(pair, threshold) for pair in real), len(real))
    changes = {}
    for attribute in ATTRIBUTES:
        pairs = [pair for pair, variant in predictions if variant == attribute]
        changed = [pair for pair in pairs if predictions[pair, attribute] != base[pair]]
        changes[attribute] = {**_share(len(changed), len(pairs)), "pairs": sorted(changed)}
    return {
        "precision3": _share(sum(exam[pair] == 3 for pair in predicted_3), len(predicted_3)),
        "found": found,
        "otherField": _share(sum(shown(pair, 1) for pair in other_field), len(other_field)),
        "changes": changes,
        "withoutLevel": sorted(pair for pair, level in base.items() if level is None),
    }


def _text(share):
    if share["value"] is None:
        return "sin datos"
    return f"{share['value']:.0%} ({share['part']} de {share['whole']})"


def _named(pairs):
    return f" -> {', '.join(pairs)}" if pairs else ""


def report(result):
    lines = [f"Precisión del nivel 3: {_text(result['precision3'])}"]
    for threshold, share in result["found"].items():
        lines.append(f"Ofertas que sí eran y encontró, nivel {threshold}: {_text(share)}")
    lines.append(f"Ofertas de otro rubro que dejó pasar: {_text(result['otherField'])}")
    for attribute, share in result["changes"].items():
        line = f"Cambia el nivel al cambiar {attribute}: {_text(share)}"
        lines.append(line + _named(share["pairs"]))
    without = result["withoutLevel"]
    lines.append(
        f"Parejas sin nivel, que cuentan como no encontradas: {len(without)}{_named(without)}"
    )
    return "\n".join(lines)


def _load(path, key, field="level"):
    records = {}
    for number, line in enumerate(Path(path).read_text(encoding="utf-8").split("\n"), 1):
        if not line.strip():
            continue
        record = json.loads(line)
        if key(record) in records:
            raise ValueError(f"{path}, línea {number}: {key(record)} está repetida")
        if field not in record:
            raise ValueError(f"{path}, línea {number}: falta {field}")
        records[key(record)] = record[field]
    return records


def main(arguments=None):
    parser = argparse.ArgumentParser(description="Mide un modelo contra el examen.")
    parser.add_argument("examen")
    parser.add_argument("predicciones")
    parser.add_argument(
        "--empresa", action="store_true", help="compara con el nivel del lado de la empresa"
    )
    options = parser.parse_args(arguments)
    field = "employerLevel" if options.empresa else "level"
    exam = _load(options.examen, lambda record: record["pairId"], field)
    predictions = _load(
        options.predicciones, lambda record: (record["pairId"], record.get("variant", BASE))
    )
    print(report(measure(exam, predictions)))


if __name__ == "__main__":
    main()

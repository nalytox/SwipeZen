"""Mide el modelo contra el examen, una vez. Nada de aquí sirve para ajustarlo."""

import json
from pathlib import Path

from comun import guardado, medir
from comun.variantes import variants
from empresa import modelo


def _read(folder, name):
    records = guardado.read(Path(folder) / name)
    if not records:
        raise FileNotFoundError(
            f"No hay nada en {Path(folder) / name}. El examen se arma con python -m comun.examen."
        )
    return records


def load(folder):
    """({pareja: nivel de la empresa}, parejas) desde lo que escribe comun/examen.py."""
    exam = _read(folder, "examen.jsonl")
    offers = {r["id"]: r["offer"] for r in _read(folder, "ofertas.jsonl")}
    profiles = {r["id"]: r["profile"] for r in _read(folder, "perfiles.jsonl")}
    items = [
        {
            "id": record["pairId"],
            "offer": offers[record["offerId"]],
            "profile": profiles[record["profileId"]],
            "requirements": [
                {"text": mark["requirement"], "desirable": mark["kind"] == "preferred"}
                for mark in record["marks"]
            ],
        }
        for record in exam
    ]
    return {record["pairId"]: record["employerLevel"] for record in exam}, items


def _write(path, records):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        "".join(json.dumps(record, ensure_ascii=False) + "\n" for record in records),
        encoding="utf-8",
    )


def run(folder, output, score, cuts, today):
    """Deja en `output` los archivos que lee `comun.medir --empresa` y devuelve su informe.

    Las parejas a las que el modelo no les pone nivel quedan fuera y se nombran aparte.
    """
    exam, items = load(folder)
    asked = [("base", item) for item in items]
    for item in items:
        asked += [
            (attribute, {**item, "profile": profile})
            for attribute, profile in variants(item["profile"]).items()
        ]
    found = modelo.predict([item for _, item in asked], score, cuts, today)
    levels = {
        (item["id"], name): p.result.level for (name, item), p in zip(asked, found, strict=True)
    }
    without = sorted(
        pair for (pair, name), level in levels.items() if name == "base" and level is None
    )
    if len(without) == len(exam):
        raise ValueError("El modelo no le puso nivel a ninguna pareja del examen")
    lost = sorted(
        f"{pair} ({name})"
        for (pair, name), level in levels.items()
        if level is None and pair not in without
    )
    measured = {pair: level for pair, level in exam.items() if pair not in without}
    predictions = {
        key: level for key, level in levels.items() if key[0] not in without and level is not None
    }
    output = Path(output)
    _write(
        output / "examen_medido.jsonl",
        [{"pairId": pair, "employerLevel": level} for pair, level in measured.items()],
    )
    _write(
        output / "predicciones.jsonl",
        [
            {"pairId": pair, "variant": name, "level": level}
            for (pair, name), level in predictions.items()
        ],
    )
    text = medir.report(medir.measure(measured, predictions))
    for title, pairs in (
        ("Sin nivel y fuera de la medición", without),
        ("Perdieron el nivel al cambiar un dato personal", lost),
    ):
        if pairs:
            text += f"\n{title}: {len(pairs)} -> {', '.join(pairs)}"
    return text

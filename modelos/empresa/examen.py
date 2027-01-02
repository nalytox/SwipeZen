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
    """Deja en `output` las predicciones que lee `comun.medir --empresa` y devuelve su informe.

    A quien el modelo no le pone nivel va con null.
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
    _write(
        Path(output) / "predicciones.jsonl",
        [
            {"pairId": pair, "variant": name, "level": level}
            for (pair, name), level in levels.items()
        ],
    )
    return medir.report(medir.measure(exam, levels))

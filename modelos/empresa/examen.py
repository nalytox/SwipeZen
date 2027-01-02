"""Mide el modelo contra el examen, una vez. Nada de aquí sirve para ajustarlo."""

from pathlib import Path

from comun import guardado, medir
from comun.variantes import variants
from empresa import modelo


def _read(folder, name):
    records = guardado.read(Path(folder) / name)
    if not records:
        raise FileNotFoundError(f"No hay nada en {Path(folder) / name}. El examen no está armado.")
    return records


def load(folder):
    """Las parejas de examen.jsonl, con `pairId` igual a "perfil__oferta" como en comun/."""
    levels = {record["pairId"]: record["level"] for record in _read(folder, "examen.jsonl")}
    offers = {r["id"]: r["offer"] for r in _read(folder, "ofertas.jsonl")}
    profiles = {r["id"]: r["profile"] for r in _read(folder, "perfiles.jsonl")}
    requirements = {r["id"]: r["requirements"] for r in _read(folder, "requisitos.jsonl")}
    items = []
    for pair in levels:
        profile_id, offer_id = pair.split("__")
        items.append({
            "id": pair,
            "offer": offers[offer_id],
            "profile": profiles[profile_id],
            "requirements": requirements[offer_id],
        })
    return levels, items


def run(folder, score, cuts, today):
    """El informe de comun/medir.py. Las parejas sin nivel se cuentan aparte."""
    exam, items = load(folder)
    asked = [("base", item) for item in items]
    for item in items:
        asked += [
            (attribute, {**item, "profile": profile})
            for attribute, profile in variants(item["profile"]).items()
        ]
    found = modelo.predict([item for _, item in asked], score, cuts, today)
    levels = {(item["id"], name): p.result.level for (name, item), p in zip(asked, found, strict=True)}
    without = sorted(pair for (pair, name), level in levels.items() if name == "base" and level is None)
    if len(without) == len(exam):
        raise ValueError("El modelo no le puso nivel a ninguna pareja del examen")
    lost = sorted(
        f"{pair} ({name})"
        for (pair, name), level in levels.items()
        if level is None and pair not in without
    )
    text = medir.report(medir.measure(
        {pair: level for pair, level in exam.items() if pair not in without},
        {k: v for k, v in levels.items() if k[0] not in without and v is not None},
    ))
    for title, pairs in (
        ("Sin nivel y fuera de la medición", without),
        ("Perdieron el nivel al cambiar un dato personal", lost),
    ):
        if pairs:
            text += f"\n{title}: {len(pairs)} -> {', '.join(pairs)}"
    return text

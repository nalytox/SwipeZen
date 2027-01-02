"""Une las etiquetas de comun/2_etiquetar.ipynb con sus textos y reparte las ofertas."""

import hashlib
from datetime import date
from pathlib import Path

from comun import guardado
from comun.etiquetar import TRAINING
from comun.inventar import TODAY as LABELED_ON
from comun.niveles import REQUIRED_YEARS, Undecided, employer_level
from empresa import textos

# La misma fecha con que comun/ contó los años de las etiquetas.
TODAY = date.fromisoformat(LABELED_ON)
# Parte de las ofertas que se aparta para validar, y la misma parte para medir.
HELD_OUT = 0.1


def _read(folder, name):
    records = guardado.read(Path(folder) / name)
    if not records:
        raise FileNotFoundError(
            f"No hay nada en {Path(folder) / name}. "
            "Corre antes comun/1_inventar.ipynb y comun/2_etiquetar.ipynb."
        )
    return {record["id"]: record for record in records}


def load(folder):
    offers = _read(folder, "ofertas.jsonl")
    profiles = _read(folder, "perfiles.jsonl")
    requirements = _read(folder, "requisitos.jsonl")
    items = []
    for pair, label in _read(folder, "etiquetas.jsonl").items():
        offer, person = offers[label["offerId"]], profiles[label["profileId"]]
        if offer["split"] != TRAINING or person["split"] != TRAINING:
            raise ValueError(f"{pair} es del examen: no se usa para entrenar ni para ajustar")
        asked = requirements[label["offerId"]]["requirements"]
        if len(asked) != len(label["marks"]):
            raise ValueError(f"{pair}: las marcas no calzan con los requisitos de su oferta")
        items.append({
            "id": pair,
            "offer_id": label["offerId"],
            "profile_id": label["profileId"],
            "offer": offer["offer"],
            "profile": person["profile"],
            "requirements": asked,
            "marks": [mark["mark"] for mark in label["marks"]],
            "quoted": [mark["evidence"] for mark in label["marks"]],
            "same_field": label["sameField"],
            "relevant": label["relevantExperiences"],
            "years": label["years"],
        })
    return items


def _order(value, seed):
    return hashlib.sha256(f"{seed}:{value}".encode()).digest()


def split(items, seed):
    """Reparte ofertas completas: ninguna que se mida sirvió antes para entrenar o validar."""
    offers = sorted({item["offer_id"] for item in items}, key=lambda o: _order(o, seed))
    size = max(1, round(len(offers) * HELD_OUT))
    names = {offer: "entrenamiento" for offer in offers}
    names.update(dict.fromkeys(offers[:size], "medicion"))
    names.update(dict.fromkeys(offers[size : 2 * size], "validacion"))
    return {
        part: [item for item in items if names[item["offer_id"]] == part]
        for part in ("medicion", "validacion", "entrenamiento")
    }


def _asked(item, requirement):
    """Quién es y qué afirmación lee el modelo."""
    return item["profile_id"], textos.claim(requirement["text"]).casefold()


def drop_seen(parts):
    """(partes, filas sacadas): las personas se repiten entre ofertas, y un requisito común daría la
    misma fila en lo que se mide y en lo que entrena o valida. Gana la medición y después la
    validación."""
    seen, clean, removed = set(), {}, 0
    for name in ("medicion", "validacion", "entrenamiento"):
        kept = []
        for item in parts[name]:
            rows = [n for n, r in enumerate(item["requirements"]) if _asked(item, r) not in seen]
            removed += len(item["requirements"]) - len(rows)
            if rows:
                columns = ("requirements", "marks", "quoted")
                kept.append({**item, **{c: [item[c][n] for n in rows] for c in columns}})
        clean[name] = kept
        seen |= {_asked(item, r) for item in kept for r in item["requirements"]}
    return clean, removed


def sample(items, count, seed):
    return sorted(items, key=lambda item: _order(item["id"], seed))[:count]


def real_level(item):
    """El nivel de la etiqueta con la regla de la empresa, no su `level`, que es la del candidato.

    None si las reglas todavía no lo deciden.
    """
    groups = {False: [], True: []}
    for requirement, mark in zip(item["requirements"], item["marks"], strict=True):
        groups[requirement["desirable"]].append(mark)
    try:
        return employer_level(
            groups[False],
            groups[True],
            item["same_field"],
            item["years"],
            REQUIRED_YEARS[item["offer"]["experienceLevel"]],
        )
    except Undecided:
        return None

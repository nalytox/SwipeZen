"""Une las etiquetas de comun/2_etiquetar.ipynb con sus textos y reparte las ofertas."""

import hashlib
from datetime import date
from pathlib import Path

from comun import guardado
from comun.etiquetar import TRAINING
from comun.inventar import TODAY as LABELED_ON
from comun.niveles import REQUIRED_YEARS, Undecided, employer_level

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

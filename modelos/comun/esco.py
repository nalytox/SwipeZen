"""Lee las ocupaciones de ESCO desde su paquete CSV en español."""

import csv
import random
from pathlib import Path

from comun import guardado

COLUMNS = {
    "occupations_es.csv": ["conceptUri", "iscoGroup", "preferredLabel", "altLabels"],
    "skills_es.csv": ["conceptUri", "preferredLabel"],
    "occupationSkillRelations_es.csv": ["occupationUri", "relationType", "skillUri"],
}


def _rows(folder, name):
    path = Path(folder) / name
    if not path.exists():
        raise FileNotFoundError(f"Falta {path}. El README dice cómo bajar ESCO.")
    with path.open(encoding="utf-8-sig", newline="") as file:
        reader = csv.DictReader(file)
        absent = [column for column in COLUMNS[name] if column not in (reader.fieldnames or [])]
        if absent:
            raise ValueError(f"{name} no trae {absent}. Columnas: {reader.fieldnames}")
        return list(reader)


def load(folder):
    skills = {row["conceptUri"]: row["preferredLabel"] for row in _rows(folder, "skills_es.csv")}
    occupations = {
        row["conceptUri"]: {
            "id": row["conceptUri"].rsplit("/", 1)[-1],
            "title": row["preferredLabel"],
            "otherTitles": [title for title in row["altLabels"].split("\n") if title.strip()],
            "isco": row["iscoGroup"],
            "essential": [],
            "optional": [],
        }
        for row in _rows(folder, "occupations_es.csv")
    }
    for row in _rows(folder, "occupationSkillRelations_es.csv"):
        occupation, skill = occupations.get(row["occupationUri"]), skills.get(row["skillUri"])
        if occupation and skill and row["relationType"] in ("essential", "optional"):
            occupation[row["relationType"]].append(skill)
    return [occupation for occupation in occupations.values() if occupation["essential"]]


def split(occupations, seed, exam, training):
    """Reparte ocupaciones distintas: el examen no comparte ninguna con el entrenamiento."""
    if exam + training > len(occupations):
        raise ValueError(f"Hay {len(occupations)} ocupaciones y se piden {exam + training}")
    chosen = random.Random(seed).sample(sorted(occupations, key=lambda o: o["id"]), exam + training)
    return {"examen": chosen[:exam], "entrenamiento": chosen[exam:]}


def check_saved(folder, groups):
    """Se detiene si lo ya guardado viene de otro reparto, como el de una prueba chica."""
    for split, occupations in groups.items():
        expected = {occupation["id"] for occupation in occupations}
        for name in ("ofertas.jsonl", "perfiles.jsonl"):
            path = Path(folder) / split / name
            strange = {record["occupation"] for record in guardado.read(path)} - expected
            if strange:
                raise ValueError(
                    f"{path} trae {len(strange)} ocupaciones que no son del grupo {split}. "
                    "Quedó de otro reparto: el README dice cómo volver a 40 y 300."
                )

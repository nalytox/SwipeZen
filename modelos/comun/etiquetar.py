"""Etiquetas de entrenamiento: Qwen3-8B marca cada requisito y el código calcula el nivel."""

import hashlib
import json
from datetime import date

from comun.inventar import TODAY
from comun.niveles import (
    MARKS,
    REQUIRED_YEARS,
    RULES,
    Undecided,
    level_from_marks,
    years_worked,
)

TRAINING = "entrenamiento"

SYSTEM = (
    "Comparas avisos de trabajo con perfiles para un portal de empleo chileno. "
    "Te basas solo en lo que está escrito, sin suponer. "
    "Respondes solo con un objeto JSON, sin explicaciones."
)

# El modelo no mira estos datos (docs/AFINIDAD.md), así que tampoco los ve quien etiqueta.
# En `bio` la gente escribe su edad y su sexo, y no trae nada que no digan los otros campos.
PERSONAL_FIELDS = {
    "firstName", "lastName", "phone", "city", "region", "country", "comunaCode", "bio",
}
OFFER_TEXT_FIELDS = [
    "title",
    "category",
    "educationLevel",
    "language",
    "summary",
    "sectionExperience",
    "sectionProfile",
    "sectionResponsibilities",
]


def _json(value):
    return json.dumps(value, ensure_ascii=False, indent=1)


def _chat(prompt):
    return [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}]


def _training_only(record):
    if record["split"] != TRAINING:
        raise ValueError(f"{record['id']} es del examen: lo etiquetan solo personas")


def visible_profile(profile):
    visible = {name: value for name, value in profile.items() if name not in PERSONAL_FIELDS}
    visible["educations"] = [_without_dates(education) for education in profile["educations"]]
    return visible


def _without_dates(education):
    """El año en que alguien estudió delata su edad: basta con saber si terminó."""
    kept = {name: education[name] for name in ("institution", "degree", "field")}
    finished = education["endDate"] is not None and education["endDate"] <= TODAY
    return {**kept, "status": "terminado" if finished else "en curso"}


def _offer_text(offer):
    return {name: offer[name] for name in OFFER_TEXT_FIELDS}


def requirement_messages(item):
    _training_only(item)
    return _chat(
        f"""Saca los requisitos de este aviso.

{_json(_offer_text(item['offer']))}

Clave del JSON: "requirements", una lista de 1 a 10 objetos con:
- text: un solo requisito, corto. Si una frase pide dos cosas, sepárala en dos.
- desirable: true si el aviso lo presenta como deseable, false si no puede faltar.

Incluye los estudios y el idioma si los pide. No incluyas los años de experiencia, que se \
cuentan aparte, ni la jornada, el lugar o datos personales."""
    )


def build_requirements(item, answer):
    requirements = answer.get("requirements")
    if not isinstance(requirements, list) or not 1 <= len(requirements) <= 10:
        raise ValueError("requirements no es una lista de 1 a 10")
    for requirement in requirements:
        if (
            not isinstance(requirement, dict)
            or not isinstance(requirement.get("text"), str)
            or not requirement["text"].strip()
            or not isinstance(requirement.get("desirable"), bool)
        ):
            raise ValueError("un requisito no trae text y desirable")
    if all(requirement["desirable"] for requirement in requirements):
        raise ValueError("ningún requisito es obligatorio")
    return {
        "requirements": [
            {"text": requirement["text"].strip(), "desirable": requirement["desirable"]}
            for requirement in requirements
        ]
    }


def make_pairs(offers, profiles, requirements, per_profile, seed):
    """Mezcla ofertas de la misma ocupación, de una cercana en ISCO y de cualquier otra.

    El turno de cada oferta sale solo de su id: una que aparece tarde entra en su lugar y, como
    máximo, saca a otra. Las demás parejas de esa persona no cambian.
    """
    by_offer = {record["id"]: record["requirements"] for record in requirements}
    for record in [*offers, *profiles]:
        _training_only(record)
    pairs = []
    for person in profiles:
        turns = {
            o["id"]: hashlib.sha256(f"{seed}:{person['id']}:{o['id']}".encode()).digest()
            for o in offers
        }
        drawn = sorted(offers, key=lambda o: turns[o["id"]])
        same = [o for o in drawn if o["occupation"] == person["occupation"]]
        near = [o for o in drawn if o not in same and o["isco"][:2] == person["isco"][:2]]
        rest = [o for o in drawn if o not in same and o not in near]
        chosen = same + near[: per_profile // 2]
        chosen += rest[: max(0, per_profile - len(chosen))]
        for offer in chosen[:per_profile]:
            # Se descarta después de sortear: así, si aparece más tarde, no cambia las demás.
            if offer["id"] not in by_offer:
                continue
            pairs.append({
                "id": f"{person['id']}__{offer['id']}",
                "split": TRAINING,
                "offerId": offer["id"],
                "profileId": person["id"],
                "offer": offer["offer"],
                "profile": person["profile"],
                "requirements": by_offer[offer["id"]],
            })
    return pairs


def label_messages(item):
    _training_only(item)
    profile = visible_profile(item["profile"])
    experiences = [{"n": n, **e} for n, e in enumerate(profile.pop("experiences"), 1)]
    requirements = [
        {"n": n, "text": r["text"]} for n, r in enumerate(item["requirements"], 1)
    ]
    rules = "\n".join(f"- {rule}" for rule in RULES)
    return _chat(
        f"""Compara este perfil con este aviso, requisito por requisito.

AVISO
{_json(_offer_text(item['offer']))}

REQUISITOS
{_json(requirements)}

PERFIL
{_json(profile)}

EXPERIENCIAS
{_json(experiences)}

Claves del JSON:
- marks: una por requisito, en el mismo orden, con n, evidence (la parte del perfil en que te \
basas, o "" si no hay) y mark:
  - "cumple": el perfil lo dice o lo demuestra.
  - "parecido": no tiene eso, pero sí algo equivalente. Por ejemplo, piden React y sabe Vue.
  - "no": no aparece nada que se le acerque.
- relevantExperiences: los n de las experiencias en el mismo tipo de trabajo que el aviso. \
Puede ir vacía. Un curso no es una experiencia.
- sameField: true si la persona es del área general del aviso, aunque le falten requisitos. \
Por ejemplo, quien hace desarrollo web en PHP es del área de un aviso de React. false si es de \
otro rubro, como una bodega para alguien que programa.

El nivel lo calcula después el programa con estas reglas. Tú no lo escribas:
{rules}

No consideres nombre, edad, sexo, nacionalidad ni comuna, aunque el texto los deje ver."""
    )


def build_label(item, answer):
    marks = answer.get("marks")
    count = len(item["requirements"])
    if not isinstance(marks, list) or not all(isinstance(mark, dict) for mark in marks):
        raise ValueError("marks no es una lista de marcas")
    if [mark.get("n") for mark in marks] != list(range(1, count + 1)):
        raise ValueError(f"marks no trae los {count} requisitos en orden")
    if any(mark.get("mark") not in MARKS for mark in marks):
        raise ValueError("una marca no es cumple, parecido ni no")
    if not isinstance(answer.get("sameField"), bool):
        raise ValueError("sameField no es verdadero o falso")
    experiences = item["profile"]["experiences"]
    relevant = answer.get("relevantExperiences")
    valid = range(1, len(experiences) + 1)
    if not isinstance(relevant, list) or any(type(n) is not int or n not in valid for n in relevant):
        raise ValueError("relevantExperiences nombra una experiencia que no existe")

    relevant = sorted(set(relevant))
    years = years_worked([experiences[n - 1] for n in relevant], date.fromisoformat(TODAY))
    required_years = REQUIRED_YEARS[item["offer"]["experienceLevel"]]
    groups = {False: [], True: []}
    for requirement, mark in zip(item["requirements"], marks, strict=True):
        groups[requirement["desirable"]].append(mark["mark"])
    try:
        level = level_from_marks(
            groups[False], groups[True], answer["sameField"], years, required_years
        )
        undecided = None
    except Undecided as reason:
        level, undecided = None, str(reason)
    return {
        "offerId": item["offerId"],
        "profileId": item["profileId"],
        "marks": [
            {"mark": mark["mark"], "evidence": str(mark.get("evidence") or "")} for mark in marks
        ],
        "sameField": answer["sameField"],
        "relevantExperiences": relevant,
        "years": years,
        "level": level,
        "undecided": undecided,
    }

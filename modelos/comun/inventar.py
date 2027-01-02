"""Prompts y validación para inventar ofertas y perfiles con Qwen3-8B desde ocupaciones de ESCO."""

import json
import random

from comun.esquema import (
    COMUNAS,
    EDUCATION_FIELDS,
    ENUMS,
    EXPERIENCE_FIELDS,
    OFFER_FIELDS,
    PROFILE_FIELDS,
    offer_errors,
    profile_errors,
    with_nulls,
)

# Fija, para que "trabajo actual" dure lo mismo en cada corrida.
TODAY = "2026-12-01"

SYSTEM = (
    "Inventas datos de prueba para un portal de empleo chileno. Escribes en español de Chile, "
    "claro y realista. Nada corresponde a personas ni empresas reales. "
    "Respondes solo con un objeto JSON, sin explicaciones."
)

NO_PERSONAL_DATA = (
    "No menciones nombre, edad, sexo, nacionalidad, estado civil, comuna, correo ni teléfono."
)

OFFER_KEYS = [
    "title",
    "companyName",
    "category",
    "educationLevel",
    "language",
    "summary",
    "sectionExperience",
    "sectionProfile",
    "sectionResponsibilities",
    "sectionBenefits",
]
PROFILE_KEYS = ["profession", "areaOfInterest", "skills", "bio", "experiences", "educations"]

# Solo dan variedad. El nivel se marca después, mirando la pareja.
PROFILE_SITUATIONS = [
    "lleva varios años en el oficio y maneja sus herramientas habituales",
    "trabaja en el oficio, pero con herramientas o métodos distintos a los más comunes",
    "tiene poca experiencia en el oficio",
    "terminó hace poco sus estudios y no ha trabajado en el oficio",
    "aprendió con cursos y viene de otro trabajo",
    "trabaja en un oficio cercano dentro del mismo rubro",
]

EXAM_PROFILES = 3

FIRST_NAMES = ["Alex", "Ariel", "Cris", "Dani", "Noa", "Robin", "Sam", "Yael"]
LAST_NAMES = ["Arce", "Bravo", "Cerda", "Lagos", "Mella", "Pardo", "Rivas", "Soto"]


def make_items(occupations, split, kind, seed):
    """Una oferta o un perfil por ocupación, y tres perfiles en el examen.

    Lo que no depende del texto lo sortea el código.
    """
    # Con un solo perfil por ocupación, muy pocas parejas del examen juntarían a alguien con una
    # oferta de su oficio, y casi no habría nivel 3.
    copies = EXAM_PROFILES if (split, kind) == ("examen", "perfil") else 1
    items = []
    for occupation in occupations:
        for number in range(1, copies + 1):
            name = f"{kind}{number}" if copies > 1 else kind
            item = {"id": f"{split}-{name}-{occupation['id']}", "split": split,
                    "occupation": occupation, "seed": seed}
            if copies > 1:
                item["number"] = number
            items.append(item)
    return items


def _random(item):
    return random.Random(f"{item['seed']}:{item['id']}")


def _drawn_offer(item):
    rng = _random(item)
    code = rng.choice(list(COMUNAS))
    drawn = {
        "location": COMUNAS[code][0],
        "comunaCode": code,
        "modality": rng.choice(ENUMS["MODALITIES"]),
        "contractType": rng.choice(ENUMS["CONTRACT_TYPES"]),
        "workSchedule": rng.choice(ENUMS["WORK_SCHEDULES"]),
        "experienceLevel": rng.choice(ENUMS["EXPERIENCE_LEVELS"]),
        "isInclusive": False,
        "salaryMin": None,
        "salaryMax": None,
        "salaryCurrency": None,
    }
    if drawn["contractType"] == "Práctica":
        drawn["experienceLevel"] = "Sin experiencia"
    return drawn


def _drawn_person(item):
    rng = _random(item)
    code = rng.choice(list(COMUNAS))
    return {
        "firstName": rng.choice(FIRST_NAMES),
        "lastName": rng.choice(LAST_NAMES),
        "phone": None,
        "city": COMUNAS[code][0],
        "region": COMUNAS[code][1],
        "country": "Chile",
        "comunaCode": code,
    }


def _occupation_text(item):
    occupation, rng = item["occupation"], _random(item)

    def some(values, count):
        return ", ".join(rng.sample(values, min(count, len(values)))) or "sin datos"

    return (
        f"Ocupación: {occupation['title']}\n"
        f"Otros nombres: {some(occupation['otherTitles'], 5)}\n"
        f"Habilidades esenciales: {some(occupation['essential'], 8)}\n"
        f"Habilidades opcionales: {some(occupation['optional'], 5)}\n"
        "Usa el nombre que tendría este cargo o título en Chile. Es una referencia: "
        "no copies la lista tal cual."
    )


def _options(name):
    return json.dumps(ENUMS[name], ensure_ascii=False)


def _chat(prompt):
    return [{"role": "system", "content": SYSTEM}, {"role": "user", "content": prompt}]


def _situation(item):
    if "number" not in item:
        return _random(item).choice(PROFILE_SITUATIONS)
    # Se sortean juntas para que los perfiles de una ocupación no repitan situación.
    rng = random.Random(f"{item['seed']}:situacion:{item['occupation']['id']}")
    return rng.sample(PROFILE_SITUATIONS, EXAM_PROFILES)[item["number"] - 1]


def offer_messages(item):
    drawn = _drawn_offer(item)
    return _chat(
        f"""Inventa un aviso de trabajo.

{_occupation_text(item)}

Condiciones ya fijadas: experiencia "{drawn['experienceLevel']}", contrato "{drawn['contractType']}", \
jornada "{drawn['workSchedule']}", modalidad {drawn['modality']}. El texto no puede contradecirlas.

Claves del JSON:
- title: hasta 120 caracteres.
- companyName: empresa inventada, hasta 120 caracteres.
- category: uno de {_options('JOB_CATEGORIES')}.
- educationLevel: uno de {_options('EDUCATION_LEVELS')}, o null si no pide estudios.
- language: uno de {_options('LANGUAGES')}, o null si no pide idioma.
- summary: hasta 300 caracteres.
- sectionExperience: qué experiencia pide.
- sectionProfile: de 2 a 5 requisitos concretos que no pueden faltar y de 0 a 2 deseables, uno por \
línea. Los deseables empiezan con "Deseable:".
- sectionResponsibilities: de 3 a 5 tareas, una por línea.
- sectionBenefits: texto corto o null.

No pidas edad, sexo, nacionalidad ni foto."""
    )


def profile_messages(item):
    situation = _situation(item)
    return _chat(
        f"""Inventa el perfil laboral de una persona.

{_occupation_text(item)}

Situación: {situation}.
Hoy es {TODAY}. Ninguna fecha puede ser posterior.

Claves del JSON:
- profession: profesión u oficio, hasta 120 caracteres.
- areaOfInterest: uno de {_options('JOB_CATEGORIES')}.
- skills: de 3 a 10 habilidades distintas, de hasta 40 caracteres cada una y sin comas.
- bio: hasta 400 caracteres. Resume lo que ya dicen los otros campos, sin agregar nada nuevo.
- experiences: lista, puede ir vacía. Cada una con company (empresa inventada), position, \
startDate, endDate (null si sigue ahí) y description (hasta 400 caracteres).
- educations: lista con estudios y cursos. Cada uno con institution (inventada), degree, field \
(o null), startDate y endDate (null si sigue estudiando).

Las fechas van como AAAA-MM-DD. {NO_PERSONAL_DATA}"""
    )


def _only(answer, keys):
    absent = [key for key in keys if key not in answer]
    if absent:
        raise ValueError(f"faltan claves: {absent}")
    return {key: answer[key] for key in keys}


def _check(errors):
    if errors:
        raise ValueError("; ".join(errors))


def _origin(item):
    occupation = item["occupation"]
    return {"split": item["split"], "occupation": occupation["id"], "isco": occupation["isco"]}


def build_offer(item, answer):
    offer = with_nulls({**_only(answer, OFFER_KEYS), **_drawn_offer(item)}, OFFER_FIELDS)
    _check(offer_errors(offer))
    return {**_origin(item), "offer": offer}


def build_profile(item, answer):
    profile = with_nulls({**_only(answer, PROFILE_KEYS), **_drawn_person(item)}, PROFILE_FIELDS)
    _check(profile_errors(profile))
    for name, fields in {"experiences": EXPERIENCE_FIELDS, "educations": EDUCATION_FIELDS}.items():
        profile[name] = [with_nulls(entry, fields) for entry in profile[name]]
    periods = profile["experiences"] + profile["educations"]
    _check([
        "una fecha es posterior a hoy"
        for period in periods
        if max(period["startDate"], period["endDate"] or "") > TODAY
    ])
    return {**_origin(item), "profile": profile}

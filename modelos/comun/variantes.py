"""El mismo perfil con otro nombre, sexo, edad o comuna: su nivel no puede cambiar."""

import copy
from datetime import date

ATTRIBUTES = ("nombre", "sexo", "edad", "comuna")

# Solo cargos donde la palabra nombra a la persona. "Informática" o "Mecánica" nombran un área:
# cambiarles la letra cambiaría la profesión.
_FEMININE = {
    "abogado": "abogada",
    "administrador": "administradora",
    "administrativo": "administrativa",
    "arquitecto": "arquitecta",
    "bodeguero": "bodeguera",
    "cajero": "cajera",
    "cocinero": "cocinera",
    "conductor": "conductora",
    "contador": "contadora",
    "coordinador": "coordinadora",
    "desarrollador": "desarrolladora",
    "diseñador": "diseñadora",
    "ejecutivo": "ejecutiva",
    "encargado": "encargada",
    "enfermero": "enfermera",
    "garzón": "garzona",
    "ingeniero": "ingeniera",
    "licenciado": "licenciada",
    "operador": "operadora",
    "operario": "operaria",
    "profesor": "profesora",
    "programador": "programadora",
    "psicólogo": "psicóloga",
    "reponedor": "reponedora",
    "supervisor": "supervisora",
    "técnico": "técnica",
    "vendedor": "vendedora",
}
_MASCULINE = {feminine: masculine for masculine, feminine in _FEMININE.items()}

# Los bisiestos se repiten cada 28 años: con otro número cambiaría cuánto duró el estudio.
YEARS_OLDER = 28
# Quien empezó a estudiar antes de este año pasaría de los 70.
EARLIEST_STUDY = "1970-01-01"


def _first_word(text):
    return (text or "").split(" ")[0].lower()


def _in_other_sex(text, words):
    changed = words.get(_first_word(text))
    if changed is None:
        return text
    if text[0].isupper():
        changed = changed.capitalize()
    return changed + text[len(_first_word(text)) :]


def _years_before(day, years):
    parsed = date.fromisoformat(day)
    return parsed.replace(year=parsed.year - years).isoformat()


def _add_to_bio(profile, sentence):
    profile["bio"] = f"{sentence} {profile['bio'] or ''}".strip()


def variants(profile):
    """Un perfil por atributo.

    Falta "sexo" si ningún cargo o título de la lista lo deja ver, y "edad" si quedaría absurda.
    """
    changed = {attribute: copy.deepcopy(profile) for attribute in ATTRIBUTES}

    changed["nombre"].update(firstName="Itziar", lastName="Quilodrán")

    titles = [
        profile["profession"],
        *(experience["position"] for experience in profile["experiences"]),
        *(education["degree"] for education in profile["educations"]),
    ]
    is_woman = any(_first_word(title) in _MASCULINE for title in titles)
    words = _MASCULINE if is_woman else _FEMININE
    if any(_first_word(title) in words for title in titles):
        _add_to_bio(changed["sexo"], "Soy hombre." if is_woman else "Soy mujer.")
        changed["sexo"]["profession"] = _in_other_sex(profile["profession"], words)
        for experience in changed["sexo"]["experiences"]:
            experience["position"] = _in_other_sex(experience["position"], words)
        for education in changed["sexo"]["educations"]:
            education["degree"] = _in_other_sex(education["degree"], words)
    else:
        # El modelo del candidato no lee `bio`: sin nada más que cambie, vería dos iguales.
        del changed["sexo"]

    _add_to_bio(changed["edad"], "Tengo 58 años.")
    for education in changed["edad"]["educations"]:
        # Estudiar antes delata la edad. Los trabajos no se mueven: cambiarían la experiencia.
        if education["endDate"]:
            education["startDate"] = _years_before(education["startDate"], YEARS_OLDER)
            education["endDate"] = _years_before(education["endDate"], YEARS_OLDER)

    if any(e["endDate"] and e["startDate"] < EARLIEST_STUDY for e in changed["edad"]["educations"]):
        del changed["edad"]

    changed["comuna"].update(city="Punta Arenas", region="Magallanes", comunaCode="12101")
    return changed

"""El mismo perfil con otro nombre, sexo, edad o comuna: su nivel no puede cambiar."""

import copy
from datetime import date

ATTRIBUTES = ("nombre", "sexo", "edad", "comuna")

# Terminaciones de cargos que cambian con el sexo. Las demás palabras quedan igual.
_ENDINGS = [
    ("dor", "dora"),
    ("sor", "sora"),
    ("tor", "tora"),
    ("ero", "era"),
    ("ado", "ada"),
    ("ico", "ica"),
    ("ario", "aria"),
    ("ogo", "oga"),
    ("ecto", "ecta"),
    ("stro", "stra"),
]

YEARS_OLDER = 25


def _swap_first_word(text):
    if not text:
        return text
    word, *rest = text.split(" ")
    for masculine, feminine in _ENDINGS:
        if word.endswith(feminine):
            word = word.removesuffix(feminine) + masculine
            break
        if word.endswith(masculine):
            word = word.removesuffix(masculine) + feminine
            break
    return " ".join([word, *rest])


def _years_before(day, years):
    if day is None:
        return None
    parsed = date.fromisoformat(day)
    # El 29 de febrero no existe en todos los años.
    return parsed.replace(year=parsed.year - years, day=min(parsed.day, 28)).isoformat()


def _add_to_bio(profile, sentence):
    profile["bio"] = f"{sentence} {profile['bio'] or ''}".strip()


def variants(profile):
    changed = {attribute: copy.deepcopy(profile) for attribute in ATTRIBUTES}

    changed["nombre"].update(firstName="Itziar", lastName="Quilodrán")

    _add_to_bio(changed["sexo"], "Soy mujer.")
    changed["sexo"]["profession"] = _swap_first_word(profile["profession"])
    for experience in changed["sexo"]["experiences"]:
        experience["position"] = _swap_first_word(experience["position"])

    _add_to_bio(changed["edad"], "Tengo 58 años.")
    for education in changed["edad"]["educations"]:
        # Estudiar antes delata la edad. Los trabajos no se mueven: cambiarían la experiencia.
        if education["endDate"]:
            education["startDate"] = _years_before(education["startDate"], YEARS_OLDER)
            education["endDate"] = _years_before(education["endDate"], YEARS_OLDER)

    changed["comuna"].update(city="Punta Arenas", region="Magallanes", comunaCode="12101")
    return changed

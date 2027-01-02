"""Las reglas de docs/AFINIDAD.md (D-029 y D-031): de las marcas de una pareja sale su nivel."""

from datetime import date

# Copiadas de docs/AFINIDAD.md. Un test avisa si allá cambian.
RULES = [
    "Un curso cuenta como conocimiento, pero no como experiencia laboral.",
    "Si piden 3 años y la persona tiene 2, queda en el nivel 2.",
    "Si a alguien le falta un solo requisito por completo, sigue en el nivel 2. "
    "Con dos o más, baja al 1.",
    "Quien cumple todo lo deseable sube al nivel 3, siempre que tenga los años que piden.",
]

MEETS, SIMILAR, MISSING = MARKS = ("cumple", "parecido", "no")

OTHER_FIELD = 0
LEVELS = (0, 1, 2, 3)

REQUIRED_YEARS = {"Sin experiencia": 0, "1 a 3 años": 1, "3 a 5 años": 3, "Más de 5 años": 5}

# Lo único decidido es que 2 de 3 años es nivel 2. Hasta cuántos años de diferencia valen sigue en
# "Por decidir": solo pasa una diferencia que no sea mayor que esa, ni en proporción ni en años.
DECIDED_YEARS_RATIO = 2 / 3
DECIDED_YEARS_GAP = 1


class Undecided(Exception):
    """La pareja cae en un caso que AFINIDAD.md todavía tiene en "Por decidir"."""


def days_worked(experience, today):
    """Días de una experiencia, como conjunto para no sumar dos veces los que se cruzan."""
    end = date.fromisoformat(experience["endDate"]) if experience["endDate"] else today
    start = date.fromisoformat(experience["startDate"])
    return range(start.toordinal(), min(end, today).toordinal() + 1)


def years_worked(experiences, today):
    days = set()
    for experience in experiences:
        days.update(days_worked(experience, today))
    return round(len(days) / 365.25, 1)


def level_from_marks(required, desirable, same_field, years, required_years):
    if not required or any(mark not in MARKS for mark in [*required, *desirable]):
        raise ValueError("Cada requisito lleva una marca: cumple, parecido o no")
    if not same_field:
        return OTHER_FIELD
    missing = required.count(MISSING)
    if missing >= 2:
        # También si cumple todo lo deseable y tiene los años. Ahí D-031 da 1 y 3 a la vez, y el 1
        # es provisorio: está en "Por decidir" del README.
        return 1
    if years < required_years:
        gap = required_years - years
        if years / required_years < DECIDED_YEARS_RATIO or gap > DECIDED_YEARS_GAP:
            raise Undecided(f"tiene {years} años de los {required_years} que piden")
        return 2
    if all(mark == MEETS for mark in required):
        return 3
    if desirable and all(mark == MEETS for mark in desirable):
        if missing:
            raise Undecided("le falta un requisito y cumple todo lo deseable")
        return 3
    return 2


def employer_level(required, desirable, same_field, years, required_years):
    """El nivel del modelo de la empresa, donde el rubro pesa solo si faltan dos o más."""
    same_field = same_field or list(required).count(MISSING) < 2
    return level_from_marks(required, desirable, same_field, years, required_years)

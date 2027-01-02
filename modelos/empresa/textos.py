"""Pasa un perfil y un requisito a las frases cortas que compara el modelo de lectura (NLI)."""

from dataclasses import dataclass
from datetime import date

from comun.etiquetar import visible_profile
from comun.niveles import days_worked


@dataclass(frozen=True)
class Evidence:
    kind: str  # "profesion", "habilidad", "experiencia" o "estudio"
    text: str  # la premisa que lee el modelo
    short: str  # cómo se nombra en la frase: "sabe Vue"
    words: str  # solo lo que escribió la persona, sin la plantilla
    index: int | None = None  # qué experiencia del perfil es


def _join(*parts):
    return " ".join(part.strip().rstrip(".") + "." for part in parts if part and part.strip())


def _experience(number, experience, today):
    months = max(1, round(len(days_worked(experience, today)) / 30.44))
    position = experience["position"]
    verb = "Trabajó" if experience["endDate"] else "Trabaja"
    return Evidence(
        "experiencia",
        _join(f"{verb} como {position} durante {months} meses", experience["description"]),
        f"{verb.lower()} como {position}",
        _join(position, experience["description"]),
        number,
    )


def _study(education):
    field = f" ({education['field']})" if education["field"] else ""
    name = education["degree"] + field
    if education["status"] == "terminado":
        text, short = f"Tiene estudios terminados de {name}.", f"estudió {name}"
    else:
        text, short = f"Está estudiando {name}, sin terminar.", f"está estudiando {name}"
    return Evidence("estudio", text, short, name)


def evidences(profile, today: date):
    """Los idiomas llegan como habilidades, estudios o experiencia: el perfil no tiene otro campo."""
    # visible_profile saca nombre, teléfono, comuna, "Sobre mí" y las fechas de los estudios.
    visible = visible_profile(profile)
    found = []
    profession = visible["profession"]
    if profession:
        found.append(
            Evidence("profesion", f"Su profesión es {profession}.", f"es {profession}", profession)
        )
    found += [
        Evidence("habilidad", f"Tiene la habilidad: {skill}.", f"sabe {skill}", skill)
        for skill in dict.fromkeys(visible["skills"])
    ]
    found += [_experience(n, e, today) for n, e in enumerate(visible["experiences"])]
    found += [_study(education) for education in visible["educations"]]
    return found


_HAS = {
    "capacidad", "carné", "carnet", "certificación", "certificado", "conocimiento",
    "conocimientos", "curso", "disponibilidad", "dominio", "enseñanza", "estudios",
    "experiencia", "habilidad", "habilidades", "ingeniería", "licencia", "licenciatura",
    "manejo", "nivel", "orientación", "título",
}
_CAN = {
    "administrar", "analizar", "atender", "cocinar", "comunicar", "conducir", "coordinar",
    "desarrollar", "diseñar", "escribir", "gestionar", "hablar", "instalar", "leer",
    "liderar", "mantener", "manejar", "operar", "preparar", "programar", "realizar",
    "reparar", "soldar", "trabajar", "usar", "vender",
}
_LANGUAGES = {"inglés", "portugués", "francés", "alemán"}


def claim(requirement):
    """Afirmación sobre la persona, con las palabras del aviso."""
    text = requirement.strip().rstrip(". ")
    first, _, rest = text.partition(" ")
    word = first.lower()
    lowered = f"{word} {rest}".strip()
    if word in _HAS:
        return f"Esta persona tiene {lowered}."
    if word == "ser" and rest:
        return f"Esta persona es {rest}."
    if word in _CAN or word in _LANGUAGES:
        return f"Esta persona sabe {lowered}."
    return f"Esta persona sabe {text}."


def field_claim(offer):
    return f"Esta persona trabaja o se formó en el área de {offer['title']}."


def experience_claim(offer):
    return f"Esta persona trabajó en un puesto de {offer['title']}."

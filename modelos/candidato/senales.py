"""Las cuatro señales de docs/AFINIDAD.md: oficio, habilidades, experiencia y estudios.

Los vectores se calculan al guardar la oferta o el perfil; las señales, al buscar.
"""

import re

import numpy as np

from candidato.e5 import PASSAGE, QUERY
from comun.niveles import REQUIRED_YEARS, days_worked

SIGNALS = ("oficio", "habilidades", "experiencia", "estudios")

# Dos textos sin relación igual dan un coseno de e5 de 0,7 a 0,8: hasta aquí cuenta como nada.
# Sin calibrar. Hay que ajustarlo con parejas reales del entrenamiento, nunca con el examen.
BACKGROUND_COSINE = 0.8

# Con D-031, un curso es conocimiento: no prueba que la persona terminó la media.
_COURSE = re.compile(
    r"\b(curso|taller|seminario|charla|diplomado|certificaci[oó]n|capacitaci[oó]n)\b|^certificado\b",
    re.I,
)
_GRADE = r"\b(primero|segundo|tercero|i{1,3}|[123]\s*[°º]?) medio\b"
_PRIMARY = re.compile(
    r"\b(enseñanza|educaci[oó]n|escuela) (general )?(b[aá]sica|primaria)\b|^b[aá]sica\b"
    rf"|\b(octavo|8\s*[°º]?) b[aá]sico\b|{_GRADE}",
    re.I,
)
_SCHOOL = re.compile(
    r"\b(enseñanza|educaci[oó]n|licencia) media\b|^media\b|\b(cuarto|iv|4\s*[°º]?) medio\b|\bliceo\b",
    re.I,
)
_UNFINISHED = re.compile(rf"\bincomplet[oa]\b|\binconclus[oa]\b|{_GRADE}", re.I)
# Quien estudia para enseñar en básica o media ya terminó la media.
_TEACHING = re.compile(r"\b(pedagog[ií]a|profesora?|educadora?|licenciatura|licenciad[oa])\b", re.I)
_DEGREE = re.compile(r"\b(t[ií]tulo|t[eé]cnic[oa]|ingenier[ií]a|ingenier[oa])\b", re.I)


def _pieces(*texts):
    """Un requisito por línea o frase. El punto exige un espacio, para no partir "Node.js"."""
    parts = [part for text in texts for part in re.split(r"\n|;|\.\s", text or "")]
    return [part for part in (part.strip(" \t•-*.") for part in parts) if part]


def _join(*parts):
    return ". ".join(part for part in parts if part)


def _vectors(encode, texts, prefix):
    return np.asarray(encode(texts, prefix)) if texts else None


def offer_vectors(offer, encode):
    level = offer["educationLevel"]
    return {
        "title": _vectors(encode, [offer["title"]], PASSAGE),
        "requirements": _vectors(
            encode, _pieces(offer["sectionProfile"], offer["sectionExperience"]), PASSAGE
        ),
        "education": _vectors(
            encode, [_join(f"Estudios {level.lower()}", offer["title"])] if level else [], PASSAGE
        ),
        "educationLevel": level,
        "requiredYears": REQUIRED_YEARS[offer["experienceLevel"]],
    }


def profile_vectors(profile, encode):
    """No lee nombre, ciudad ni comuna. Tampoco bio: ahí la gente escribe su edad."""
    experiences, educations = profile["experiences"], profile["educations"]
    positions = [experience["position"] for experience in experiences]
    studies = [_join(education["degree"], education["field"]) for education in educations]
    done = [_join(e["position"], e["description"]) for e in experiences]
    occupation = [profile["profession"]] if profile["profession"] else []
    return {
        "occupation": _vectors(encode, occupation + positions, QUERY),
        "positions": _vectors(encode, positions, QUERY),
        # Un curso cuenta como conocimiento: entra aquí y no en la experiencia (D-031).
        "knowledge": _vectors(encode, profile["skills"] + studies + done, QUERY),
        "studies": _vectors(encode, studies, QUERY),
        "schooling": _schooling(educations),
        "periods": [{"startDate": e["startDate"], "endDate": e["endDate"]} for e in experiences],
    }


def _schooling(educations):
    """Estudios que sirven para probar la media: la media misma o algo que se estudia después."""
    found = []
    for education in educations:
        text = _join(education["degree"], education["field"])
        teaches = _TEACHING.search(text) is not None
        is_school = _SCHOOL.search(text) is not None and not teaches
        if is_school:
            counts = not _UNFINISHED.search(text)
        else:
            has_degree = teaches or _DEGREE.search(text)
            counts = has_degree or not (_COURSE.search(text) or _PRIMARY.search(text))
        if counts:
            period = {"startDate": education["startDate"], "endDate": education["endDate"]}
            found.append({**period, "isSchool": is_school})
    return found


def _finished_school(schooling, today):
    return any(
        bool(study["endDate"]) and study["endDate"] <= today.isoformat()
        if study["isSchool"]
        # Lo que dura menos de un año puede ser un curso que no lo dice en su nombre.
        else len(days_worked(study, today)) >= 365
        for study in schooling
    )


def _closeness(wanted, available):
    """Coseno sin su fondo: 0 si no se parecen y 1 si dicen lo mismo."""
    return np.clip((wanted @ available.T - BACKGROUND_COSINE) / (1 - BACKGROUND_COSINE), 0, 1)


def _best(wanted, available):
    """Para cada fila de `wanted`, qué tan cerca está lo más parecido de `available`."""
    if wanted is None or available is None:
        return np.zeros(1)
    return _closeness(wanted, available).max(axis=1)


def _experience(offer, profile, today):
    if offer["requiredYears"] == 0:
        return 1.0
    if profile["positions"] is None:
        return 0.0
    # Cada día vale lo que se parece ese cargo al del aviso, y los que se cruzan no se suman.
    closeness = _closeness(offer["title"], profile["positions"])[0]
    days = {}
    for period, value in zip(profile["periods"], closeness, strict=True):
        for day in days_worked(period, today):
            days[day] = max(days.get(day, 0.0), float(value))
    return min(1.0, sum(days.values()) / 365.25 / offer["requiredYears"])


def _studies(offer, profile, today):
    if offer["educationLevel"] is None:
        return 1.0
    if offer["educationLevel"] == "Media completa":
        return float(_finished_school(profile["schooling"], today))
    return float(_best(offer["education"], profile["studies"])[0])


def signals(offer, profile, today):
    return np.array([
        float(_best(offer["title"], profile["occupation"])[0]),
        float(_best(offer["requirements"], profile["knowledge"]).mean()),
        _experience(offer, profile, today),
        _studies(offer, profile, today),
    ])

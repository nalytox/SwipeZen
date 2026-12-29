"""Las cuatro señales de docs/AFINIDAD.md: oficio, habilidades, experiencia y estudios.

Los vectores se calculan al guardar la oferta o el perfil; las señales, al buscar.
"""

import re

import numpy as np

from candidato.e5 import PASSAGE, QUERY
from comun.niveles import REQUIRED_YEARS, days_worked

SIGNALS = ("oficio", "habilidades", "experiencia", "estudios")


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
        "periods": [{"startDate": e["startDate"], "endDate": e["endDate"]} for e in experiences],
    }


def _best(wanted, available):
    """Para cada fila de `wanted`, qué tan cerca está lo más parecido de `available`."""
    if wanted is None or available is None:
        return np.zeros(1)
    return (wanted @ available.T).max(axis=1)


def _experience(offer, profile, today):
    if offer["requiredYears"] == 0:
        return 1.0
    if profile["positions"] is None:
        return 0.0
    # Cada día vale lo que se parece ese cargo al del aviso, y los que se cruzan no se suman.
    closeness = np.clip(profile["positions"] @ offer["title"][0], 0, 1)
    days = {}
    for period, value in zip(profile["periods"], closeness, strict=True):
        for day in days_worked(period, today):
            days[day] = max(days.get(day, 0.0), float(value))
    return min(1.0, sum(days.values()) / 365.25 / offer["requiredYears"])


def _studies(offer, profile):
    if offer["educationLevel"] is None:
        return 1.0
    if profile["studies"] is None:
        return 0.0
    # Quien estudió algo después ya terminó la media, aunque los textos no se parezcan.
    if offer["educationLevel"] == "Media completa":
        return 1.0
    return float(_best(offer["education"], profile["studies"])[0])


def signals(offer, profile, today):
    return np.array([
        float(_best(offer["title"], profile["occupation"])[0]),
        float(_best(offer["requirements"], profile["knowledge"]).mean()),
        _experience(offer, profile, today),
        _studies(offer, profile),
    ])

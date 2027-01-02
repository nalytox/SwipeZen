"""Junta las piezas: lee cada pareja con el modelo y decide marcas, nivel y frase."""

from dataclasses import dataclass

from comun.niveles import MISSING, REQUIRED_YEARS, years_worked
from empresa import nli, textos
from empresa.resultado import Result, resolve


@dataclass(frozen=True)
class Reading:
    """Lo que dijo el modelo de una pareja, antes de aplicar los cortes."""

    evidences: list
    requirements: list  # por requisito, las probabilidades con cada evidencia
    field: list  # las del rubro con cada evidencia
    experiences: list  # (número de experiencia, probabilidades)


@dataclass(frozen=True)
class Prediction:
    marks: list
    chosen: list  # la evidencia de cada requisito, o None
    values: list  # la puntuación de esa evidencia
    years: float
    same_field: bool
    relevant: list  # experiencias que contaron, numeradas desde 1 como en las etiquetas
    result: Result


def read(items, score, today):
    """Manda todos los pares juntos: así se forman lotes grandes y no se repite ninguno."""
    plans, pairs = [], []
    for item in items:
        evidences = textos.evidences(item["profile"], today)
        jobs = [e for e in evidences if e.kind == "experiencia"]
        for requirement in item["requirements"]:
            claim = textos.claim(requirement["text"])
            pairs += [(e.text, claim) for e in evidences]
        pairs += [(e.text, textos.field_claim(item["offer"])) for e in evidences]
        pairs += [(e.text, textos.experience_claim(item["offer"])) for e in jobs]
        plans.append((evidences, jobs, len(item["requirements"])))
    scores = iter(score(pairs) if pairs else [])

    def take(count):
        return [next(scores) for _ in range(count)]

    readings = []
    for evidences, jobs, count in plans:
        requirements = [take(len(evidences)) for _ in range(count)]
        field = take(len(evidences))
        experiences = list(zip([job.index for job in jobs], take(len(jobs)), strict=True))
        readings.append(Reading(evidences, requirements, field, experiences))
    return readings


def decide(item, reading, cuts, today):
    marks, chosen, values = [], [], []
    for probabilities in reading.requirements:
        position, value = nli.best(probabilities, cuts.neutral_weight)
        marks.append(MISSING if position is None else nli.mark_for(value, cuts))
        chosen.append(None if position is None else reading.evidences[position])
        values.append(value)

    def similar_enough(probabilities):
        position, value = nli.best(probabilities, cuts.neutral_weight)
        return position is not None and value >= cuts.similar

    # El rubro y qué experiencias valen se preguntan con los mismos cortes de los requisitos.
    relevant = [number for number, p in reading.experiences if similar_enough([p])]
    years = years_worked([item["profile"]["experiences"][n] for n in relevant], today)
    same_field = similar_enough(reading.field)
    required_years = REQUIRED_YEARS[item["offer"]["experienceLevel"]]
    result = resolve(item["requirements"], marks, chosen, same_field, years, required_years)
    numbers = [number + 1 for number in relevant]
    return Prediction(marks, chosen, values, years, same_field, numbers, result)


def predict(items, score, cuts, today):
    readings = read(items, score, today)
    return [decide(item, r, cuts, today) for item, r in zip(items, readings, strict=True)]


def calibrate(items, score, today):
    """Busca los dos cortes con parejas ya etiquetadas. Nunca con el examen."""
    return nli.find_cuts([
        (probabilities, mark)
        for item, reading in zip(items, read(items, score, today), strict=True)
        for probabilities, mark in zip(reading.requirements, item["marks"], strict=True)
    ])

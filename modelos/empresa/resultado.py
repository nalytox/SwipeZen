"""De las marcas, los años y el rubro al nivel y la frase que lo explica."""

from dataclasses import dataclass

from comun.niveles import MEETS, MISSING, SIMILAR, Undecided, level_from_marks

# Con más, la frase deja de ser corta.
MAX_NAMED = 2


@dataclass(frozen=True)
class Result:
    level: int | None
    sentence: str
    reason: str | None = None  # por qué no hay nivel


def level_for(required, desirable, same_field, years, required_years):
    """La regla de la empresa: el rubro solo se mira si faltan dos o más obligatorios."""
    return level_from_marks(
        required,
        desirable,
        same_field or required.count(MISSING) < 2,
        years,
        required_years,
    )


def _split(requirements, marks):
    required = [m for r, m in zip(requirements, marks, strict=True) if not r["desirable"]]
    desirable = [m for r, m in zip(requirements, marks, strict=True) if r["desirable"]]
    return required, desirable


def _named(names):
    if len(names) > MAX_NAMED:
        return f"{', '.join(names[:MAX_NAMED])} y {len(names) - MAX_NAMED} más"
    return " y ".join(names)


def _capital(text):
    return text[:1].upper() + text[1:]


def _number(value):
    return f"{value:.1f}".removesuffix(".0").replace(".", ",")


def sentence(requirements, marks, chosen, years, required_years):
    """Primero lo que cumple y después lo parecido o lo que falta, con las palabras del aviso."""
    rows = [
        (requirement["text"].rstrip(". "), mark, evidence)
        for requirement, mark, evidence in zip(requirements, marks, chosen, strict=True)
        if not requirement["desirable"]
    ]
    met = sum(mark == MEETS for _, mark, _ in rows)
    parts = [f"Cumple {met} de {len(rows)}."] if met else []
    similar = [(name, evidence) for name, mark, evidence in rows if mark == SIMILAR]
    for name, evidence in similar[:MAX_NAMED]:
        parts.append(f"{_capital(name)} no, pero {evidence.short.rstrip('. ')}.")
    missing = [name for name, mark, _ in rows if mark == MISSING]
    # Las parecidas que no caben se cuentan con lo que falta.
    missing += [name for name, _ in similar[MAX_NAMED:]]
    if missing:
        parts.append(f"No aparece en el perfil: {_named(missing)}.")
    desirable = _split(requirements, marks)[1]
    if met < len(rows) and desirable and all(mark == MEETS for mark in desirable):
        parts.append("Cumple lo deseable.")
    if years < required_years:
        unit = "año" if required_years == 1 else "años"
        parts.append(
            f"En experiencia tiene {_number(years)} de los {required_years} {unit} que piden."
        )
    return " ".join(parts)


def resolve(requirements, marks, chosen, same_field, years, required_years):
    """Un caso que las reglas todavía no deciden sale sin nivel y con el motivo, sin error."""
    text = sentence(requirements, marks, chosen, years, required_years)
    try:
        level = level_for(*_split(requirements, marks), same_field, years, required_years)
    except Undecided as reason:
        return Result(None, text, str(reason))
    return Result(level, text)

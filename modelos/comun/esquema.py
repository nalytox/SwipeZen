"""Copia única, en Python, de los campos de packages/shared.

Cada campo guarda la expresión de Zod tal cual: tests/test_esquema.py la compara con el
TypeScript y falla si alguien cambia uno de los dos lados.
"""

import re
from datetime import date

ENUMS = {
    "MODALITIES": ["ONSITE", "HYBRID", "REMOTE"],
    "JOB_CATEGORIES": [
        "Administración y finanzas",
        "Agricultura y agroindustria",
        "Atención al cliente",
        "Comercio y ventas",
        "Construcción",
        "Diseño y marketing",
        "Educación",
        "Gastronomía y turismo",
        "Logística y transporte",
        "Operaciones y producción",
        "Salud",
        "Tecnología y datos",
        "Otra",
    ],
    "CONTRACT_TYPES": ["Indefinido", "Plazo fijo", "Por obra o faena", "Honorarios", "Práctica"],
    "WORK_SCHEDULES": ["Completa", "Parcial", "Por turnos", "Fin de semana"],
    "EXPERIENCE_LEVELS": ["Sin experiencia", "1 a 3 años", "3 a 5 años", "Más de 5 años"],
    "EDUCATION_LEVELS": ["Media completa", "Técnicos", "Universitarios"],
    "LANGUAGES": ["Inglés", "Portugués"],
}

ENUM_BY_SCHEMA = {
    "z.enum(MODALITIES)": "MODALITIES",
    "JobCategorySchema": "JOB_CATEGORIES",
    "ContractTypeSchema": "CONTRACT_TYPES",
    "WorkScheduleSchema": "WORK_SCHEDULES",
    "ExperienceLevelSchema": "EXPERIENCE_LEVELS",
    "EducationLevelSchema": "EDUCATION_LEVELS",
    "LanguageSchema": "LANGUAGES",
}

MAX_SKILLS = 20
MAX_SKILL_LENGTH = 40

# Solo las comunas que usan los perfiles y las ofertas inventadas: código, nombre y región.
COMUNAS = {
    "02101": ("Antofagasta", "Antofagasta"),
    "05101": ("Valparaíso", "Valparaíso"),
    "08101": ("Concepción", "Biobío"),
    "10101": ("Puerto Montt", "Los Lagos"),
    "13101": ("Santiago", "Metropolitana"),
    "13201": ("Puente Alto", "Metropolitana"),
}

OFFER_FIELDS = {
    "title": "requiredText(120)",
    "companyName": "optionalText(120)",
    "location": "requiredText(120)",
    "comunaCode": "optional(ComunaCodeSchema)",
    "modality": "z.enum(MODALITIES)",
    "contractType": "ContractTypeSchema",
    "workSchedule": "WorkScheduleSchema",
    "experienceLevel": "ExperienceLevelSchema",
    "educationLevel": "optional(EducationLevelSchema)",
    "language": "optional(LanguageSchema)",
    "isInclusive": "z.boolean().default(false)",
    "category": "JobCategorySchema",
    "salaryMin": "salary",
    "salaryMax": "salary",
    "salaryCurrency": "currency",
    "summary": "requiredText(300)",
    "sectionExperience": "requiredText(3000)",
    "sectionProfile": "requiredText(3000)",
    "sectionResponsibilities": "requiredText(3000)",
    "sectionBenefits": "optionalText(3000)",
}
OFFER_REFINES = ["salaryMax", "salaryCurrency", "comunaCode"]

PROFILE_FIELDS = {
    "firstName": "requiredText(80)",
    "lastName": "requiredText(80)",
    "phone": "EmployerProfileInputSchema.shape.phone",
    "city": "optionalText(100)",
    "region": "optionalText(100)",
    "country": "optionalText(100)",
    "comunaCode": "optional(ComunaCodeSchema)",
    "profession": "optionalText(120)",
    "areaOfInterest": "optional(JobCategorySchema)",
    "skills": "z.array(skill).max(MAX_SKILLS).default([]).transform(withoutRepeated)",
    "bio": "optionalText(2000)",
}

EXPERIENCE_FIELDS = {
    "company": "requiredText(120)",
    "position": "requiredText(120)",
    "startDate": "date",
    "endDate": "optional(date)",
    "description": "optionalText(2000)",
}

EDUCATION_FIELDS = {
    "institution": "requiredText(120)",
    "degree": "requiredText(120)",
    "field": "optionalText(120)",
    "startDate": "date",
    "endDate": "optional(date)",
}
PERIOD_REFINES = ["endDate"]


def js_length(text):
    """Zod cuenta unidades UTF-16, no caracteres."""
    return len(text.encode("utf-16-le", "surrogatepass")) // 2


def _is_date(value):
    try:
        return (
            isinstance(value, str)
            and re.fullmatch(r"\d{4}-\d\d-\d\d", value) is not None
            and date.fromisoformat(value).year >= 1900
        )
    except ValueError:
        return False


def _text_error(value, maximum):
    if not isinstance(value, str) or not value.strip():
        return "falta el texto"
    if js_length(value.strip()) > maximum:
        return f"pasa de {maximum} caracteres"
    if "\0" in value:
        return "tiene un carácter nulo"
    return None


def _skills_error(value):
    if not isinstance(value, list):
        return "no es una lista"
    if len(value) > MAX_SKILLS:
        return f"tiene más de {MAX_SKILLS} habilidades"
    for skill in value:
        error = _text_error(skill, MAX_SKILL_LENGTH)
        if error:
            return f"habilidad: {error}"
        if "," in skill:
            return "una habilidad tiene comas"
    if len({skill.strip().lower() for skill in value}) != len(value):
        return "repite habilidades"
    return None


def _is_optional(expression):
    # Estos tres también pasan por optional() en packages/shared, aunque su nombre no lo diga.
    return expression.startswith("optional") or expression.endswith(("salary", "currency", ".phone"))


def with_nulls(record, fields):
    """Como optional() en packages/shared: un texto vacío en un campo opcional queda en null."""
    if not isinstance(record, dict):
        return record
    return {
        name: None
        if isinstance(value, str) and not value.strip() and _is_optional(fields.get(name, ""))
        else value
        for name, value in record.items()
    }


def _field_error(expression, value):
    inner = re.fullmatch(r"optional\((.+)\)", expression)
    if inner:
        return None if value is None else _field_error(inner[1], value)
    text = re.fullmatch(r"(required|optional)Text\((\d+)\)", expression)
    if text:
        if value is None and text[1] == "optional":
            return None
        return _text_error(value, int(text[2]))
    if expression in ENUM_BY_SCHEMA:
        options = ENUMS[ENUM_BY_SCHEMA[expression]]
        return None if value in options else f"{value!r} no está en la lista"
    if expression == "ComunaCodeSchema":
        return None if value in list(COMUNAS) else f"{value!r} no es una comuna conocida"
    if expression == "date":
        return None if _is_date(value) else "no es una fecha AAAA-MM-DD"
    if expression.startswith("z.boolean"):
        return None if isinstance(value, bool) else "no es verdadero o falso"
    if expression.startswith("z.array(skill)"):
        return _skills_error(value)
    if expression == "salary":
        ok = value is None or (type(value) is int and 0 < value <= 1_000_000_000)
        return None if ok else "no es un sueldo válido"
    if expression == "currency":
        ok = value is None or (isinstance(value, str) and re.fullmatch("[A-Z]{3}", value))
        return None if ok else "no es una moneda"
    if expression.endswith(".phone"):
        return None if value is None else "un perfil inventado no lleva teléfono"
    raise NotImplementedError(f"Falta validar {expression}")


def _errors(value, fields, where):
    if not isinstance(value, dict):
        return [f"{where}: no es un objeto"]
    value = with_nulls(value, fields)
    errors = [f"{where}.{name}: campo desconocido" for name in value if name not in fields]
    for name, expression in fields.items():
        if name not in value:
            errors.append(f"{where}.{name}: falta el campo")
        elif error := _field_error(expression, value[name]):
            errors.append(f"{where}.{name}: {error}")
    return errors


def offer_errors(offer):
    offer = with_nulls(offer, OFFER_FIELDS)
    errors = _errors(offer, OFFER_FIELDS, "oferta")
    if errors:
        return errors
    low, high = offer["salaryMin"], offer["salaryMax"]
    if low and high and low > high:
        errors.append("oferta.salaryMax: es menor que el mínimo")
    if (low or high) and not offer["salaryCurrency"]:
        errors.append("oferta.salaryCurrency: falta la moneda")
    if offer["modality"] != "REMOTE" and not offer["comunaCode"]:
        errors.append("oferta.comunaCode: falta la comuna")
    return errors


def profile_errors(profile):
    """El perfil junta CandidateProfileInput con sus listas experiences y educations."""
    if not isinstance(profile, dict):
        return ["perfil: no es un objeto"]
    lists = {"experiences": EXPERIENCE_FIELDS, "educations": EDUCATION_FIELDS}
    own = {name: value for name, value in profile.items() if name not in lists}
    errors = _errors(own, PROFILE_FIELDS, "perfil")
    for name, fields in lists.items():
        if not isinstance(profile.get(name), list):
            errors.append(f"perfil.{name}: no es una lista")
            continue
        for index, item in enumerate(profile[name]):
            where = f"perfil.{name}[{index}]"
            found = _errors(item, fields, where)
            if not found and item["endDate"] and item["endDate"] < item["startDate"]:
                found = [f"{where}.endDate: termina antes de empezar"]
            errors.extend(found)
    return errors

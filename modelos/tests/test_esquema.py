import re
from pathlib import Path

import pytest

from comun import esquema

SHARED = Path(__file__).resolve().parents[2] / "packages" / "shared" / "src"

# En Colab solo se sube modelos/, sin el resto del repo.
in_repo = pytest.mark.skipif(not SHARED.exists(), reason="packages/shared no está al lado")


def source(path):
    return re.sub(r"//[^\n]*", "", (SHARED / path).read_text(encoding="utf-8"))


def without_messages(expression):
    """Quita los mensajes de error: cambiar su redacción no cambia el esquema."""
    expression = re.sub(r",\s*(['`])(?:(?!\1).)*\1", "", expression)
    return re.sub(r"\s+", "", expression)


def zod_block(text, name):
    start = text.index(f"export const {name} ")
    return text[start : text.index("export type", start)]


def zod_fields(block):
    """Campos del primer z.object({...}) del bloque, cada uno con su expresión."""
    start = block.index("z\n  .object({") if "z\n  .object({" in block else block.index("z.object({")
    start = block.index("{", start) + 1
    depth, end = 1, start
    while depth:
        depth += {"{": 1, "}": -1}.get(block[end], 0)
        end += 1
    parts, depth, current = [], 0, ""
    for character in block[start : end - 1]:
        depth += {"(": 1, "[": 1, "{": 1, ")": -1, "]": -1, "}": -1}.get(character, 0)
        if character == "," and depth == 0:
            parts.append(current)
            current = ""
        else:
            current += character
    parts.append(current)
    fields = {}
    for part in (part.strip() for part in parts):
        if part == "...period":
            fields.update(startDate="date", endDate="optional(date)")
        elif part:
            name, expression = part.split(":", 1)
            fields[name.strip()] = without_messages(expression)
    return fields


@in_repo
@pytest.mark.parametrize("name", esquema.ENUMS)
def test_lists_match_shared(name):
    listed = re.search(rf"{name} = \[(.*?)\] as const", source("common/enums.ts"), re.S)[1]
    assert re.findall(r"'([^']+)'", listed) == esquema.ENUMS[name]


@in_repo
@pytest.mark.parametrize(
    ("path", "name", "fields", "refines"),
    [
        (
            "employer/job-offer.ts",
            "JobOfferInputSchema",
            esquema.OFFER_FIELDS,
            esquema.OFFER_REFINES,
        ),
        ("candidate/profile.ts", "CandidateProfileInputSchema", esquema.PROFILE_FIELDS, []),
        (
            "candidate/profile.ts",
            "ExperienceInputSchema",
            esquema.EXPERIENCE_FIELDS,
            ["END_BEFORE_START"],
        ),
        (
            "candidate/profile.ts",
            "EducationInputSchema",
            esquema.EDUCATION_FIELDS,
            ["END_BEFORE_START"],
        ),
    ],
)
def test_fields_match_shared(path, name, fields, refines):
    block = zod_block(source(path), name)
    assert zod_fields(block) == fields
    assert re.findall(r"path: \['(\w+)'\]|(END_BEFORE_START)", block) == [
        ("", rule) if rule == "END_BEFORE_START" else (rule, "") for rule in refines
    ]


@in_repo
def test_shared_pieces_have_not_moved():
    profile = source("candidate/profile.ts")
    assert f"MAX_SKILLS = {esquema.MAX_SKILLS}\n" in profile
    assert f"const skill = requiredText({esquema.MAX_SKILL_LENGTH})" in profile
    assert "const period = { startDate: date, endDate: optional(date) }" in profile
    comunas = source("common/comunas.ts")
    for code, (city, region) in esquema.COMUNAS.items():
        assert f"['{code}', '{city}'," in comunas
        assert f"'{code[:2]}': '{region}'" in comunas


def test_accepts_a_valid_offer_and_profile(offer, profile):
    assert esquema.offer_errors(offer) == []
    assert esquema.profile_errors(profile) == []


@pytest.mark.parametrize(
    ("change", "where"),
    [
        ({"title": ""}, "oferta.title"),
        ({"title": "x" * 121}, "oferta.title"),
        ({"category": "Inventada"}, "oferta.category"),
        ({"category": ["Salud"]}, "oferta.category"),
        ({"language": "Klingon"}, "oferta.language"),
        ({"isInclusive": "no"}, "oferta.isInclusive"),
        ({"comunaCode": None}, "oferta.comunaCode"),
        ({"comunaCode": "99999"}, "oferta.comunaCode"),
        ({"salaryMin": 5, "salaryMax": 4, "salaryCurrency": "CLP"}, "oferta.salaryMax"),
        ({"salaryMin": 5}, "oferta.salaryCurrency"),
        ({"level": 3}, "oferta.level"),
    ],
)
def test_rejects_an_invalid_offer(offer, change, where):
    errors = esquema.offer_errors({**offer, **change})
    assert len(errors) == 1 and errors[0].startswith(where + ":")


def test_remote_offer_needs_no_comuna(offer):
    assert esquema.offer_errors({**offer, "modality": "REMOTE", "comunaCode": None}) == []


@pytest.mark.parametrize(
    ("change", "where"),
    [
        ({"phone": "+56 9 0000 0000"}, "perfil.phone"),
        ({"skills": ["a,b"]}, "perfil.skills"),
        ({"skills": ["x", "X"]}, "perfil.skills"),
        ({"skills": [str(n) for n in range(21)]}, "perfil.skills"),
        ({"skills": "x"}, "perfil.skills"),
        ({"educations": None}, "perfil.educations"),
        ({"experiences": ["x"]}, "perfil.experiences[0]"),
    ],
)
def test_rejects_an_invalid_profile(profile, change, where):
    errors = esquema.profile_errors({**profile, **change})
    assert len(errors) == 1 and errors[0].startswith(where + ":")


@pytest.mark.parametrize(
    "change",
    [{"startDate": "2020-02-30"}, {"startDate": "0202-01-01"}, {"endDate": "2000-01-01"}],
)
def test_rejects_wrong_dates(profile, change):
    broken = {**profile["experiences"][0], **change}
    assert len(esquema.profile_errors({**profile, "experiences": [broken]})) == 1


def test_counts_length_like_javascript():
    assert esquema.js_length("a😀") == 3


def test_empty_optional_text_counts_as_null_like_in_shared(offer, profile):
    empty = {**offer, "companyName": "", "language": " ", "salaryCurrency": "", "salaryMin": ""}
    assert esquema.offer_errors(empty) == []
    assert esquema.profile_errors({**profile, "bio": "", "phone": ""}) == []
    assert esquema.offer_errors({**offer, "comunaCode": ""}) == [
        "oferta.comunaCode: falta la comuna"
    ]

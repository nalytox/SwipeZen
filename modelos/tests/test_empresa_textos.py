from datetime import date

import pytest

from empresa import textos
from comun.inventar import TODAY as DAY


def test_evidences_cover_the_profile_without_personal_data(profile):
    profile.update(bio="tok-bio", city="tok-ciudad", comunaCode="13101")
    profile["educations"] = [
        {"institution": "tok-liceo", "degree": "tok-titulo", "field": "tok-campo",
         "startDate": "2010-03-01", "endDate": "2014-12-01"}
    ]
    found = textos.evidences(profile, date.fromisoformat(DAY))
    assert [e.kind for e in found] == ["profesion", "habilidad", "experiencia", "estudio"]
    assert "36 meses" in found[2].text and "tok-a" in found[2].text
    assert "terminados" in found[3].text and "tok-campo" in found[3].text
    everything = " ".join(e.text + e.short for e in found)
    for private in ("tok-nombre", "tok-apellido", "tok-bio", "tok-ciudad", "tok-liceo", "2014"):
        assert private not in everything


def test_languages_arrive_as_skills_and_repeated_evidence_is_dropped(profile):
    profile.update(profession=None, skills=["Inglés avanzado", "Inglés avanzado"], experiences=[])
    (only,) = textos.evidences(profile, date.fromisoformat(DAY))
    assert only.short == "sabe Inglés avanzado"


def test_each_experience_evidence_points_to_its_experience(profile):
    found = textos.evidences(profile, date.fromisoformat(DAY))
    assert [e.index for e in found if e.kind == "experiencia"] == [0]


@pytest.mark.parametrize(
    ("requirement", "expected"),
    [
        ("React", "Esta persona sabe React."),
        ("Docker", "Esta persona sabe Docker."),
        ("Licencia clase B.", "Esta persona tiene licencia clase B."),
        ("Experiencia en ventas", "Esta persona tiene experiencia en ventas."),
        ("Manejar grúa horquilla", "Esta persona sabe manejar grúa horquilla."),
        ("Inglés intermedio", "Esta persona sabe inglés intermedio."),
        ("Ser ordenado", "Esta persona es ordenado."),
    ],
)
def test_a_requirement_becomes_a_claim(requirement, expected):
    assert textos.claim(requirement) == expected

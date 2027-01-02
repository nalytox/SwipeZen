import pytest

from empresa import resultado
from empresa.textos import Evidence

REQUIREMENTS = [
    {"text": "JavaScript", "desirable": False},
    {"text": "Git", "desirable": False},
    {"text": "SQL", "desirable": False},
    {"text": "React", "desirable": False},
]
VUE = Evidence("habilidad", "Tiene la habilidad: Vue.", "sabe Vue", "Vue")


def resolve(marks, requirements=REQUIREMENTS, same_field=True, years=3.0, required_years=3):
    chosen = [VUE if mark == "parecido" else None for mark in marks]
    return resultado.resolve(requirements, marks, chosen, same_field, years, required_years)


def test_meeting_everything_is_3_even_from_another_field():
    result = resolve(["cumple"] * 4, same_field=False)
    assert (result.level, result.sentence) == (3, "Cumple 4 de 4.")


def test_the_sentence_says_what_is_similar():
    result = resolve(["cumple", "cumple", "cumple", "parecido"])
    assert (result.level, result.sentence) == (2, "Cumple 3 de 4. React no, pero sabe Vue.")


@pytest.mark.parametrize(
    ("marks", "same_field", "level"),
    [
        (["cumple", "cumple", "cumple", "no"], False, 2),
        (["cumple", "cumple", "no", "no"], True, 1),
        (["cumple", "cumple", "no", "no"], False, 0),
    ],
)
def test_the_field_only_matters_with_two_or_more_missing(marks, same_field, level):
    assert resolve(marks, same_field=same_field).level == level


def test_an_undecided_case_returns_the_reason_instead_of_failing():
    result = resolve(["cumple"] * 4, years=0.0)
    assert result.level is None and "0.0 años" in result.reason
    assert result.sentence == "Cumple 4 de 4. En experiencia tiene 0 de los 3 años que piden."


def test_the_sentence_never_sounds_like_a_rejection():
    result = resolve(["no"] * 4, same_field=False, years=2.5)
    assert result.sentence == (
        "No aparece en el perfil: JavaScript, Git y 2 más. "
        "En experiencia tiene 2,5 de los 3 años que piden."
    )


def test_desirable_requirements_can_explain_a_3():
    requirements = [*REQUIREMENTS[:2], {"text": "Docker", "desirable": True}]
    result = resultado.resolve(requirements, ["cumple", "parecido", "cumple"], [None, VUE, None], True, 3.0, 3)
    assert result.level == 3
    assert result.sentence == "Cumple 1 de 2. Git no, pero sabe Vue. Cumple lo deseable."

from datetime import date
from pathlib import Path

import pytest

from comun.niveles import (
    MEETS,
    MISSING,
    RULES,
    SIMILAR,
    Undecided,
    employer_level,
    level_from_marks,
    years_worked,
)

AFINIDAD = Path(__file__).resolve().parents[2] / "docs" / "AFINIDAD.md"
TODAY = date(2026, 12, 1)


@pytest.mark.skipif(not AFINIDAD.exists(), reason="docs/ no está al lado")
def test_rules_are_the_ones_in_the_document():
    for rule in RULES:
        assert f"\n- {rule}\n" in AFINIDAD.read_text(encoding="utf-8")


@pytest.mark.parametrize(
    ("required", "desirable", "same_field", "years", "required_years", "level"),
    [
        ([MEETS, MEETS], [], True, 3, 3, 3),
        ([MEETS], [MISSING], True, 3, 3, 3),
        ([MEETS], [], True, 2, 3, 2),
        ([MEETS], [MEETS], True, 2, 3, 2),
        ([MEETS, SIMILAR], [], True, 3, 3, 2),
        ([SIMILAR, SIMILAR, SIMILAR], [], True, 0, 0, 2),
        ([MEETS, SIMILAR], [MEETS], True, 3, 3, 3),
        ([MEETS, SIMILAR], [MEETS, SIMILAR], True, 3, 3, 2),
        ([MEETS, MISSING], [], True, 3, 3, 2),
        ([MEETS, MISSING], [MISSING], True, 3, 3, 2),
        ([MEETS, MISSING], [MEETS], True, 2, 3, 2),
        ([MISSING, MISSING], [], True, 9, 3, 1),
        ([MISSING, MISSING], [MEETS], True, 0, 5, 1),
        # Aquí chocan dos reglas de D-031. El 1 es provisorio: está en "Por decidir" del README.
        ([MISSING, MISSING], [MEETS], True, 3, 3, 1),
        ([MEETS], [], True, 4, 5, 2),
        ([MEETS], [MEETS], False, 9, 0, 0),
    ],
)
def test_level(required, desirable, same_field, years, required_years, level):
    assert level_from_marks(required, desirable, same_field, years, required_years) == level


@pytest.mark.parametrize(
    ("required", "desirable", "years", "required_years"),
    [([MEETS, MISSING], [MEETS], 3, 3), ([MEETS], [], 1, 5), ([MEETS], [], 0, 1), ([MEETS], [], 3.4, 5)],
)
def test_open_cases_are_not_guessed(required, desirable, years, required_years):
    with pytest.raises(Undecided):
        level_from_marks(required, desirable, True, years, required_years)


@pytest.mark.parametrize("required", [[], ["quizás"]])
def test_rejects_unknown_marks(required):
    with pytest.raises(ValueError):
        level_from_marks(required, [], True, 0, 0)


@pytest.mark.parametrize(
    ("required", "desirable", "same_field", "level"),
    [
        ([MEETS, MEETS], [], False, 3),
        ([MEETS, SIMILAR], [], False, 2),
        ([MEETS, MISSING], [], False, 2),
        ([MISSING, MISSING], [], False, 0),
        ([MISSING, MISSING], [], True, 1),
        ([MEETS, MEETS], [], True, 3),
    ],
)
def test_the_employer_only_looks_at_the_field_with_two_or_more_missing(
    required, desirable, same_field, level
):
    assert employer_level(required, desirable, same_field, 3, 3) == level


def test_the_employer_keeps_the_open_cases():
    with pytest.raises(Undecided):
        employer_level([MEETS], [], False, 0, 3)


def period(start, end):
    return {"startDate": start, "endDate": end}


def test_years_count_overlaps_once_and_open_jobs_until_today():
    assert years_worked([], TODAY) == 0
    assert years_worked([period("2020-01-01", "2022-12-31")], TODAY) == 3
    both = [period("2020-01-01", "2021-12-31"), period("2021-01-01", "2022-12-31")]
    assert years_worked(both, TODAY) == 3
    assert years_worked([period("2024-12-01", None)], TODAY) == 2
    assert years_worked([period("2030-01-01", None)], TODAY) == 0

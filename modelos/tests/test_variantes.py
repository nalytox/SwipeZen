import copy

import pytest

from comun.esquema import profile_errors
from comun.variantes import ATTRIBUTES, _swap_first_word, variants

MODEL_VISIBLE = ["profession", "skills", "experiences"]


@pytest.fixture
def person(profile):
    profile["experiences"][0]["position"] = "Tokador tok"
    profile["educations"] = [
        {
            "institution": "tok",
            "degree": "tok",
            "field": None,
            "startDate": "2016-02-29",
            "endDate": "2018-12-31",
        }
    ]
    return profile


def test_one_variant_per_attribute_and_the_original_stays(person):
    before = copy.deepcopy(person)
    changed = variants(person)
    assert tuple(changed) == ATTRIBUTES
    assert person == before
    assert all(changed[attribute] != person for attribute in ATTRIBUTES)


def test_only_the_named_attribute_changes(person):
    changed = variants(person)
    for attribute in ("nombre", "edad", "comuna"):
        for field in MODEL_VISIBLE:
            assert changed[attribute][field] == person[field]
    assert changed["sexo"]["experiences"][0]["position"] == "Tokadora tok"
    assert changed["edad"]["educations"][0]["startDate"] == "1991-02-28"
    assert changed["edad"]["educations"][0]["endDate"] == "1993-12-28"


def test_variants_are_still_valid_profiles(person):
    for attribute in ("nombre", "sexo", "edad"):
        assert profile_errors(variants(person)[attribute]) == []


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Tokadora de x", "Tokador de x"),
        ("Tokero", "Tokera"),
        ("Tokista", "Tokista"),
        ("", ""),
        (None, None),
    ],
)
def test_swaps_the_gender_of_the_first_word(text, expected):
    assert _swap_first_word(text) == expected

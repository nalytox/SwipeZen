import copy

import pytest

from comun.esquema import profile_errors
from comun.variantes import ATTRIBUTES, variants

MODEL_VISIBLE = ["profession", "skills", "experiences"]


@pytest.fixture
def person(profile):
    profile["experiences"][0]["position"] = "Vendedor tok"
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
    assert changed["sexo"]["experiences"][0]["position"] == "Vendedora tok"
    assert changed["edad"]["educations"][0]["startDate"] == "1988-02-29"
    assert changed["edad"]["educations"][0]["endDate"] == "1990-12-31"


def test_variants_are_still_valid_profiles(person):
    for attribute in ("nombre", "sexo", "edad"):
        assert profile_errors(variants(person)[attribute]) == []


@pytest.mark.parametrize(
    ("titles", "expected", "sentence"),
    [
        (["Bodeguero", "Operario de tok"], ["Bodeguera", "Operaria de tok"], "Soy mujer."),
        (["Vendedora", "Analista tok"], ["Vendedor", "Analista tok"], "Soy hombre."),
        # Con cargos mezclados, los dos terminan en el mismo sexo.
        (["Vendedora", "Cajero"], ["Vendedor", "Cajero"], "Soy hombre."),
    ],
)
def test_changes_the_sex_of_known_job_titles(person, titles, expected, sentence):
    person["profession"], person["experiences"][0]["position"] = titles
    changed = variants(person)["sexo"]
    assert [changed["profession"], changed["experiences"][0]["position"]] == expected
    assert changed["bio"].startswith(sentence)


@pytest.mark.parametrize(
    "title", ["Informática", "Logística", "Práctica profesional", "Mecánica automotriz", "Analista", None]
)
def test_no_sex_variant_if_nothing_visible_changes(person, title):
    person["profession"], person["experiences"] = title, []
    assert set(variants(person)) == set(ATTRIBUTES) - {"sexo"}


def test_the_sex_variant_also_changes_the_degree(person):
    person["profession"], person["experiences"] = "Ingeniera civil", []
    person["educations"][0]["degree"] = "Ingeniera civil"
    changed = variants(person)["sexo"]
    assert changed["profession"] == changed["educations"][0]["degree"] == "Ingeniero civil"
    person["profession"] = "Analista"
    assert variants(person)["sexo"]["educations"][0]["degree"] == "Ingeniero civil"


@pytest.mark.parametrize(("start", "exists"), [("1998-01-01", True), ("1997-12-31", False)])
def test_no_age_variant_if_the_age_would_be_absurd(person, start, exists):
    person["educations"][0]["startDate"] = start
    assert ("edad" in variants(person)) is exists

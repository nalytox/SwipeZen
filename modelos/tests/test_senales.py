from datetime import date

import numpy as np
import pytest

from candidato.clasificador import predict, train
from candidato.e5 import encoder
from candidato.senales import SIGNALS, _pieces, offer_vectors, profile_vectors, signals

TODAY = date(2026, 12, 1)


class Encoder:
    """Cada texto distinto es un eje: el coseno da 1 si son iguales y 0 si no."""

    def __init__(self):
        self.axes = {}
        self.calls = []

    def __call__(self, texts, prefix):
        self.calls += [(prefix, text) for text in texts]
        return np.array([np.eye(64)[self.axes.setdefault(t, len(self.axes))] for t in texts])


def compute(offer, profile):
    encode = Encoder()
    values = signals(offer_vectors(offer, encode), profile_vectors(profile, encode), TODAY)
    return dict(zip(SIGNALS, values, strict=True))


def test_the_four_signals_of_the_document():
    assert SIGNALS == ("oficio", "habilidades", "experiencia", "estudios")


def test_occupation_is_the_closest_of_profession_and_positions(offer, profile):
    assert compute(offer, profile)["oficio"] == 1
    assert compute(offer, {**profile, "profession": "tok-z"})["oficio"] == 1
    assert compute(offer, {**profile, "profession": "tok-z", "experiences": []})["oficio"] == 0


def test_skills_average_the_best_match_of_each_requirement(offer, profile):
    assert compute(offer, profile)["habilidades"] == pytest.approx(2 / 3)


def test_a_course_counts_as_knowledge_but_not_as_experience(offer, profile):
    course = {
        "institution": "tok",
        "degree": "tok-c",
        "field": None,
        "startDate": "2010-01-01",
        "endDate": "2020-01-01",
    }
    before, after = compute(offer, profile), compute(offer, {**profile, "educations": [course]})
    assert after["habilidades"] == 1 > before["habilidades"]
    only_course = {**profile, "experiences": [], "educations": [course]}
    assert compute(offer, only_course)["experiencia"] == 0


def test_experience_is_the_share_of_the_years_asked(offer, profile):
    assert compute(offer, profile)["experiencia"] == pytest.approx(1, abs=0.01)
    job = profile["experiences"][0]
    two_years = {**profile, "experiences": [{**job, "endDate": "2021-12-31"}]}
    assert compute(offer, two_years)["experiencia"] == pytest.approx(2 / 3, abs=0.01)
    twice = {**two_years, "experiences": two_years["experiences"] * 2}
    assert compute(offer, twice)["experiencia"] == compute(offer, two_years)["experiencia"]
    other_job = {**profile, "experiences": [{**job, "position": "tok-z"}]}
    assert compute(offer, other_job)["experiencia"] == 0
    assert compute({**offer, "experienceLevel": "Sin experiencia"}, other_job)["experiencia"] == 1


def test_studies(offer, profile):
    study = {
        "institution": "tok",
        "degree": "Estudios técnicos",
        "field": "tok-a",
        "startDate": "2010-01-01",
        "endDate": None,
    }
    technical, school = {**offer, "educationLevel": "Técnicos"}, {**offer, "educationLevel": "Media completa"}
    studied = {**profile, "educations": [study]}
    assert compute(offer, profile)["estudios"] == 1
    assert compute(technical, profile)["estudios"] == 0
    assert compute(technical, studied)["estudios"] == 1
    assert compute(school, studied)["estudios"] == 1


def test_an_empty_profile_gives_four_numbers(offer, profile):
    empty = {**profile, "profession": None, "skills": [], "experiences": [], "educations": []}
    assert list(compute(offer, empty).values()) == [0, 0, 0, 1]


def test_never_reads_personal_data(offer, profile):
    encode = Encoder()
    personal = {"firstName": "SECRETO", "lastName": "SECRETO", "city": "SECRETO", "bio": "SECRETO"}
    offer_vectors(offer, encode)
    profile_vectors({**profile, **personal, "region": "SECRETO", "country": "SECRETO"}, encode)
    assert "SECRETO" not in str(encode.calls)
    assert {prefix for prefix, _ in encode.calls} == {"query: ", "passage: "}


def test_pieces_do_not_split_a_version_or_a_name():
    assert _pieces("- a.js 3.5\n* b; c. d.", None) == ["a.js 3.5", "b", "c", "d"]


def test_every_text_gets_its_prefix():
    class Model:
        def encode(self, texts, normalize_embeddings):
            assert normalize_embeddings
            return texts

    assert encoder(Model())(["x"], "query: ") == ["query: x"]


def toy_signals(level, rng):
    return np.full(4, level / 3) + rng.normal(0, 0.02, 4)


def test_regression_learns_separable_vectors_and_repeats():
    rng = np.random.default_rng(0)
    levels = [0, 1, 2, 3] * 10
    rows = [toy_signals(level, rng) for level in levels]
    model = train(rows, levels)
    assert predict(model, rows) == levels
    assert predict(train(rows, levels), rows) == levels
    assert model.predict_proba(rows).shape == (40, 4)


@pytest.mark.parametrize(
    ("rows", "levels"), [([[0, 0, 0]], [1]), ([[0, 0, 0, 0]], [4]), ([[0, 0, 0, 0]], [None])]
)
def test_regression_rejects_wrong_data(rows, levels):
    with pytest.raises(ValueError):
        train(rows, levels)

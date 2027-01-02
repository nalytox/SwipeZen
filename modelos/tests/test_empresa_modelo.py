from datetime import date

from comun.inventar import TODAY as DAY
from empresa import modelo
from empresa.nli import Cuts

CUTS = Cuts(similar=0.3, meets=0.7)


def word_score(pairs):
    """Confirma solo si la premisa contiene la última palabra de la afirmación."""
    return [
        (0.9, 0.05, 0.05) if claim.rstrip(".").split()[-1] in premise else (0.05, 0.05, 0.9)
        for premise, claim in pairs
    ]


def make_item(offer, profile, *texts):
    return {
        "id": "p__o",
        "offer": offer,
        "profile": profile,
        "requirements": [{"text": text, "desirable": False} for text in texts],
    }


def test_marks_evidence_years_and_field(offer, profile):
    (found,) = modelo.predict([make_item(offer, profile, "tok-b", "tok-z")], word_score, CUTS, date.fromisoformat(DAY))
    assert found.marks == ["cumple", "no"]
    assert found.chosen[0].short == "sabe tok-b"
    assert (found.years, found.same_field, found.result.level) == (3.0, True, 2)
    assert found.relevant == [1]


def test_unrelated_experience_does_not_count_as_years(offer, profile):
    offer["title"] = "tok-otro"
    (found,) = modelo.predict([make_item(offer, profile, "tok-b")], word_score, CUTS, date.fromisoformat(DAY))
    assert (found.years, found.same_field, found.result.level) == (0.0, False, None)


def test_an_empty_profile_meets_nothing(offer, profile):
    profile.update(profession=None, skills=[], experiences=[])
    (found,) = modelo.predict([make_item(offer, profile, "tok-b")], word_score, CUTS, date.fromisoformat(DAY))
    assert (found.marks, found.chosen, found.years) == (["no"], [None], 0.0)


def test_calibration_uses_the_labeled_marks(offer, profile):
    item = {**make_item(offer, profile, "tok-b", "tok-z"), "marks": ["cumple", "no"]}
    cuts = modelo.calibrate([item], word_score, date.fromisoformat(DAY))
    (found,) = modelo.predict([item], word_score, cuts, date.fromisoformat(DAY))
    assert found.marks == item["marks"]

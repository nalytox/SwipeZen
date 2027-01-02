from datetime import date

import pytest

from comun.inventar import TODAY as DAY
from empresa import entrenar, textos


def test_the_quoted_evidence_is_matched_by_its_words(profile):
    profile["skills"] = ["Vue", "SQL"]
    found = textos.evidences(profile, date.fromisoformat(DAY))
    assert found[entrenar.match_evidence(found, "Habilidades: vue")].short == "sabe Vue"
    assert entrenar.match_evidence(found, "") is None
    assert entrenar.match_evidence(found, "nada que ver") is None


def test_examples_use_the_quoted_evidence_or_the_hardest_one(offer, profile):
    profile["skills"] = ["Vue", "SQL"]
    item = {
        "offer": offer, "profile": profile, "marks": ["parecido", "no"],
        "quoted": ["vue", ""],
        "requirements": [{"text": "React", "desirable": False}, {"text": "Excel", "desirable": False}],
    }

    def score(pairs):
        return [(0.8 if "SQL" in premise else 0.1, 0.1, 0.1) for premise, _ in pairs]

    first, second = entrenar.examples([item], score, date.fromisoformat(DAY))
    assert "Vue" in first[0] and first[1:] == ("Esta persona sabe React.", "parecido")
    assert "SQL" in second[0] and second[2] == "no"


def test_a_profile_without_evidence_gives_no_examples(offer, profile):
    profile.update(profession=None, skills=[], experiences=[])
    item = {"offer": offer, "profile": profile, "marks": ["no"], "quoted": [""],
            "requirements": [{"text": "tok", "desirable": False}]}
    assert entrenar.examples([item], lambda pairs: [], date.fromisoformat(DAY)) == []


def test_rare_marks_weigh_more():
    weights = entrenar.class_weights(["cumple"] * 2 + ["parecido"] + ["no"] * 7)
    assert weights == pytest.approx([10 / 6, 10 / 3, 10 / 21])
    with pytest.raises(ValueError, match="parecido"):
        entrenar.class_weights(["cumple", "no"])


def test_training_resumes_from_the_last_complete_checkpoint(tmp_path):
    assert entrenar.last_checkpoint(tmp_path / "no-existe") is None
    for step, complete in ((50, True), (100, True), (900, False)):
        folder = tmp_path / f"checkpoint-{step}"
        folder.mkdir()
        if complete:
            (folder / "trainer_state.json").write_text("{}")
    assert entrenar.last_checkpoint(tmp_path) == str(tmp_path / "checkpoint-100")


def test_examples_are_saved_once(tmp_path):
    path = tmp_path / "ejemplos.jsonl"
    first = entrenar.cached_examples(path, lambda: [("a", "b", "no")])
    assert entrenar.cached_examples(path, lambda: pytest.fail("no se rehacen")) == first == [("a", "b", "no")]

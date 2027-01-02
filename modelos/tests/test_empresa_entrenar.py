from datetime import date

import pytest

from comun.inventar import TODAY as DAY
from empresa import entrenar, textos


def test_the_candidates_share_words_with_the_quote(profile):
    profile["skills"] = ["Vue", "SQL", "UX"]
    found = textos.evidences(profile, date.fromisoformat(DAY))
    every = list(range(len(found)))
    assert [found[n].short for n in entrenar.candidates(found, "Habilidades: vue, SQL")] == [
        "sabe Vue", "sabe SQL",
    ]
    assert [found[n].short for n in entrenar.candidates(found, "UX")] == ["sabe UX"]
    assert entrenar.candidates(found, "") == every
    assert entrenar.candidates(found, "nada que ver de la") == every


def requirement_item(offer, profile, quoted, *texts):
    return {
        "offer": offer, "profile": profile, "marks": ["cumple"] * len(texts), "quoted": [quoted] * len(texts),
        "requirements": [{"text": text, "desirable": False} for text in texts],
    }


def test_among_several_quoted_evidences_the_model_picks_one(offer, profile):
    profile.update(profession=None, experiences=[], skills=["Alfa", "Bravo", "Delta", "Eco"])
    item = requirement_item(offer, profile, "Habilidades: Alfa, Bravo, Delta", "Delta", "Bravo")
    calls = []

    def score(pairs):
        calls.append(pairs)
        # Confirma cuando la premisa nombra lo que pide la afirmación. Eco gana a todo, pero no se citó.
        return [
            (1.0 if "Eco" in premise else 0.9 if premise.split(": ")[1][:-1] in claim else 0.1, 0.0, 0.0)
            for premise, claim in pairs
        ]

    rows = entrenar.examples([item], score, date.fromisoformat(DAY))
    assert [premise for premise, _, _ in rows] == [
        "Tiene la habilidad: Delta.", "Tiene la habilidad: Bravo.",
    ]
    # Todos los pares van juntos.
    assert len(calls) == 1 and len(calls[0]) == 6


def test_a_single_candidate_needs_no_score(offer, profile):
    profile["skills"] = ["Zeta"]
    item = requirement_item(offer, profile, "zeta", "tok")
    rows = entrenar.examples([item], lambda pairs: pytest.fail("no hace falta"), date.fromisoformat(DAY))
    assert rows == [("Tiene la habilidad: Zeta.", "Esta persona sabe tok.", "cumple")]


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

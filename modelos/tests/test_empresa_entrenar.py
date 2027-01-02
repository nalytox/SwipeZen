from datetime import date

import pytest

from comun import guardado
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


def labeled(**changes):
    return {"profile": {"skills": ["a"]}, "requirements": [{"text": "b"}], "marks": ["no"],
            "quoted": [""], **changes}


def test_examples_are_saved_once(tmp_path, monkeypatch):
    path = tmp_path / "ejemplos.jsonl"
    monkeypatch.setattr(guardado, "append", lambda *_: pytest.fail("se escriben de una vez"))
    first = entrenar.cached_examples(path, [labeled()], lambda: [("a", "b", "no")])
    again = entrenar.cached_examples(path, [labeled()], lambda: pytest.fail("no se rehacen"))
    assert again == first == [("a", "b", "no")]
    assert list(guardado.read(path)[0]) == ["huella"]
    assert [p.name for p in tmp_path.iterdir()] == ["ejemplos.jsonl"]


def assert_says_what_to_delete(error, folder):
    for name in ("puntos", "ejemplos_entrenamiento.jsonl", "ejemplos_validacion.jsonl"):
        assert str(folder / name) in str(error.value)


@pytest.mark.parametrize("changes", [
    {"profile": {"skills": ["z"]}},
    {"requirements": [{"text": "z"}]},
    {"marks": ["cumple"]},
    {"quoted": ["z"]},
])
def test_examples_of_other_labels_are_not_reused(tmp_path, changes):
    path = tmp_path / "ejemplos_entrenamiento.jsonl"
    entrenar.cached_examples(path, [labeled()], lambda: [("a", "b", "no")])
    before = path.read_bytes()
    with pytest.raises(ValueError) as error:
        entrenar.cached_examples(path, [labeled(**changes)], lambda: pytest.fail("no se rehacen"))
    assert_says_what_to_delete(error, tmp_path)
    assert path.read_bytes() == before


def test_examples_without_fingerprint_are_not_reused(tmp_path):
    path = tmp_path / "ejemplos_validacion.jsonl"
    guardado.append(path, {"premise": "a", "claim": "b", "mark": "no"})
    with pytest.raises(ValueError) as error:
        entrenar.cached_examples(path, [labeled()], lambda: pytest.fail("no se rehacen"))
    assert_says_what_to_delete(error, tmp_path)


def test_checkpoints_of_other_examples_stop_the_training(tmp_path):
    entrenar.check_points(tmp_path, [("a", "b", "no")], [])
    saved = (tmp_path / "puntos" / "huella.txt").read_text()
    entrenar.check_points(tmp_path, [("a", "b", "no")], [])
    with pytest.raises(ValueError) as error:
        entrenar.train([("z", "b", "no")], [], tmp_path)
    assert_says_what_to_delete(error, tmp_path)
    assert (tmp_path / "puntos" / "huella.txt").read_text() == saved


def test_a_checkpoint_without_fingerprint_stops_the_training(tmp_path):
    (tmp_path / "puntos" / "checkpoint-5").mkdir(parents=True)
    with pytest.raises(ValueError) as error:
        entrenar.train([("a", "b", "no")], [], tmp_path)
    assert_says_what_to_delete(error, tmp_path)
    assert (tmp_path / "puntos" / "checkpoint-5").exists()
    assert not (tmp_path / "puntos" / "huella.txt").exists()

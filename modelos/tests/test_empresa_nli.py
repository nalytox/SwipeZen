import pytest

from empresa import nli


def test_label_order_is_read_from_the_config():
    assert nli.label_order({0: "entailment", 1: "neutral", 2: "contradiction"}) == [0, 1, 2]
    assert nli.label_order({"0": "Contradiction", "1": "Entailment", "2": "Neutral"}) == [1, 2, 0]
    with pytest.raises(ValueError, match="LABEL_0"):
        nli.label_order({0: "LABEL_0", 1: "LABEL_1", 2: "LABEL_2"})


def test_the_requirement_keeps_its_best_evidence():
    probabilities = [(0.1, 0.8, 0.1), (0.6, 0.1, 0.3), (0.2, 0.0, 0.8)]
    assert nli.best(probabilities, 0.0) == (1, 0.6)
    assert nli.best(probabilities, 0.5) == (1, pytest.approx(0.65))
    assert nli.best([], 0.0) == (None, 0.0)


def test_two_cuts_make_the_mark():
    cuts = nli.Cuts(similar=0.3, meets=0.7)
    assert [nli.mark_for(value, cuts) for value in (0.7, 0.3, 0.29)] == ["cumple", "parecido", "no"]


def test_the_cuts_that_separate_the_marks_are_found():
    examples = [
        ([(0.9, 0.05, 0.05)], "cumple"),
        ([(0.8, 0.1, 0.1)], "cumple"),
        ([(0.4, 0.3, 0.3)], "parecido"),
        ([(0.05, 0.1, 0.85)], "no"),
        ([], "no"),
    ]
    cuts = nli.find_cuts(examples)
    marks = [nli.mark_for(nli.best(p, cuts.neutral_weight)[1], cuts) for p, _ in examples]
    assert marks == [mark for _, mark in examples]


def test_a_trained_model_can_say_similar_with_the_neutral_label():
    examples = [
        ([(0.98, 0.01, 0.01)], "cumple"),
        ([(0.01, 0.98, 0.01)], "parecido"),
        ([(0.01, 0.01, 0.98)], "no"),
    ]
    cuts = nli.find_cuts(examples)
    assert cuts.neutral_weight > 0
    assert nli.mark_for(nli.best(examples[1][0], cuts.neutral_weight)[1], cuts) == "parecido"


def test_cuts_need_examples():
    with pytest.raises(ValueError):
        nli.find_cuts([])


def test_the_cuts_are_saved_for_later(tmp_path):
    cuts = nli.Cuts(0.2, 0.8, 0.5)
    nli.save_cuts(cuts, tmp_path / "carpeta" / "cortes.json")
    assert nli.load_cuts(tmp_path / "carpeta" / "cortes.json") == cuts


def test_a_tie_takes_the_strictest_cut_for_meets():
    examples = [([(0.9, 0.0, 0.1)], "cumple"), ([(0.1, 0.0, 0.9)], "no")]
    assert nli.find_cuts(examples).meets == pytest.approx(0.9)

from datetime import date

import pytest

from comun.inventar import TODAY as DAY
from empresa import medir_requisitos as medir
from empresa import modelo
from empresa.nli import Cuts


def row(real, predicted, n=0):
    return {"pair": f"p{n}", "requirement": "tok", "real": real, "predicted": predicted,
            "evidence": None, "quoted": ""}


ROWS = [row("cumple", "cumple"), row("parecido", "cumple", 1), row("no", "cumple", 2),
        row("no", "no", 3), row("cumple", "no", 4)]


def test_confusion_precision_recall_and_false_meets():
    result = medir.measure(ROWS, [(2, 2), (3, 3), (1, 3), (3, 2), (None, 2)])
    assert result["confusion"]["no"] == {"cumple": 1, "parecido": 0, "no": 1}
    assert result["precision"]["cumple"]["part"] == 1 and result["precision"]["cumple"]["whole"] == 3
    assert result["recall"]["cumple"]["value"] == 0.5
    assert (result["false_meets"]["part"], result["false_meets"]["whole"]) == (2, 3)
    assert result["precision"]["parecido"]["value"] is None
    assert (result["level_precision"][3]["part"], result["level_precision"][3]["whole"]) == (1, 2)
    assert (result["level_precision"][2]["part"], result["level_precision"][2]["whole"]) == (3, 4)
    assert result["without_level"] == 1
    text = medir.report(result)
    assert "Cumple falsos: 67% (2 de 3)" in text and "sin datos" in text
    # F1: cumple 2/5, parecido 0 y no 2/4.
    assert result["f1_macro"] == pytest.approx(0.3)
    assert "F1 macro por requisito: 0,300" in text


def test_errors_are_grouped_and_false_meets_go_first():
    grouped = medir.errors(ROWS)
    assert list(grouped)[0] == "dijo cumple y era no"
    assert sum(map(len, grouped.values())) == 3
    assert sum(map(len, medir.sample_errors(grouped, 2, seed=1).values())) == 2
    assert sum(map(len, medir.sample_errors(grouped, 30, seed=1).values())) == 3
    assert "era parecido" in medir.show_errors(medir.sample_errors(grouped, 30, seed=1))


def test_predictions_are_compared_with_the_labels(offer, profile):
    item = {"id": "p__o", "offer": offer, "profile": profile, "marks": ["cumple"], "quoted": ["x"],
            "requirements": [{"text": "tok-b", "desirable": False}], "years": 3.0, "same_field": True,
            "relevant": [1]}
    found = modelo.predict([item], lambda pairs: [(0.9, 0.05, 0.05)] * len(pairs), Cuts(0.3, 0.7), date.fromisoformat(DAY))
    rows, levels, extra = medir.compare([item], found)
    assert rows[0]["real"] == rows[0]["predicted"] == "cumple"
    assert levels == [(3, 3)]
    assert extra["same_field"] == (1, 1) and extra["years"] == (1, 1)
    # (las que acertó, las que dijo, las que había)
    assert extra["experiences"] == (1, 1, 1)
    missed = medir.compare([{**item, "relevant": []}], found)[2]["experiences"]
    assert missed == (0, 1, 0)
    text, _ = medir.full_report([item], found)
    assert "Experiencias que cuentan: precisión 100% (1 de 1), cobertura 100% (1 de 1)" in text


class Found:
    """Lo único que `versus` mira de una predicción."""

    def __init__(self, *marks):
        self.marks = list(marks)


REAL = ["cumple", "parecido", "no", "no"]


def offers(count, pairs_each=3):
    return [
        {"offer_id": f"o{n}", "marks": REAL} for n in range(count) for _ in range(pairs_each)
    ]


def everyone(items, *marks):
    return [Found(*marks) for _ in items]


def last_line(result):
    return medir.verdict(result).split("\n")[-1]


def test_a_model_that_is_clearly_better_wins():
    items = offers(20)
    result = medir.versus(items, everyone(items, "no", "no", "no", "no"), everyone(items, *REAL), seed=1)
    assert result["difference"] == pytest.approx(1 - 2 / 9)
    assert result["low"] > 0
    assert last_line(result).startswith("Le gana")


def test_a_model_that_is_clearly_worse_does_not_win():
    items = offers(20)
    result = medir.versus(items, everyone(items, *REAL), everyone(items, "no", "no", "no", "no"), seed=1)
    assert result["high"] < 0
    assert last_line(result).startswith("No le gana")


def test_more_false_meets_do_not_win_even_with_a_better_f1():
    items = offers(20)
    before = everyone(items, "no", "no", "no", "no")
    after = everyone(items, "cumple", "parecido", "cumple", "no")
    result = medir.versus(items, before, after, seed=1)
    assert result["low"] > 0
    text = last_line(result)
    assert text.startswith("No le gana") and "cumple\" falsos" in text


def test_a_difference_that_depends_on_a_few_offers_can_be_chance():
    items = offers(20)
    before = everyone(items, *REAL)
    # Mejora en una sola oferta y empeora en otra.
    wrong = Found("no", "no", "no", "no")
    after = [wrong if n < 3 else Found(*REAL) for n in range(len(items))]
    before = [wrong if 3 <= n < 6 else found for n, found in enumerate(before)]
    result = medir.versus(items, before, after, seed=1)
    assert result["low"] <= 0 <= result["high"]
    assert "azar" in last_line(result)


def test_whole_offers_are_resampled():
    # Dos ofertas, una perfecta y una mala: sacando ofertas enteras, la muestra puede traer solo la
    # mala. Sacando parejas sueltas, con 100 en cada una, eso no pasaría nunca.
    items = offers(2, pairs_each=100)
    before = everyone(items, "no", "no", "no", "no")
    after = [Found(*REAL) if n < 100 else Found("no", "no", "no", "no") for n in range(len(items))]
    result = medir.versus(items, before, after, seed=1)
    assert result["low"] == pytest.approx(0)
    assert medir.versus(items, before, after, seed=1) == result


def test_one_offer_is_not_enough_to_decide():
    items = offers(1)
    nothing, everything = everyone(items, "no", "no", "no", "no"), everyone(items, *REAL)
    for before, after in ((nothing, everything), (everything, everyone(items, *["cumple"] * 4))):
        assert "una sola oferta" in last_line(medir.versus(items, before, after, seed=1))


def test_a_few_more_false_meets_can_be_chance_and_are_said():
    items = offers(20)
    before = everyone(items, "cumple", "no", "no", "no")
    # Casi todo bien, y un solo "cumple" falso en una de las 20 ofertas.
    after = [Found("cumple", "parecido", "cumple", "no"), *everyone(items[1:], *REAL)]
    result = medir.versus(items, before, after, seed=1)
    assert result["false_meets_after"] > result["false_meets_before"] == 0
    assert result["low"] > 0 and result["false_meets_low"] == 0
    text = last_line(result)
    assert text.startswith("Le gana en F1 macro") and "cumple\" falsos suben" in text

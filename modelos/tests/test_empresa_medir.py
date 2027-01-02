from datetime import date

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

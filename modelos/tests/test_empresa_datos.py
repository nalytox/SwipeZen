import pytest

from comun import guardado
from empresa import datos


def write_training(folder, offer, profile, offers=20, marks=("cumple", "no")):
    for n in range(offers):
        guardado.append(folder / "ofertas.jsonl", {"id": f"o{n}", "split": "entrenamiento", "offer": offer})
        guardado.append(folder / "requisitos.jsonl", {
            "id": f"o{n}",
            "requirements": [{"text": "tok-b", "desirable": False}, {"text": "tok-z", "desirable": False}],
        })
        guardado.append(folder / "etiquetas.jsonl", {
            "id": f"p__o{n}", "offerId": f"o{n}", "profileId": "p",
            "marks": [{"mark": mark, "evidence": "tok-b"} for mark in marks],
            "sameField": True, "relevantExperiences": [1], "years": 3.0, "level": 2, "undecided": None,
        })
    guardado.append(folder / "perfiles.jsonl", {"id": "p", "split": "entrenamiento", "profile": profile})


def test_labels_are_joined_with_their_texts(tmp_path, offer, profile):
    write_training(tmp_path, offer, profile, offers=1)
    (item,) = datos.load(tmp_path)
    assert item["marks"] == ["cumple", "no"] and item["quoted"] == ["tok-b", "tok-b"]
    assert item["offer"] == offer and item["profile"] == profile
    assert (item["years"], item["same_field"], item["offer_id"]) == (3.0, True, "o0")
    assert item["relevant"] == [1]


def test_missing_labels_say_what_to_run(tmp_path):
    with pytest.raises(FileNotFoundError, match="2_etiquetar"):
        datos.load(tmp_path)


def test_labels_that_do_not_match_their_requirements_stop(tmp_path, offer, profile):
    write_training(tmp_path, offer, profile, offers=1, marks=("cumple",))
    with pytest.raises(ValueError, match="p__o0"):
        datos.load(tmp_path)


def test_the_exam_is_never_loaded_as_training(tmp_path, offer, profile):
    write_training(tmp_path, offer, profile, offers=1)
    (tmp_path / "ofertas.jsonl").write_text('{"id": "o0", "split": "examen", "offer": {}}\n')
    with pytest.raises(ValueError, match="examen"):
        datos.load(tmp_path)


def test_offers_are_split_not_pairs():
    items = [{"id": f"p{p}__o{o}", "offer_id": f"o{o}"} for p in range(10) for o in range(30)]
    parts = datos.split(items, seed=1)
    offers = {name: {i["offer_id"] for i in part} for name, part in parts.items()}
    assert [len(offers[n]) for n in ("medicion", "validacion", "entrenamiento")] == [3, 3, 24]
    assert not offers["medicion"] & offers["entrenamiento"]
    assert not offers["validacion"] & (offers["medicion"] | offers["entrenamiento"])
    assert datos.split(items[::-1], seed=1)["medicion"] == parts["medicion"][::-1]


def test_the_sample_repeats():
    items = [{"id": str(n)} for n in range(50)]
    assert datos.sample(items, 10, seed=1) == datos.sample(items[::-1], 10, seed=1)
    assert len(datos.sample(items, 300, seed=1)) == 50


def test_the_real_level_follows_the_company_rule(offer):
    item = {
        "offer": offer, "years": 3.0, "same_field": False, "marks": ["cumple"],
        "requirements": [{"text": "tok", "desirable": False}],
    }
    assert datos.real_level(item) == 3
    assert datos.real_level({**item, "years": 0.0}) is None

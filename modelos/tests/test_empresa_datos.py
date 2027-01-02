import pytest

from comun import guardado
from empresa import datos


def write_training(folder, offer, profile, offers=20, marks=("cumple", "no"), one_person=False):
    """Con `one_person`, la misma persona va en todas y repite "tok-b"; el segundo requisito cambia."""
    for n in range(offers):
        person = "p" if one_person else f"p{n}"
        guardado.append(folder / "ofertas.jsonl", {"id": f"o{n}", "split": "entrenamiento", "offer": offer})
        guardado.append(folder / "requisitos.jsonl", {
            "id": f"o{n}",
            "requirements": [
                {"text": "tok-b", "desirable": False},
                {"text": f"tok-z{n}" if one_person else "tok-z", "desirable": False},
            ],
        })
        guardado.append(folder / "etiquetas.jsonl", {
            "id": f"p__o{n}", "offerId": f"o{n}", "profileId": person,
            "marks": [{"mark": mark, "evidence": "tok-b"} for mark in marks],
            "sameField": True, "relevantExperiences": [1], "years": 3.0, "level": 2, "undecided": None,
        })
    for person in ["p"] if one_person else [f"p{n}" for n in range(offers)]:
        guardado.append(
            folder / "perfiles.jsonl", {"id": person, "split": "entrenamiento", "profile": profile}
        )


def test_labels_are_joined_with_their_texts(tmp_path, offer, profile):
    write_training(tmp_path, offer, profile, offers=1)
    (item,) = datos.load(tmp_path)
    assert item["marks"] == ["cumple", "no"] and item["quoted"] == ["tok-b", "tok-b"]
    assert item["offer"] == offer and item["profile"] == profile
    assert (item["years"], item["same_field"], item["offer_id"]) == (3.0, True, "o0")
    assert item["relevant"] == [1] and item["profile_id"] == "p0"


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


def pair(n, person, *texts):
    return {
        "id": str(n), "profile_id": person, "requirements": [{"text": t, "desirable": False} for t in texts],
        "marks": [f"marca {t}" for t in texts], "quoted": [f"cita {t}" for t in texts],
    }


def test_what_is_measured_is_not_trained():
    parts = {
        "medicion": [pair(1, "a", "Inglés intermedio")],
        "validacion": [pair(2, "b", "SQL")],
        "entrenamiento": [
            # La misma afirmación aunque cambien las mayúsculas o el punto final.
            pair(3, "a", "inglés intermedio.", "SQL"),
            pair(4, "b", "SQL"),
            pair(5, "c", "Inglés intermedio"),
        ],
    }
    clean, removed = datos.drop_seen(parts)
    assert removed == 2
    assert clean["medicion"] == parts["medicion"] and clean["validacion"] == parts["validacion"]
    first, second = clean["entrenamiento"]
    assert (first["id"], second["id"]) == ("3", "5")
    assert first["requirements"] == [{"text": "SQL", "desirable": False}]
    assert (first["marks"], first["quoted"]) == (["marca SQL"], ["cita SQL"])


def test_what_is_measured_does_not_choose_the_cuts_either():
    parts = {
        "medicion": [pair(1, "a", "SQL")],
        "validacion": [pair(2, "a", "SQL", "Excel"), pair(3, "a", "SQL")],
        "entrenamiento": [pair(4, "a", "Excel", "Ventas")],
    }
    clean, removed = datos.drop_seen(parts)
    assert removed == 3
    texts = {
        name: [[r["text"] for r in item["requirements"]] for item in items]
        for name, items in clean.items()
    }
    assert texts == {"medicion": [["SQL"]], "validacion": [["Excel"]], "entrenamiento": [["Ventas"]]}

from datetime import date

import pytest

from comun import examen as common_exam
from comun import guardado, medir
from empresa import examen
from empresa.nli import Cuts
from test_empresa_modelo import word_score

TODAY = date(2026, 12, 1)
CUTS = Cuts(0.3, 0.7)


def write_exam(folder, offer, profile, same_field="no"):
    """Con la misma función que comun/examen.py usa para escribir examen.jsonl."""
    guardado.append(folder / "ofertas.jsonl", {"id": "o", "offer": offer})
    guardado.append(folder / "perfiles.jsonl", {"id": "p", "profile": profile})
    pairs = [{
        "pairId": "p001", "offerId": "o", "profileId": "p",
        "requirements": [
            {"kind": "obligatorio", "text": "tok-b"},
            {"kind": "deseable", "text": "tok-z"},
        ],
    }]
    answers = {
        ("p001", "obligatorio", "tok-b"): "cumple",
        ("p001", "deseable", "tok-z"): "no",
        ("p001", common_exam.FIELD, ""): same_field,
        ("p001", common_exam.YEARS, ""): 3.0,
    }
    common_exam._write_exam(folder, pairs, {"o": offer}, answers)


def test_the_exam_is_read_as_the_common_tool_writes_it(tmp_path, offer, profile):
    write_exam(tmp_path, offer, profile)
    levels, items = examen.load(tmp_path)
    # El nivel de la empresa: cumple todo, así que el rubro no importa.
    assert levels == {"p001": 3}
    assert items[0]["requirements"] == [
        {"text": "tok-b", "desirable": False},
        {"text": "tok-z", "desirable": True},
    ]
    assert items[0]["offer"] == offer and items[0]["profile"] == profile


def test_the_predictions_are_what_the_common_program_reads(tmp_path, capsys, offer, profile):
    write_exam(tmp_path, offer, profile)
    output = tmp_path / "salida"
    text = examen.run(tmp_path, output, word_score, CUTS, TODAY)
    assert "Precisión del nivel 3: 100% (1 de 1)" in text
    assert "Cambia el nivel al cambiar comuna: 0%" in text
    files = [output / "examen_medido.jsonl", output / "predicciones.jsonl"]
    capsys.readouterr()
    medir.main([*map(str, files), "--empresa"])
    assert capsys.readouterr().out.strip() == text
    # Una segunda corrida reemplaza los archivos, no les agrega líneas.
    examen.run(tmp_path, output, word_score, CUTS, TODAY)
    assert len(guardado.read(output / "examen_medido.jsonl")) == 1


def test_pairs_without_level_stay_out_and_are_named(tmp_path, offer, profile):
    write_exam(tmp_path, offer, profile)
    (tmp_path / "perfiles.jsonl").unlink()
    without_jobs = {**profile, "experiences": []}
    guardado.append(tmp_path / "perfiles.jsonl", {"id": "p", "profile": without_jobs})
    with pytest.raises(ValueError, match="ninguna pareja"):
        examen.run(tmp_path, tmp_path / "salida", word_score, CUTS, TODAY)


def test_a_missing_exam_says_so(tmp_path):
    with pytest.raises(FileNotFoundError, match="comun.examen"):
        examen.run(tmp_path, tmp_path, word_score, CUTS, TODAY)

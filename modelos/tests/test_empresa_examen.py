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
    capsys.readouterr()
    medir.main([str(tmp_path / "examen.jsonl"), str(output / "predicciones.jsonl"), "--empresa"])
    assert capsys.readouterr().out.strip() == text
    assert [path.name for path in output.iterdir()] == ["predicciones.jsonl"]
    # Una segunda corrida reemplaza el archivo, no le agrega líneas.
    before = (output / "predicciones.jsonl").read_bytes()
    examen.run(tmp_path, output, word_score, CUTS, TODAY)
    assert (output / "predicciones.jsonl").read_bytes() == before


def test_pairs_without_level_are_measured_as_not_found(tmp_path, offer, profile):
    write_exam(tmp_path, offer, profile)
    (tmp_path / "perfiles.jsonl").unlink()
    guardado.append(tmp_path / "perfiles.jsonl", {"id": "p", "profile": {**profile, "experiences": []}})
    text = examen.run(tmp_path, tmp_path / "salida", word_score, CUTS, TODAY)
    assert "nivel 3: 0% (0 de 1)" in text
    assert "cuentan como no encontradas: 1 -> p001" in text
    assert guardado.read(tmp_path / "salida" / "predicciones.jsonl")[0]["level"] is None


def test_a_missing_exam_says_so(tmp_path):
    with pytest.raises(FileNotFoundError, match="comun.examen"):
        examen.run(tmp_path, tmp_path, word_score, CUTS, TODAY)

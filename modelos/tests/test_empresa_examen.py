from datetime import date

import pytest

from comun import guardado
from empresa import examen
from empresa.nli import Cuts

TODAY = date(2026, 12, 1)


def score(pairs):
    return [(0.9, 0.05, 0.05)] * len(pairs)


def write_exam(folder, offer, profile):
    guardado.append(folder / "examen.jsonl", {"pairId": "p__o", "level": 3})
    guardado.append(folder / "ofertas.jsonl", {"id": "o", "offer": offer})
    guardado.append(folder / "perfiles.jsonl", {"id": "p", "profile": profile})
    guardado.append(
        folder / "requisitos.jsonl",
        {"id": "o", "requirements": [{"text": "tok-b", "desirable": False}]},
    )


def test_the_exam_is_measured_with_the_common_program(tmp_path, offer, profile):
    write_exam(tmp_path, offer, profile)
    text = examen.run(tmp_path, score, Cuts(0.3, 0.7), TODAY)
    assert "Precisión del nivel 3: 100% (1 de 1)" in text
    assert "Cambia el nivel al cambiar comuna: 0%" in text


def test_a_missing_exam_says_so(tmp_path):
    with pytest.raises(FileNotFoundError, match="examen.jsonl"):
        examen.run(tmp_path, score, Cuts(0.3, 0.7), TODAY)

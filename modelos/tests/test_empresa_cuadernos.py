"""Corre los cuadernos de arriba abajo con un modelo de mentira."""

import json
import re
import shutil
import sys
import types
from pathlib import Path

import pytest

from empresa import entrenar, nli
from test_empresa_datos import write_training
from test_empresa_examen import write_exam
from test_empresa_modelo import word_score

FOLDER = Path(__file__).resolve().parents[1] / "empresa"
NOTEBOOKS = sorted(FOLDER.glob("*.ipynb"))


def cells(path):
    return json.loads(path.read_text(encoding="utf-8"))["cells"]


def play(path, measure_exam=False):
    scope = {}
    for cell in cells(path):
        if cell["cell_type"] == "code":
            source = re.sub(r"^%.*$", "", "".join(cell["source"]), flags=re.M)
            if measure_exam:
                source = source.replace("MEASURE_EXAM = False", "MEASURE_EXAM = True")
            exec(compile(source, path.name, "exec"), scope)


@pytest.fixture
def colab(tmp_path, monkeypatch, offer, profile):
    trained = []

    def train(training, validation, folder):
        trained.append((len(training), len(validation)))
        (folder / "mejor").mkdir()
        (folder / "mejor" / "config.json").write_text("{}")
        return str(folder / "mejor")

    module = types.ModuleType("google.colab")
    module.drive = types.SimpleNamespace(mount=lambda path: None)
    monkeypatch.setitem(sys.modules, "google", types.ModuleType("google"))
    monkeypatch.setitem(sys.modules, "google.colab", module)
    monkeypatch.setattr(nli, "load_nli", lambda path=None, **_: word_score)
    monkeypatch.setattr(entrenar, "train", train)
    monkeypatch.chdir(tmp_path)
    write_training(tmp_path / "datos" / "entrenamiento", offer, profile)
    return trained


def test_both_notebooks_run(colab, capsys):
    first, second, _ = NOTEBOOKS
    play(first)
    play(second)
    output = Path("datos/modelo_empresa")
    # 20 ofertas: 2 para medir, 2 para validar y 16 para entrenar, con 2 requisitos cada una.
    assert colab == [(32, 4)]
    assert (output / "cortes.json").exists() and (output / "nota_entrenado.txt").exists()
    printed = capsys.readouterr().out
    assert "Cumple falsos: 0% (0 de 2)" in printed and "SIN ENTRENAR" in printed
    assert "repetir persona y requisito: 0" in printed
    assert "F1 macro por requisito" in printed
    # El modelo de mentira responde igual antes y después: la última línea dice que puede ser azar.
    assert "azar" in printed.strip().split("\n")[-1]
    assert (output / "comparacion.txt").exists()


def test_the_rows_that_are_measured_are_taken_out_of_training(colab, capsys, offer, profile):
    folder = Path("datos/entrenamiento")
    shutil.rmtree(folder)
    write_training(folder, offer, profile, one_person=True)
    play(NOTEBOOKS[0])
    play(NOTEBOOKS[1])
    # "tok-b" se repite en medición, así que sale de las 16 ofertas de entrenamiento y de las 2 de
    # validación.
    assert colab == [(16, 2)]
    assert "repetir persona y requisito: 18" in capsys.readouterr().out


def test_the_exam_notebook_starts_switched_off(colab, capsys, offer, profile):
    write_exam(Path("datos/examen"), offer, profile)
    play(NOTEBOOKS[2])
    assert "apagado" in capsys.readouterr().out
    assert not Path("datos/modelo_empresa/examen").exists()


def test_the_exam_notebook_measures_both_models_on_a_new_session(colab, capsys, offer, profile):
    first, second, third = NOTEBOOKS
    play(first)
    play(second)
    write_exam(Path("datos/examen"), offer, profile)
    capsys.readouterr()
    play(third, measure_exam=True)
    printed = capsys.readouterr().out
    assert "PARTIDA" in printed and "ENTRENADO" in printed
    assert printed.count("Precisión del nivel 3") == 2
    for name in ("partida", "entrenado"):
        folder = Path("datos/modelo_empresa/examen") / name
        assert (folder / "predicciones.jsonl").exists() and (folder / "nota.txt").exists()


def test_without_the_trained_model_only_the_first_one_is_measured(colab, capsys, offer, profile):
    first, _, third = NOTEBOOKS
    play(first)
    write_exam(Path("datos/examen"), offer, profile)
    capsys.readouterr()
    play(third, measure_exam=True)
    printed = capsys.readouterr().out
    assert "Falta el modelo entrenado" in printed
    assert printed.count("Precisión del nivel 3") == 1
    assert not Path("datos/modelo_empresa/examen/entrenado").exists()


@pytest.mark.parametrize("path", NOTEBOOKS, ids=lambda path: path.name)
def test_notebooks_are_saved_without_outputs(path):
    notebook = json.loads(path.read_text(encoding="utf-8"))
    assert (notebook["nbformat"], notebook["metadata"]["accelerator"]) == (4, "GPU")
    code = [cell for cell in notebook["cells"] if cell["cell_type"] == "code"]
    assert all(cell["outputs"] == [] and cell["execution_count"] is None for cell in code)

"""Corre los dos cuadernos de arriba abajo con un modelo de mentira."""

import json
import re
import sys
import types
from pathlib import Path

import pytest

from empresa import entrenar, nli
from test_empresa_datos import write_training
from test_empresa_modelo import word_score

FOLDER = Path(__file__).resolve().parents[1] / "empresa"
NOTEBOOKS = sorted(FOLDER.glob("*.ipynb"))


def cells(path):
    return json.loads(path.read_text(encoding="utf-8"))["cells"]


def play(path):
    scope = {}
    for cell in cells(path):
        if cell["cell_type"] == "code":
            source = re.sub(r"^%.*$", "", "".join(cell["source"]), flags=re.M)
            exec(compile(source, path.name, "exec"), scope)


@pytest.fixture
def colab(tmp_path, monkeypatch, offer, profile):
    trained = []

    def train(training, validation, folder):
        trained.append((len(training), len(validation)))
        return str(folder / "mejor")

    module = types.ModuleType("google.colab")
    module.drive = types.SimpleNamespace(mount=lambda path: None)
    monkeypatch.setitem(sys.modules, "google", types.ModuleType("google"))
    monkeypatch.setitem(sys.modules, "google.colab", module)
    monkeypatch.setattr(nli, "load_nli", lambda path=None: word_score)
    monkeypatch.setattr(entrenar, "train", train)
    monkeypatch.chdir(tmp_path)
    write_training(tmp_path / "datos" / "entrenamiento", offer, profile)
    return trained


def test_both_notebooks_run(colab, capsys):
    first, second = NOTEBOOKS
    play(first)
    play(second)
    output = Path("datos/modelo_empresa")
    # 20 ofertas: 2 para medir, 2 para validar y 16 para entrenar, con 2 requisitos cada una.
    assert colab == [(32, 4)]
    assert (output / "cortes.json").exists() and (output / "nota_entrenado.txt").exists()
    printed = capsys.readouterr().out
    assert "Cumple falsos: 0% (0 de 2)" in printed and "SIN ENTRENAR" in printed


@pytest.mark.parametrize("path", NOTEBOOKS, ids=lambda path: path.name)
def test_notebooks_are_saved_without_outputs(path):
    notebook = json.loads(path.read_text(encoding="utf-8"))
    assert (notebook["nbformat"], notebook["metadata"]["accelerator"]) == (4, "GPU")
    code = [cell for cell in notebook["cells"] if cell["cell_type"] == "code"]
    assert all(cell["outputs"] == [] and cell["execution_count"] is None for cell in code)

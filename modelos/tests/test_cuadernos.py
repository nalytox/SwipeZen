"""Corre los dos cuadernos de arriba abajo con un Qwen de mentira."""

import json
import re
import sys
import types
from pathlib import Path

import pytest

from comun import guardado, qwen
from comun.esquema import offer_errors, profile_errors
from test_examen import read_csv

FOLDER = Path(__file__).resolve().parents[1] / "comun"
NOTEBOOKS = sorted(FOLDER.glob("*.ipynb"))


def cells(path):
    return json.loads(path.read_text(encoding="utf-8"))["cells"]


def write_esco(folder, count=360):
    folder.mkdir(parents=True)
    rows = range(count)
    (folder / "occupations_es.csv").write_text(
        "conceptUri,iscoGroup,preferredLabel,altLabels\n"
        + "".join(f'x/{n},{1000 + n},tok-{n},"tok\ntik"\n' for n in rows)
    )
    (folder / "skills_es.csv").write_text("conceptUri,preferredLabel\ns/1,tok-s\n")
    (folder / "occupationSkillRelations_es.csv").write_text(
        "occupationUri,relationType,skillUri\n" + "".join(f"x/{n},essential,s/1\n" for n in rows)
    )


def answer(messages):
    prompt = messages[-1]["content"]
    if prompt.startswith("Inventa un aviso"):
        keys = ["title", "summary", "sectionExperience", "sectionProfile"]
        return {
            **dict.fromkeys(keys, "tok"),
            "sectionResponsibilities": "tok",
            "category": "Otra",
            **dict.fromkeys(["companyName", "educationLevel", "language", "sectionBenefits"]),
        }
    if prompt.startswith("Inventa el perfil"):
        return {
            "profession": "tok",
            "areaOfInterest": "Otra",
            "skills": ["tok"],
            "bio": None,
            "experiences": [],
            "educations": [],
        }
    if prompt.startswith("Saca los requisitos"):
        return {"requirements": [{"text": "tok", "desirable": False}]}
    return {
        "marks": [{"n": 1, "evidence": "", "mark": "no"}],
        "relevantExperiences": [],
        "sameField": False,
    }


def play(path):
    scope = {}
    for cell in cells(path):
        if cell["cell_type"] == "code":
            source = re.sub(r"^%.*$", "", "".join(cell["source"]), flags=re.M)
            exec(compile(source, path.name, "exec"), scope)


@pytest.fixture
def colab(tmp_path, monkeypatch):
    calls = []

    def generate(conversations, seed):
        calls.append(len(conversations))
        return [json.dumps(answer(messages)) for messages in conversations]

    module = types.ModuleType("google.colab")
    module.drive = types.SimpleNamespace(mount=lambda path: None)
    monkeypatch.setitem(sys.modules, "google", types.ModuleType("google"))
    monkeypatch.setitem(sys.modules, "google.colab", module)
    monkeypatch.setattr(qwen, "load_qwen", lambda: generate)
    monkeypatch.chdir(tmp_path)
    write_esco(tmp_path / "datos" / "esco")
    return calls


def test_both_notebooks_run_and_resume(colab):
    first, second = NOTEBOOKS
    play(first)
    play(second)
    data = Path("datos")
    offers = guardado.read(data / "entrenamiento" / "ofertas.jsonl")
    profiles = guardado.read(data / "entrenamiento" / "perfiles.jsonl")
    assert len(offers) == len(profiles) == 300
    assert not any(offer_errors(record["offer"]) for record in offers)
    assert not any(profile_errors(record["profile"]) for record in profiles)
    exam = guardado.read(data / "examen" / "ofertas.jsonl")
    assert len(exam) == 40
    people = guardado.read(data / "examen" / "perfiles.jsonl")
    assert len(people) == len({record["id"] for record in people}) == 120
    assert not {o["occupation"] for o in exam} & {o["occupation"] for o in offers}
    assert len(guardado.read(data / "entrenamiento" / "etiquetas.jsonl")) == 3000
    # Cada oferta de juguete pide un solo requisito: 100 parejas son 100 filas.
    assert len(read_csv(data / "entrenamiento" / "revision.csv")) == 100
    # El examen no lo etiqueta la IA.
    assert sorted(path.name for path in (data / "examen").iterdir()) == [
        "ofertas.jsonl",
        "perfiles.jsonl",
    ]
    review = data / "entrenamiento" / "revision.csv"
    review.write_text("ya revisado\n", encoding="utf-8")
    colab.clear()
    play(first)
    play(second)
    assert colab == []
    assert review.read_text(encoding="utf-8") == "ya revisado\n"


def test_the_notebook_stops_with_leftovers_of_another_split(colab):
    guardado.append(Path("datos/entrenamiento/perfiles.jsonl"), {"id": "x", "occupation": "tok"})
    with pytest.raises(ValueError, match="perfiles.jsonl"):
        play(NOTEBOOKS[0])
    assert colab == []


@pytest.mark.parametrize("path", NOTEBOOKS, ids=lambda path: path.name)
def test_notebooks_are_saved_without_outputs(path):
    notebook = json.loads(path.read_text(encoding="utf-8"))
    assert (notebook["nbformat"], notebook["metadata"]["accelerator"]) == (4, "GPU")
    code = [cell for cell in notebook["cells"] if cell["cell_type"] == "code"]
    assert all(cell["outputs"] == [] and cell["execution_count"] is None for cell in code)

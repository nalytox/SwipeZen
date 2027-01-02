import hashlib
import io
import json
import zipfile

import numpy as np
import pytest
from sklearn.metrics import average_precision_score

from candidato import talentclef

QRELS = "q1\t0\td1\t1\nq1\t0\td2\t0\nq2\t0\td2\t1\nq2\t0\td3\t1\n"


@pytest.fixture
def folder(tmp_path):
    spanish = tmp_path / "TaskA" / "development" / "es"
    for kind, names in {"queries": ["q1", "q2"], "corpus": ["d1", "d2", "d3"]}.items():
        (spanish / kind).mkdir(parents=True)
        for name in names:
            (spanish / kind / name).write_text(name)
    (spanish / "qrels.tsv").write_text(QRELS)
    return tmp_path


VECTORS = {"q1": [1, 0], "q2": [0, 1], "d1": [1, 0], "d2": [0.8, 0.6], "d3": [0, 1]}


def encode(texts, prefix):
    assert prefix == ("query: " if texts[0].startswith("q") else "passage: ")
    return np.array([VECTORS[text] for text in texts])


def test_average_precision_matches_scikit_learn():
    rng = np.random.default_rng(0)
    for _ in range(50):
        relevant = rng.integers(0, 2, 30)
        relevant[0] = 1
        scores = rng.permutation(30)
        ranking = [str(i) for i in np.argsort(-scores)]
        ours = talentclef.average_precision(ranking, {str(i) for i in np.flatnonzero(relevant)})
        assert ours == pytest.approx(average_precision_score(relevant, scores))


def test_missing_documents_and_empty_answers_lower_the_score():
    assert talentclef.average_precision(["a"], {"a", "b"}) == 0.5
    assert talentclef.average_precision(["a"], set()) == 0


def test_evaluates_the_spanish_folder_and_writes_the_official_format(folder):
    ranking, result = talentclef.evaluate(talentclef.find_spanish(folder), encode)
    assert result == {"queries": 2, "documents": 3, "map": 1.0, "p10": pytest.approx(0.15)}
    talentclef.write_run(ranking, folder / "x.run")
    lines = (folder / "x.run").read_text().splitlines()
    assert lines[0] == "q1 Q0 d1 1 1.0 e5-small"
    assert len(lines) == 6


def test_the_run_file_does_not_create_ties(tmp_path):
    close = [float(np.float32(0.8)), float(np.nextafter(np.float32(0.8), np.float32(0)))]
    talentclef.write_run({"q": [("a", close[0]), ("b", close[1])]}, tmp_path / "x.run")
    scores = [float(line.split()[4]) for line in (tmp_path / "x.run").read_text().splitlines()]
    assert scores == close and scores[0] > scores[1]


@pytest.mark.parametrize("name", ["queries/q2", "corpus/d3"])
def test_fails_if_files_and_answers_do_not_match(folder, name):
    spanish = talentclef.find_spanish(folder)
    (spanish / name).unlink()
    with pytest.raises(ValueError):
        talentclef.evaluate(spanish, encode)


def test_explains_what_to_run_without_data(tmp_path):
    with pytest.raises(FileNotFoundError, match="--descargar"):
        talentclef.find_spanish(tmp_path)


def fake_zenodo(content, checksum):
    file = {"key": "TaskA.zip", "links": {"self": "zip"}, "checksum": checksum}
    # Zenodo también trae una muestra, con sus propias respuestas. Aquí bajarla falla.
    sample = {"key": "sampleset_TaskA.zip", "links": {"self": "muestra"}, "checksum": checksum}
    files = [sample, file]
    pages = {talentclef.API: json.dumps({"files": files}).encode(), "zip": content}
    return lambda url: io.BytesIO(pages[url])


def test_download_checks_the_md5_before_saving(tmp_path):
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("TaskA/development/es/qrels.tsv", QRELS)
    content = buffer.getvalue()
    with pytest.raises(ValueError, match="incompleto"):
        talentclef.download(tmp_path / "a", fake_zenodo(content, "md5:0"))
    assert list((tmp_path / "a").iterdir()) == []
    good = "md5:" + hashlib.md5(content).hexdigest()
    talentclef.download(tmp_path / "b", fake_zenodo(content, good))
    assert talentclef.find_spanish(tmp_path / "b").name == "es"

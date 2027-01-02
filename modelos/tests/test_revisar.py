"""La planilla para revisar 100 parejas etiquetadas por Qwen."""

import pytest

from comun import examen, guardado, revisar
from test_examen import read_csv, write_csv


@pytest.fixture
def folder(tmp_path, offer, profile):
    pairs = {
        f"par{n}": {
            "offer": offer, "profile": profile,
            "requirements": [{"text": "Inglés ≥ B2"}, {"text": "React\n  avanzado"}],
        }
        for n in range(2)
    }
    labels = [
        {"id": name, "marks": [{"mark": "cumple", "evidence": "tok-b"}, {"mark": "no", "evidence": ""}]}
        for name in pairs
    ]
    revisar.write_review(tmp_path, pairs, labels)
    return tmp_path


def run(folder):
    return revisar.main(["--carpeta", str(folder)])


def fill(folder, answers, edit=lambda rows: None):
    rows = read_csv(folder / "revision.csv")
    for row, answer in zip(rows, answers, strict=True):
        row["correcta"] = answer
    edit(rows)
    write_csv(folder / "revision.csv", rows)


def test_one_row_per_requirement_with_everything_to_judge_it(folder):
    rows = read_csv(folder / "revision.csv")
    assert list(rows[0]) == ["pareja", "aviso", "perfil", "requisito", "marca", "cita", "correcta"]
    assert len(rows) == 4
    assert [rows[0][name] for name in ("pareja", "requisito", "marca", "cita", "correcta")] == [
        "par0", "Inglés ≥ B2", "cumple", "tok-b", "",
    ]
    assert rows[1]["requisito"] == "React avanzado"
    assert "tok-b\ntok-c" in rows[0]["aviso"] and "Habilidades: tok-b" in rows[0]["perfil"]
    assert "tok-nombre" not in rows[0]["perfil"]


def test_an_existing_sheet_is_not_touched(folder, offer, profile):
    fill(folder, ["si"] * 4)
    before = [(folder / name).read_bytes() for name in ("revision.csv", "revision.jsonl")]
    revisar.write_review(folder, {}, [])
    assert [(folder / name).read_bytes() for name in ("revision.csv", "revision.jsonl")] == before


def test_counts_the_right_marks_in_total_and_by_kind(folder, capsys):
    fill(folder, ["si", "no", " Sí ", "si"])
    assert run(folder) == 0
    printed = capsys.readouterr().out
    assert "Marcas bien: 3 de 4 (75%)" in printed
    assert "cumple: 2 de 2 (100%)" in printed and "no: 1 de 2 (50%)" in printed
    assert "parecido: sin datos" in printed
    assert "comun.examen comparar" in printed


def test_says_row_by_row_what_is_missing_or_wrong(folder, capsys):
    def damage(rows):
        rows[2]["marca"] = "parecido"
        del rows[3]

    fill(folder, ["", "quizás", "si", "si"], damage)
    assert run(folder) == 1
    printed = capsys.readouterr().out
    assert "fila 2 (par0, «Inglés ≥ B2»): falta correcta" in printed
    assert "fila 3" in printed and "'quizás' no es si ni no" in printed
    assert "fila 4" in printed and "no corresponde" in printed
    assert "falta la fila de par1, «Inglés ≥ B2»" in printed
    assert "falta la fila de par1, «React avanzado»" in printed
    assert "Marcas bien: 0 de 0" in printed


def test_a_sorted_sheet_still_counts(folder, capsys):
    fill(folder, ["si"] * 4, lambda rows: rows.reverse())
    assert run(folder) == 0


def test_before_the_notebook_it_says_what_to_run(tmp_path, capsys):
    assert run(tmp_path) == 1
    assert "2_etiquetar" in capsys.readouterr().out


def test_joining_the_exam_shows_the_agreement_as_a_percentage(capsys):
    keys = [("p", "obligatorio", "a"), ("p", "obligatorio", "b"),
            ("p", examen.FIELD, ""), ("p", examen.YEARS, "")]
    first = dict(zip(keys, ["cumple", "no", "si", 1.0], strict=True))
    examen._report_agreement(keys, first, {**first, keys[1]: "cumple"})
    assert "las marcas: 1 de 2 (50%)" in capsys.readouterr().out


def test_a_review_saved_without_utf8_says_how_to_save_it(folder, capsys):
    fill(folder, ["si"] * 4)
    path = folder / "revision.csv"
    text = path.read_bytes().decode("utf-8-sig")
    path.write_bytes(text.encode("cp1252", errors="replace"))
    assert run(folder) == 1
    printed = capsys.readouterr().out
    assert "CSV UTF-8" in printed and "No cambies" not in printed and "falta la fila" not in printed
    assert "Marcas bien: 4 de 4" in printed


def test_a_review_with_another_name_stops(folder, capsys):
    (folder / "revision - revision.csv").write_text("x\n")
    assert run(folder) == 1
    assert "sobra revision - revision.csv" in capsys.readouterr().out

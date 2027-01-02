"""La planilla del examen, con ofertas, perfiles y marcas de juguete."""

import csv
import json
from pathlib import Path

import pytest

from comun import examen, guardado
from comun.inventar import EXAM_PROFILES

PAIR_FILES = (
    "comunes_arnaldo.csv",
    "comunes_felipe.csv",
    "propias_arnaldo.csv",
    "propias_felipe.csv",
    "parejas.jsonl",
)


def read_csv(path, delimiter=";"):
    with path.open(encoding="utf-8-sig", newline="") as file:
        return list(csv.DictReader(file, delimiter=delimiter))


def write_csv(path, rows, delimiter=";", encoding="utf-8-sig"):
    with path.open("w", encoding=encoding, newline="") as file:
        writer = csv.DictWriter(file, list(rows[0]), delimiter=delimiter)
        writer.writeheader()
        writer.writerows(rows)


def save_exam(folder, offer, profile, occupations=3, copies=1):
    for n in range(occupations):
        origin = {"split": "examen", "occupation": str(n), "isco": f"11{n}{n}"}
        guardado.append(
            folder / "ofertas.jsonl",
            {"id": f"o{n}", **origin, "offer": {**offer, "title": f"Oferta {n}"}},
        )
        for copy in range(copies):
            guardado.append(
                folder / "perfiles.jsonl", {"id": f"p{n}-{copy}", **origin, "profile": profile}
            )


def run(folder, step):
    return examen.main([step, "--carpeta", str(folder)])


def fill_requirements(folder):
    rows = read_csv(folder / "requisitos.csv")
    for row in rows:
        row["obligatorio_1"] = "Requisito A"
        row["obligatorio_2"] = "Requisito B"
        row["deseable_1"] = "Requisito C"
    rows[0]["obligatorio_1"] = "Requisito\r\n  A"
    write_csv(folder / "requisitos.csv", rows)


def fill_sheet(
    folder, name, mark="cumple", same="si", years="3", edit=lambda rows: None, sheet="comunes"
):
    path = folder / f"{sheet}_{name}.csv"
    rows = read_csv(path)
    seen = set()
    for row in rows:
        row["marca"] = mark
        if row["pareja"] not in seen:
            seen.add(row["pareja"])
            row["mismo_rubro"], row["años"] = same, years
    edit(rows)
    write_csv(path, rows)


def fill_own(folder):
    for name in examen.LABELERS:
        fill_sheet(folder, name, sheet="propias")


def result(folder):
    return [json.loads(line) for line in (folder / "examen.jsonl").read_text("utf-8").splitlines()]


# Tres ofertas de tres parejas: una en común y una para cada uno.
@pytest.fixture
def folder(tmp_path, offer, profile):
    save_exam(tmp_path, offer, profile)
    return tmp_path


@pytest.fixture
def sheets(folder):
    assert run(folder, "requisitos") == 0
    fill_requirements(folder)
    assert run(folder, "parejas") == 0
    return folder


def test_requirements_sheet_has_the_offers_and_empty_columns(folder):
    assert run(folder, "requisitos") == 0
    assert (folder / "requisitos.csv").read_bytes().startswith(b"\xef\xbb\xbf")
    rows = read_csv(folder / "requisitos.csv")
    assert [row["id"] for row in rows] == ["o0", "o1", "o2"]
    assert rows[0]["titulo"] == "Oferta 0"
    assert "tok-b\ntok-c" in rows[0]["texto"] and "3 a 5 años" in rows[0]["texto"]
    empty = [name for name in rows[0] if name.startswith(("obligatorio_", "deseable_"))]
    assert len(empty) == 9 and not any(rows[0][name] for name in empty)


def test_no_sheet_is_ever_overwritten(sheets):
    names = ("requisitos.csv", *PAIR_FILES)
    fill_sheet(sheets, "arnaldo")
    before = [(sheets / name).read_bytes() for name in names]
    assert run(sheets, "requisitos") == 0
    assert run(sheets, "parejas") == 0
    assert [(sheets / name).read_bytes() for name in names] == before
    (sheets / "propias_felipe.csv").unlink()
    assert run(sheets, "parejas") == 0
    assert not (sheets / "propias_felipe.csv").exists()
    # Con otras parejas, los acuerdos de antes caerían donde no corresponde.
    for name in PAIR_FILES:
        (sheets / name).unlink(missing_ok=True)
    (sheets / "desacuerdos.csv").write_text("x\n")
    assert run(sheets, "parejas") == 0
    assert not any((sheets / name).exists() for name in PAIR_FILES)


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"obligatorio_1": "", "obligatorio_2": ""}, "o1: no tiene requisitos obligatorios"),
        ({"deseable_1": "requisito a"}, "o1: repite"),
        ({"id": "otra"}, "otra"),
    ],
)
def test_pairs_wait_for_complete_requirements(folder, capsys, change, message):
    run(folder, "requisitos")
    fill_requirements(folder)
    rows = read_csv(folder / "requisitos.csv")
    rows[1].update(change)
    write_csv(folder / "requisitos.csv", rows)
    assert run(folder, "parejas") == 1
    assert message in capsys.readouterr().out
    assert not any((folder / name).exists() for name in PAIR_FILES)


def test_both_people_get_the_same_blank_common_sheet_without_personal_data(sheets):
    first = (sheets / "comunes_arnaldo.csv").read_bytes()
    assert first == (sheets / "comunes_felipe.csv").read_bytes()
    assert first.startswith(b"\xef\xbb\xbf")
    text = first.decode("utf-8-sig")
    assert "tok-nombre" not in text and "tok-apellido" not in text
    rows = read_csv(sheets / "comunes_arnaldo.csv")
    assert list(rows[0]) == [
        "pareja", "oferta", "perfil", "requisito", "tipo", "marca", "mismo_rubro", "años",
    ]
    assert len(rows) == 3 * 3
    assert {row["requisito"] for row in rows} == {"Requisito A", "Requisito B", "Requisito C"}
    assert [row["tipo"] for row in rows[:3]] == ["obligatorio", "obligatorio", "deseable"]
    assert not any(row["marca"] or row["mismo_rubro"] or row["años"] for row in rows)


def test_the_rest_goes_to_one_person_each(folder, capsys):
    run(folder, "requisitos")
    fill_requirements(folder)
    capsys.readouterr()
    assert run(folder, "parejas") == 0
    assert "3 las marcan los dos, 3 solo Arnaldo y 3 solo Felipe" in capsys.readouterr().out
    sheets = [{row["pareja"] for row in read_csv(folder / name)} for name in PAIR_FILES[:4]]
    common, _, arnaldo, felipe = sheets
    assert [len(pairs) for pairs in sheets] == [3, 3, 3, 3]
    official = guardado.read(folder / "parejas.jsonl")
    assert common | arnaldo | felipe == {pair["pairId"] for pair in official}
    for pair in official:
        expected = [name for name, pairs in [("arnaldo", arnaldo), ("felipe", felipe)]
                    if pair["pairId"] in pairs | common]
        assert pair["labelers"] == expected


def make_records(occupations=80, copies=3):
    # Diez familias ISCO de ocho ocupaciones: hay cercanas y de las otras.
    offers = [
        {"id": f"o{n}", "occupation": str(n), "isco": f"{10 + n % 10}00"}
        for n in range(occupations)
    ]
    profiles = [
        {**offer, "id": f"p{offer['occupation']}-{copy}"}
        for offer in offers
        for copy in range(copies)
    ]
    return offers, profiles


def test_four_hundred_pairs_half_same_quarter_near_quarter_other():
    offers, profiles = make_records()
    pairs = examen.choose_pairs(offers, profiles, seed=1)
    assert len(pairs) == len({(person["id"], offer["id"]) for person, offer in pairs}) == 400
    kinds = [examen.closeness(person, offer) for person, offer in pairs]
    assert [kinds.count(kind) for kind in ("misma", "cercana", "otra")] == [200, 100, 100]
    per_offer = [sum(offer["id"] == o["id"] for _, offer in pairs) for o in offers]
    assert min(per_offer) >= 3 and max(per_offer) <= 7
    assert examen.choose_pairs(offers[::-1], profiles[::-1], seed=1) == pairs
    assert examen.choose_pairs(offers, profiles, seed=2) != pairs


def test_a_hundred_in_common_and_the_rest_in_halves_by_whole_offers():
    pairs = examen.choose_pairs(*make_records(), seed=1)
    turns = examen.share_out(pairs)
    who = [turns[offer["id"]] for _, offer in pairs]
    assert [who.count(names) for names in (["arnaldo", "felipe"], ["arnaldo"], ["felipe"])] == [
        100, 150, 150,
    ]
    # Cada parte se parece al total: de la misma ocupación, cercanas y de otras.
    for names in (["arnaldo", "felipe"], ["arnaldo"], ["felipe"]):
        kinds = [examen.closeness(*pair) for pair in pairs if turns[pair[1]["id"]] == names]
        shares = [kinds.count(kind) / len(kinds) for kind in examen.SHARES]
        assert shares == pytest.approx(list(examen.SHARES.values()), abs=0.1)


def test_the_notebook_makes_enough_for_the_pairs():
    notebook = Path(examen.__file__).with_name("1_inventar.ipynb").read_text(encoding="utf-8")
    assert f'"EXAM = {examen.OFFERS}\\n"' in notebook
    assert examen.OFFERS * EXAM_PROFILES >= examen.PAIRS * examen.SHARES["misma"]


def test_a_small_trial_takes_the_pairs_there_are():
    offers, profiles = make_records(occupations=2, copies=1)
    assert len(examen.choose_pairs(offers, profiles, seed=1)) == 4


@pytest.mark.parametrize("start", ["=", "+", "-", "@"])
def test_no_cell_becomes_a_formula_and_it_reads_back(tmp_path, start):
    examen.write_sheet(tmp_path / "x.csv", ["a"], [{"a": f"{start}tok"}])
    assert read_csv(tmp_path / "x.csv")[0]["a"] == f"'{start}tok"
    assert examen.read_sheet(tmp_path / "x.csv", ["a"]) == [{"a": f"{start}tok"}]


@pytest.mark.parametrize(
    ("delimiter", "encoding"), [(",", "utf-8"), (";", "cp1252"), (";", "utf-8")]
)
def test_reads_what_sheets_and_excel_save(tmp_path, delimiter, encoding):
    write_csv(tmp_path / "x.csv", [{"años": "ñ", "b": "1"}], delimiter, encoding)
    assert examen.read_sheet(tmp_path / "x.csv", ["años"]) == [{"años": "ñ", "b": "1"}]


def test_a_missing_column_is_named(tmp_path):
    write_csv(tmp_path / "x.csv", [{"a": "1"}])
    with pytest.raises(ValueError, match="marca"):
        examen.read_sheet(tmp_path / "x.csv", ["a", "marca"])


def test_missing_or_wrong_marks_are_listed_and_nothing_is_written(sheets, capsys):
    fill_sheet(sheets, "arnaldo")

    def damage(rows):
        rows[0]["marca"] = ""
        rows[1]["marca"] = "quizás"
        rows[0]["años"] = "mucho"
        rows[3]["mismo_rubro"] = ""
        del rows[5]

    fill_sheet(sheets, "felipe", edit=damage)
    capsys.readouterr()
    assert run(sheets, "comparar") == 1
    output = capsys.readouterr().out
    assert "comunes_felipe.csv, fila 2" in output and "falta la marca" in output
    assert "fila 3" in output and "quizás" in output
    assert "años" in output and "mismo_rubro" in output and "falta la fila" in output
    assert "comunes_arnaldo.csv" not in output and "No se escribió nada" in output
    assert not (sheets / "desacuerdos.csv").exists()


def test_the_common_ones_are_compared_before_marking_the_rest(sheets, capsys):
    fill_sheet(sheets, "arnaldo")
    fill_sheet(sheets, "felipe")
    capsys.readouterr()
    assert run(sheets, "comparar") == 0
    output = capsys.readouterr().out
    assert "9 de 9" in output and "propias_" in output
    # Coincidir en todo es raro: lo más probable es que una sea copia de la otra.
    assert "las mismas respuestas" in output
    assert not (sheets / "examen.jsonl").exists()


def copy_first(rows):
    rows.append({**rows[0], "marca": "no"})


def from_another_sheet(rows):
    rows.append({**rows[0], "pareja": "p999"})


@pytest.mark.parametrize("name", examen.LABELERS)
@pytest.mark.parametrize(
    ("damage", "message"),
    [
        (lambda rows: rows[0].update(marca=""), "falta la marca"),
        (lambda rows: rows.pop(), "falta la fila"),
        (copy_first, "está repetida"),
        (from_another_sheet, "no corresponde"),
    ],
)
def test_the_exam_waits_for_the_ones_of_each_person(sheets, capsys, name, damage, message):
    fill_sheet(sheets, "arnaldo")
    fill_sheet(sheets, "felipe")
    fill_own(sheets)
    fill_sheet(sheets, name, sheet="propias", edit=damage)
    capsys.readouterr()
    assert run(sheets, "unir") == 1
    printed = capsys.readouterr().out
    assert f"propias_{name}.csv" in printed and message in printed
    other = next(each for each in examen.LABELERS if each != name)
    assert f"propias_{other}.csv" not in printed
    assert not (sheets / "examen.jsonl").exists()


@pytest.fixture
def bigger(tmp_path, offer, profile):
    """Con doce parejas en común: 36 marcas."""
    save_exam(tmp_path, offer, profile, occupations=6)
    run(tmp_path, "requisitos")
    fill_requirements(tmp_path)
    run(tmp_path, "parejas")
    return tmp_path


def test_a_blank_sheet_does_not_hide_the_mistakes_of_the_other(bigger, capsys):
    fill_sheet(bigger, "felipe", edit=lambda rows: rows[4].update(marca="quizás"))
    capsys.readouterr()
    assert run(bigger, "comparar") == 1
    lines = capsys.readouterr().out.splitlines()
    # Faltan 36 marcas, 12 rubros y 12 años.
    assert len(lines) == 33 and lines[30] == "comunes_arnaldo.csv: y 30 más."
    assert lines[31].startswith("comunes_felipe.csv, fila 6") and "quizás" in lines[31]
    assert lines[32] == "No se escribió nada."


def test_many_pending_disagreements_are_not_all_listed(bigger, capsys):
    fill_sheet(bigger, "arnaldo")
    fill_sheet(bigger, "felipe", mark="no")
    run(bigger, "comparar")
    capsys.readouterr()
    assert run(bigger, "comparar") == 0
    lines = capsys.readouterr().out.splitlines()
    assert sum(line.startswith("desacuerdos.csv, fila") for line in lines) == 30
    assert "desacuerdos.csv: y 6 más." in lines


def test_equal_sheets_make_the_exam_at_once(sheets, capsys):
    fill_sheet(sheets, "arnaldo", mark=" Cumple ", same="Sí", years="2,5")
    fill_sheet(sheets, "felipe", years="2.5")
    fill_own(sheets)
    assert run(sheets, "unir") == 0
    assert "9 de 9" in capsys.readouterr().out
    lines = result(sheets)
    assert len(lines) == 9 and not (sheets / "desacuerdos.csv").exists()
    first = lines[0]
    assert first["pairId"] == "p001" and first["offerId"] in ("o0", "o1", "o2")
    assert first["profileId"].startswith("p")
    assert first["marks"] == [
        {"requirement": "Requisito A", "kind": "required", "mark": "cumple"},
        {"requirement": "Requisito B", "kind": "required", "mark": "cumple"},
        {"requirement": "Requisito C", "kind": "preferred", "mark": "cumple"},
    ]
    assert (first["sameField"], first["years"], first["level"], first["employerLevel"]) == (
        True, 2.5, 2, 2,
    )


def test_each_pair_takes_the_marks_of_who_had_it(sheets):
    fill_sheet(sheets, "arnaldo", mark="parecido")
    fill_sheet(sheets, "felipe", mark="parecido")
    fill_sheet(sheets, "arnaldo", mark="cumple", sheet="propias")
    fill_sheet(sheets, "felipe", mark="no", sheet="propias")
    assert run(sheets, "unir") == 0
    expected = {
        row["pareja"]: mark
        for sheet, mark in [
            ("comunes_arnaldo.csv", "parecido"),
            ("propias_arnaldo.csv", "cumple"),
            ("propias_felipe.csv", "no"),
        ]
        for row in read_csv(sheets / sheet)
    }
    found = {line["pairId"]: {mark["mark"] for mark in line["marks"]} for line in result(sheets)}
    assert found == {pair: {mark} for pair, mark in expected.items()} and len(found) == 9


def test_the_two_levels_differ_only_in_the_field(sheets):
    for name in examen.LABELERS:
        fill_sheet(sheets, name, same="no")
        fill_sheet(sheets, name, same="no", sheet="propias")
    assert run(sheets, "unir") == 0
    assert {(line["level"], line["employerLevel"]) for line in result(sheets)} == {(0, 3)}


def test_disagreements_are_resolved_together(sheets, capsys):
    fill_sheet(sheets, "arnaldo")

    def differ(rows):
        rows[0]["marca"] = "no"
        rows[0]["mismo_rubro"] = "no"

    fill_sheet(sheets, "felipe", edit=differ)
    fill_own(sheets)
    assert run(sheets, "comparar") == 0
    output = capsys.readouterr().out
    assert "8 de 9" in output and "Kappa de Cohen: 0.00" in output
    assert "las mismas respuestas" not in output and "Listas" not in output
    assert not (sheets / "examen.jsonl").exists()
    path = sheets / "desacuerdos.csv"
    rows = read_csv(path)
    assert [(row["tipo"], row["arnaldo"], row["felipe"], row["acuerdo"]) for row in rows] == [
        ("obligatorio", "cumple", "no", ""),
        ("mismo_rubro", "si", "no", ""),
    ]

    rows[0]["acuerdo"] = "parecido"
    write_csv(path, rows)
    assert run(sheets, "unir") == 0
    assert "fila 3: en acuerdo va si o no" in capsys.readouterr().out
    assert read_csv(path)[0]["acuerdo"] == "parecido"
    assert not (sheets / "examen.jsonl").exists()

    rows[1]["acuerdo"] = "si"
    write_csv(path, rows)
    assert run(sheets, "comparar") == 0
    assert not (sheets / "examen.jsonl").exists()
    assert run(sheets, "unir") == 0
    assert result(sheets)[0]["marks"][0]["mark"] == "parecido"
    # Le queda un "parecido", pero cumple lo deseable y tiene los años.
    assert result(sheets)[0]["level"] == 3


def test_a_later_change_keeps_the_agreements_already_made(sheets):
    fill_sheet(sheets, "arnaldo")
    fill_sheet(sheets, "felipe", edit=lambda rows: rows[0].update(marca="no"))
    fill_own(sheets)
    run(sheets, "comparar")
    path = sheets / "desacuerdos.csv"
    rows = read_csv(path)
    rows[0]["acuerdo"] = "no"
    write_csv(path, rows)
    fill_sheet(sheets, "felipe", edit=lambda rows: [r.update(marca="no") for r in rows[:2]])
    assert run(sheets, "unir") == 0
    assert not (sheets / "examen.jsonl").exists()
    assert [row["acuerdo"] for row in read_csv(path)] == ["no", ""]


def agree_on_all(folder, answer="no"):
    rows = read_csv(folder / "desacuerdos.csv")
    for row in rows:
        row["acuerdo"] = answer if row["tipo"] in ("obligatorio", "deseable") else row["felipe"]
    write_csv(folder / "desacuerdos.csv", rows)


def test_an_agreement_outlives_a_corrected_mark_or_the_sheets_swapped(sheets):
    fill_sheet(sheets, "arnaldo")
    fill_sheet(sheets, "felipe", mark="no")
    fill_own(sheets)
    run(sheets, "comparar")
    agree_on_all(sheets, "parecido")

    fill_sheet(sheets, "arnaldo", mark="no")
    fill_sheet(sheets, "felipe")
    assert run(sheets, "comparar") == 0
    rows = read_csv(sheets / "desacuerdos.csv")
    assert {(row["arnaldo"], row["felipe"], row["acuerdo"]) for row in rows} == {
        ("no", "cumple", "parecido")
    }

    # La primera ahora coincide. Lo acordado queda guardado, por si fue un error.
    fill_sheet(sheets, "felipe", edit=lambda rows: rows[0].update(marca="no"))
    assert run(sheets, "unir") == 0
    assert result(sheets)[0]["marks"][0]["mark"] == "no"
    fill_sheet(sheets, "felipe")
    assert run(sheets, "unir") == 0
    assert result(sheets)[0]["marks"][0]["mark"] == "parecido"


def test_their_own_columns_stay_when_the_sheet_is_rewritten(sheets):
    fill_sheet(sheets, "arnaldo")
    fill_sheet(sheets, "felipe", edit=lambda rows: rows[0].update(marca="no"))
    run(sheets, "comparar")
    path = sheets / "desacuerdos.csv"
    write_csv(path, [{**row, "notas": "lo vimos el lunes"} for row in read_csv(path)])
    fill_sheet(sheets, "felipe", edit=lambda rows: [r.update(marca="no") for r in rows[:2]])
    run(sheets, "comparar")
    assert [row["notas"] for row in read_csv(path)] == ["lo vimos el lunes", ""]


def test_a_changed_or_repeated_disagreement_stops_before_rewriting(sheets, capsys):
    fill_sheet(sheets, "arnaldo")
    fill_sheet(sheets, "felipe", mark="no")
    run(sheets, "comparar")
    agree_on_all(sheets)
    path = sheets / "desacuerdos.csv"
    rows = read_csv(path)
    rows[1] = rows[0]
    rows[2]["requisito"] = "Otra cosa"
    write_csv(path, rows)
    before = path.read_bytes()
    capsys.readouterr()
    assert run(sheets, "comparar") == 1
    printed = capsys.readouterr().out
    assert "desacuerdos.csv, fila 3" in printed and "está repetida" in printed
    assert "desacuerdos.csv, fila 4" in printed and "no corresponde" in printed
    assert path.read_bytes() == before


def test_years_are_shown_with_decimal_comma(sheets):
    fill_sheet(sheets, "arnaldo", years="2,5")
    fill_sheet(sheets, "felipe", years="3")
    run(sheets, "comparar")
    rows = read_csv(sheets / "desacuerdos.csv")
    assert (rows[0]["arnaldo"], rows[0]["felipe"]) == ("2,5", "3,0")


def test_open_cases_go_apart_without_a_level(sheets, capsys):
    for name in examen.LABELERS:
        fill_sheet(sheets, name, years="0")
        fill_sheet(sheets, name, years="0", sheet="propias")
    assert run(sheets, "unir") == 0
    assert result(sheets) == []
    undecided = read_csv(sheets / "sin_nivel.csv")
    assert len(undecided) == 9 and "0.0 años" in undecided[0]["motivo"]
    assert "9 parejas quedaron sin nivel" in capsys.readouterr().out


def test_kappa():
    assert examen.kappa(["a", "a", "b", "b"], ["a", "a", "b", "b"]) == 1
    assert examen.kappa(["a", "a", "b", "b"], ["a", "b", "a", "b"]) == 0
    assert examen.kappa(["a", "a"], ["a", "a"]) is None


def test_a_missing_file_is_explained(tmp_path, capsys):
    assert run(tmp_path, "requisitos") == 1
    assert "1_inventar" in capsys.readouterr().out
    assert run(tmp_path, "unir") == 1
    assert "parejas.jsonl" in capsys.readouterr().out


@pytest.mark.parametrize(
    "name",
    ["comunes_felipe - comunes_felipe.csv", "comunes_felipe (1).csv", "Copia de Comunes_Felipe.CSV"],
)
def test_a_sheet_saved_with_another_name_stops_everything(sheets, capsys, name):
    fill_sheet(sheets, "arnaldo")
    fill_sheet(sheets, "felipe")
    (sheets / name).write_bytes((sheets / "comunes_felipe.csv").read_bytes())
    capsys.readouterr()
    assert run(sheets, "comparar") == 1
    printed = capsys.readouterr().out
    assert f"sobra {name}" in printed and "tiene que llamarse comunes_felipe.csv" in printed
    # También si la del nombre bueno no está.
    (sheets / "comunes_felipe.csv").unlink()
    assert run(sheets, "comparar") == 1
    assert f"sobra {name}" in capsys.readouterr().out


@pytest.mark.parametrize(
    ("sheet", "step"),
    [("requisitos", "parejas"), ("desacuerdos", "comparar"), ("propias_felipe", "unir")],
)
def test_every_sheet_is_checked_for_other_names(sheets, capsys, sheet, step):
    fill_sheet(sheets, "arnaldo")
    fill_sheet(sheets, "felipe", mark="no" if sheet == "desacuerdos" else "cumple")
    fill_own(sheets)
    (sheets / f"{sheet} - {sheet}.csv").write_text("x\n")
    if sheet == "requisitos":
        for name in PAIR_FILES:
            (sheets / name).unlink()
    capsys.readouterr()
    assert run(sheets, step) == 1
    assert f"sobra {sheet} - {sheet}.csv" in capsys.readouterr().out


@pytest.fixture
def accented(folder):
    assert run(folder, "requisitos") == 0
    rows = read_csv(folder / "requisitos.csv")
    for row in rows:
        row["obligatorio_1"] = "Inglés ≥ B2"
    write_csv(folder / "requisitos.csv", rows)
    assert run(folder, "parejas") == 0
    return folder


def save_without_utf8(path, encoding):
    text = path.read_bytes().decode("utf-8-sig")
    path.write_bytes(text.encode(encoding, errors="replace"))


# Como "CSV", "CSV (MS-DOS)" y "CSV (Macintosh)" en Excel.
ENCODINGS = ["cp1252", "cp850", "mac_roman"]


@pytest.mark.parametrize("encoding", ENCODINGS)
def test_a_sheet_saved_without_utf8_is_not_blamed_on_the_person(accented, capsys, encoding):
    fill_sheet(accented, "arnaldo")
    fill_sheet(accented, "felipe")
    save_without_utf8(accented / "comunes_felipe.csv", encoding)
    capsys.readouterr()
    assert run(accented, "comparar") == 1
    printed = capsys.readouterr().out
    assert "comunes_felipe.csv" in printed and "CSV UTF-8" in printed
    assert ("«Inglés ≥ B2»" in printed) == (encoding == "cp1252")
    assert "No cambies" not in printed and "falta" not in printed


@pytest.mark.parametrize("encoding", ENCODINGS)
def test_agreements_saved_without_utf8_are_not_thrown_away(accented, capsys, encoding):
    fill_sheet(accented, "arnaldo")
    fill_sheet(accented, "felipe", mark="no", years="5")
    run(accented, "comparar")
    path = accented / "desacuerdos.csv"
    agree_on_all(accented)
    save_without_utf8(path, encoding)
    before = path.read_bytes()
    capsys.readouterr()
    assert run(accented, "comparar") == 1
    printed = capsys.readouterr().out
    assert "CSV UTF-8" in printed and "No cambies" not in printed
    assert path.read_bytes() == before


def test_too_few_offers_or_profiles_are_said_without_stopping(folder, capsys):
    assert run(folder, "requisitos") == 0
    printed = capsys.readouterr().out
    assert "3 ofertas de 80" in printed and "3 perfiles de 240" in printed
    # Se sigue diciendo aunque la planilla ya exista.
    assert run(folder, "requisitos") == 0
    assert "3 ofertas de 80" in capsys.readouterr().out


def test_without_profiles_the_offers_sheet_is_still_made(folder, capsys):
    (folder / "perfiles.jsonl").unlink()
    assert run(folder, "requisitos") == 0
    assert "0 perfiles de 240" in capsys.readouterr().out
    assert (folder / "requisitos.csv").exists()


def test_a_complete_set_gives_no_warning(tmp_path, offer, profile, capsys):
    save_exam(tmp_path, offer, profile, occupations=80, copies=3)
    assert run(tmp_path, "requisitos") == 0
    assert "Aviso" not in capsys.readouterr().out

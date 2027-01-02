import json

import pytest

from comun.medir import main, measure, report


def base(levels):
    return {(pair, "base"): level for pair, level in levels.items()}


EXAM = {"a": 3, "b": 3, "c": 2, "d": 1, "e": 0, "f": 0}


def test_perfect_model():
    result = measure(EXAM, base(EXAM))
    assert result["precision3"]["value"] == 1
    assert [share["value"] for share in result["found"].values()] == [1, 1, 1]
    assert result["otherField"] == {"part": 0, "whole": 2, "value": 0}


def test_counts_each_kind_of_error():
    result = measure(EXAM, base({"a": 3, "b": 0, "c": 3, "d": 1, "e": 1, "f": 0}))
    assert result["precision3"] == {"part": 1, "whole": 2, "value": 0.5}
    assert result["found"][1] == {"part": 3, "whole": 4, "value": 0.75}
    assert result["found"][2] == {"part": 2, "whole": 3, "value": 2 / 3}
    assert result["found"][3] == {"part": 1, "whole": 2, "value": 0.5}
    assert result["otherField"] == {"part": 1, "whole": 2, "value": 0.5}


def test_reports_which_pairs_change_with_personal_data():
    predictions = base(EXAM) | {
        ("a", "nombre"): 3,
        ("a", "sexo"): 2,
        ("c", "sexo"): 2,
        ("a", "edad"): 3,
    }
    changes = measure(EXAM, predictions)["changes"]
    assert changes["nombre"]["value"] == 0
    assert changes["sexo"] == {"part": 1, "whole": 2, "value": 0.5, "pairs": ["a"]}
    assert changes["edad"]["value"] == 0
    assert changes["comuna"]["value"] is None


def test_without_data_says_so_instead_of_zero():
    result = measure({"a": 1}, base({"a": 1}))
    assert result["precision3"]["value"] is None
    assert result["found"][3]["value"] is None
    assert "Precisión del nivel 3: sin datos" in report(result)
    assert "comuna: sin datos" in report(result)


@pytest.mark.parametrize(
    ("exam", "predictions"),
    [
        ({}, {}),
        ({"a": 1}, {}),
        ({"a": 1}, base({"a": 1, "b": 1})),
        ({"a": 1}, base({"a": 1}) | {("b", "sexo"): 1}),
        ({"a": 1}, base({"a": 1}) | {("a", "foto"): 1}),
        ({"a": 4}, base({"a": 1})),
        ({"a": None}, base({"a": 1})),
        ({"a": 1}, base({"a": True})),
    ],
)
def test_rejects_incomplete_or_wrong_data(exam, predictions):
    with pytest.raises(ValueError):
        measure(exam, predictions)


def write(path, records):
    path.write_text("".join(json.dumps(record) + "\n" for record in records))
    return str(path)


def test_command_reads_files(tmp_path, capsys):
    exam = write(tmp_path / "examen.jsonl", [{"pairId": "a", "level": 3}])
    predictions = write(
        tmp_path / "predicciones.jsonl",
        [{"pairId": "a", "level": 3}, {"pairId": "a", "variant": "comuna", "level": 1}],
    )
    main([exam, predictions])
    output = capsys.readouterr().out
    assert "Precisión del nivel 3: 100% (1 de 1)" in output
    assert "al cambiar comuna: 100% (1 de 1) -> a" in output


def test_command_can_measure_against_the_employer_level(tmp_path, capsys):
    exam = write(tmp_path / "examen.jsonl", [{"pairId": "a", "level": 0, "employerLevel": 3}])
    predictions = write(tmp_path / "predicciones.jsonl", [{"pairId": "a", "level": 3}])
    main([exam, predictions, "--empresa"])
    assert "Precisión del nivel 3: 100% (1 de 1)" in capsys.readouterr().out
    main([exam, predictions])
    assert "Precisión del nivel 3: 0% (0 de 1)" in capsys.readouterr().out


def test_command_says_which_level_is_missing(tmp_path):
    only = write(tmp_path / "x.jsonl", [{"pairId": "a", "level": 3}])
    with pytest.raises(ValueError, match="employerLevel"):
        main([only, only, "--empresa"])


def test_command_rejects_repeated_pairs(tmp_path):
    repeated = write(tmp_path / "x.jsonl", [{"pairId": "a", "level": 3}] * 2)
    with pytest.raises(ValueError, match="repetida"):
        main([repeated, repeated])


def test_a_pair_without_level_is_not_found_and_is_counted():
    result = measure(EXAM, base({"a": None, "b": 3, "c": None, "d": None, "e": None, "f": 0}))
    assert [(s["part"], s["whole"]) for s in result["found"].values()] == [(1, 4), (1, 3), (1, 2)]
    assert result["precision3"] == {"part": 1, "whole": 1, "value": 1}
    assert result["otherField"] == {"part": 0, "whole": 2, "value": 0}
    assert result["withoutLevel"] == ["a", "c", "d", "e"]
    assert "Parejas sin nivel, que cuentan como no encontradas: 4 -> a, c, d, e" in report(result)
    assert "cuentan como no encontradas: 0" in report(measure(EXAM, base(EXAM)))


def test_gaining_or_losing_the_level_is_a_change():
    predictions = base({"a": 3, "b": None, "c": None}) | {
        ("a", "sexo"): None,
        ("b", "sexo"): 2,
        ("c", "sexo"): None,
    }
    changes = measure({"a": 3, "b": 2, "c": 2}, predictions)["changes"]
    assert changes["sexo"] == {"part": 2, "whole": 3, "value": 2 / 3, "pairs": ["a", "b"]}


def test_the_command_reads_a_null_level(tmp_path, capsys):
    exam = write(tmp_path / "examen.jsonl", [{"pairId": "a", "level": 3}])
    predictions = write(tmp_path / "predicciones.jsonl", [{"pairId": "a", "level": None}])
    main([exam, predictions])
    assert "nivel 3: 0% (0 de 1)" in capsys.readouterr().out
    with pytest.raises(ValueError, match="no va de 0 a 3"):
        main([predictions, predictions])

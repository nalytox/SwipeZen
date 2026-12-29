from pathlib import Path


def test_there_are_30_cases_and_none_is_answered():
    text = (Path(__file__).resolve().parents[1] / "comun" / "CASOS.md").read_text(encoding="utf-8")
    cases = text.split("\n## Caso ")[1:]
    assert [int(case.split("\n", 1)[0]) for case in cases] == list(range(1, 31))
    assert all(case.rstrip(" -\n").endswith("|---|---|\n| | |") for case in cases)

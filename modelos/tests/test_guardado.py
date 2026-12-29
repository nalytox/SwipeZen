import json

import pytest

from comun import guardado


def build(item, answer):
    if answer.get("ok") is not True:
        raise ValueError("no sirve")
    return {"value": item["id"]}


def messages(item):
    return item["id"]


ITEMS = [{"id": letter} for letter in "abc"]


def test_saves_each_valid_example_and_skips_what_is_done(tmp_path):
    output, asked = tmp_path / "x.jsonl", []

    def generate(batch, seed):
        asked.extend(batch)
        return ['{"ok": true}'] * len(batch)

    guardado.append(output, {"id": "a", "value": "previo"})
    records = guardado.run(ITEMS, output, messages, build, generate, seed=1, batch_size=2)
    assert asked == ["b", "c"]
    assert [record["value"] for record in records] == ["previo", "b", "c"]


def test_a_cut_keeps_what_was_saved(tmp_path):
    output = tmp_path / "x.jsonl"

    def cut_on_third(batch, seed):
        if batch == ["c"]:
            raise KeyboardInterrupt
        return ['{"ok": true}']

    with pytest.raises(KeyboardInterrupt):
        guardado.run(ITEMS, output, messages, build, cut_on_third, seed=1, batch_size=1)
    assert [record["id"] for record in guardado.read(output)] == ["a", "b"]


def test_a_half_written_line_is_dropped(tmp_path):
    output = tmp_path / "x.jsonl"
    output.write_text('{"id": "a"}\n{"id": "b')
    assert guardado.read(output) == [{"id": "a"}]
    guardado.append(output, {"id": "b"})
    assert guardado.read(output) == [{"id": "a"}, {"id": "b"}]


def test_unusual_line_breaks_inside_a_text_survive(tmp_path):
    output = tmp_path / "x.jsonl"
    guardado.append(output, {"id": "a\u2028b\nc"})
    assert guardado.read(output) == [{"id": "a\u2028b\nc"}]


def test_retries_with_another_seed_and_writes_down_what_failed(tmp_path):
    output, seeds = tmp_path / "x.jsonl", []

    def generate(batch, seed):
        seeds.append(seed)
        first_time = len(seeds) == 1
        return ["sin json" if first_time or name == "c" else 'Va: {"ok": true} fin' for name in batch]

    records = guardado.run(ITEMS, output, messages, build, generate, seed=1, batch_size=3)
    assert [record["id"] for record in records] == ["a", "b"]
    assert len(set(seeds)) == 3
    errors = guardado.read(tmp_path / "x.errores.jsonl")
    assert errors == [{"id": "c", "error": "la respuesta no trae JSON"}]


def test_the_same_seed_repeats_the_same_calls(tmp_path):
    def seeds_of(name):
        seen = []

        def generate(batch, seed):
            seen.append(seed)
            return ['{"ok": true}'] * len(batch)

        guardado.run(ITEMS, tmp_path / name, messages, build, generate, seed=7, batch_size=1)
        return seen

    assert seeds_of("1") == seeds_of("2")


@pytest.mark.parametrize("text", ["", "nada", '{"a": '])
def test_broken_json_is_a_value_error(text):
    with pytest.raises(ValueError):
        guardado.parse_json(text)


def test_reads_json_inside_a_fence():
    assert guardado.parse_json('```json\n{"a": 1}\n```') == json.loads('{"a": 1}')


def test_a_cut_inside_an_accent_is_dropped(tmp_path):
    output = tmp_path / "x.jsonl"
    whole = '{"id": "á"}\n'.encode()
    output.write_bytes(whole + '{"id": "é'.encode()[:-1])
    assert guardado.read(output) == [{"id": "á"}]
    assert output.read_bytes() == whole


def test_a_new_run_does_not_repeat_the_seeds_that_failed(tmp_path):
    output, seeds = tmp_path / "x.jsonl", []

    def always_fails(batch, seed):
        seeds.append(seed)
        return ["sin json"] * len(batch)

    for _ in range(3):
        guardado.run(ITEMS, output, messages, build, always_fails, seed=1, batch_size=3)
    assert len(seeds) == len(set(seeds)) == 9

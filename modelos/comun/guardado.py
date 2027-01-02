"""Archivos JSONL que crecen de a una línea, para retomar si Colab se corta."""

import json
import os
import zlib
from collections import Counter
from pathlib import Path


def read(path):
    path = Path(path)
    if not path.exists():
        return []
    # Se lee en bytes porque un corte puede caer a mitad de una tilde. Y no se usa splitlines():
    # también corta en U+2028 y otros que Qwen puede escribir dentro de un texto.
    content = path.read_bytes()
    *lines, half = content.split(b"\n")
    if half:
        # Un corte a mitad de escritura deja la última línea sin salto: se descarta y se rehace.
        os.truncate(path, len(content) - len(half))
    return [json.loads(line.decode("utf-8")) for line in lines if line.strip()]


def append(path, record):
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("a", encoding="utf-8") as file:
        file.write(json.dumps(record, ensure_ascii=False) + "\n")
        file.flush()
        os.fsync(file.fileno())


def parse_json(text):
    """Primer objeto JSON de la respuesta: a veces viene entre ``` o con una frase antes."""
    start = text.find("{")
    if start < 0:
        raise ValueError("la respuesta no trae JSON")
    value, _ = json.JSONDecoder().raw_decode(text[start:])
    return value


def run(items, output, messages, build, generate, seed, batch_size=4, attempts=3):
    """Genera lo que falta en `output` y guarda cada ejemplo válido apenas sale.

    `messages(item)` arma el prompt. `build(item, respuesta)` devuelve el registro o lanza
    ValueError si no cumple. Lo que falla en todos los intentos queda anotado en un archivo
    .errores.jsonl, y se vuelve a intentar en la corrida siguiente con otras semillas.
    """
    output = Path(output)
    errors_file = output.with_suffix(".errores.jsonl")
    failed_runs = Counter(record["id"] for record in read(errors_file))
    done = {record["id"] for record in read(output)}
    pending = [item for item in items if item["id"] not in done]
    failed = 0
    for start in range(0, len(pending), batch_size):
        batch = pending[start : start + batch_size]
        errors = {}
        for attempt in range(attempts):
            key = "|".join(
                f"{item['id']}#{failed_runs[item['id']] * attempts + attempt}" for item in batch
            )
            answers = generate([messages(item) for item in batch], seed + zlib.crc32(key.encode()))
            left = []
            for item, answer in zip(batch, answers, strict=True):
                try:
                    append(output, {"id": item["id"], **build(item, parse_json(answer))})
                except ValueError as error:
                    errors[item["id"]] = str(error)
                    left.append(item)
            batch = left
            if not batch:
                break
        for item in batch:
            append(errors_file, {"id": item["id"], "error": errors[item["id"]]})
        failed += len(batch)
        print(f"{output.name}: {min(start + batch_size, len(pending))} de {len(pending)}, {failed} con error")
    return read(output)

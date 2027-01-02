"""Cuenta la revisión a mano de las marcas de Qwen.

    python -m comun.revisar

La planilla la deja comun/2_etiquetar.ipynb. En `correcta` va si o no.
"""

import argparse
from collections import Counter
from pathlib import Path

from comun import examen, guardado
from comun.niveles import MARKS

SHEET = "revision.csv"
# La lista oficial: así se nota si alguien borra una fila o cambia una marca.
ROWS = "revision.jsonl"
COLUMNS = ["pareja", "aviso", "perfil", "requisito", "marca", "cita", "correcta"]
FIXED = ("pareja", "requisito", "marca")


def _line(text):
    # En una sola línea: Excel puede cambiar los saltos y después la fila no calzaría.
    return " ".join(text.split())


def write_review(folder, pairs, labels):
    """Una fila por requisito de cada pareja de `labels`. `pairs`: {id: pareja de make_pairs}."""
    path = folder / SHEET
    if path.exists():
        print("Ya existe y no se toca, para no perder lo revisado:", path)
        return
    rows = []
    for label in labels:
        pair = pairs[label["id"]]
        shared = {
            "pareja": label["id"],
            "aviso": f"{pair['offer']['title']}\n{examen.offer_text(pair['offer'])}",
            "perfil": examen.profile_text(pair["profile"]),
        }
        rows += [
            {**shared, "requisito": _line(requirement["text"]), "marca": mark["mark"],
             "cita": _line(mark["evidence"]), "correcta": ""}
            for requirement, mark in zip(pair["requirements"], label["marks"], strict=True)
        ]
    examen.write_lines(folder / ROWS, [{name: row[name] for name in FIXED} for row in rows])
    examen.write_sheet(path, COLUMNS, rows)
    print(path)


def _review(folder):
    """{marca: [bien, revisadas]} y los problemas, fila por fila."""
    official = guardado.read(folder / ROWS)
    if not official:
        raise FileNotFoundError(f"Falta {folder / ROWS}. Corre antes comun/2_etiquetar.ipynb.")
    left = Counter(tuple(record[name] for name in FIXED) for record in official)
    counts, problems = {mark: [0, 0] for mark in MARKS}, []
    for number, row in enumerate(examen.read_sheet(folder / SHEET, COLUMNS), 2):
        if not any(value.strip() for value in row.values()):
            continue
        pair, text, mark = (row[name].strip() for name in FIXED)
        where = f"{SHEET}, fila {number} ({pair}, «{text}»)"
        if not left[pair, text, mark]:
            lost = [
                original
                for other, original, own in +left
                if (other, own) == (pair, mark) and examen.lost_characters(text, original)
            ]
            if not lost:
                problems.append(f"{where}: no corresponde. No cambies pareja, requisito ni marca")
                continue
            problems.append(f"{where}: {examen.utf8_hint(lost[0])}")
            text = lost[0]
        left[pair, text, mark] -= 1
        answer = examen.word(row["correcta"])
        if answer in examen.ANSWERS:
            counts[mark][0] += answer == "si"
            counts[mark][1] += 1
        elif answer:
            problems.append(f"{where}: {row['correcta']!r} no es si ni no")
        else:
            problems.append(f"{where}: falta correcta")
    problems += [f"{SHEET}: falta la fila de {pair}, «{text}»" for pair, text, _ in left.elements()]
    return counts, problems


def _share(right, total):
    return f"{right} de {total} ({right / total:.0%})" if total else "sin datos"


def main(arguments=None):
    parser = argparse.ArgumentParser(description="Cuenta la revisión de las marcas de Qwen.")
    parser.add_argument("--carpeta", type=Path, default=Path("datos") / "entrenamiento")
    options = parser.parse_args(arguments)
    try:
        counts, problems = _review(options.carpeta)
    except (FileNotFoundError, ValueError) as error:
        print(error)
        return 1
    right, total = (sum(column) for column in zip(*counts.values(), strict=True))
    if problems:
        print("\n".join(problems))
        print(f"Hay {len(problems)} problemas: las cuentas de abajo todavía no están completas.")
    print(f"Marcas bien: {_share(right, total) if total else '0 de 0'}")
    for mark, (own_right, own_total) in counts.items():
        print(f"  {mark}: {_share(own_right, own_total)}")
    print(
        "Sirven si coinciden con Qwen tanto como entre ustedes (docs/AFINIDAD.md): compara con el "
        "porcentaje de marcas que muestra python -m comun.examen comparar."
    )
    return 1 if problems else 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Lo que comun/medir.py no mide: cada requisito, los niveles 2 y 3, y los errores a leer."""

import random

from comun.niveles import MARKS, MEETS
from empresa.datos import real_level

# Los años se consideran iguales si difieren en medio año o menos.
YEARS_TOLERANCE = 0.5
FALSE_MEETS = "dijo cumple y era"


def compare(items, predictions):
    """Filas por requisito, niveles (real, del modelo) y cuánto coinciden rubro, años y experiencias.

    `experiences` son (las que acertó, las que dijo, las que había).
    """
    rows, levels, same_field, years = [], [], 0, 0
    hits, said, wanted = 0, 0, 0
    for item, found in zip(items, predictions, strict=True):
        for requirement, real, quoted, mark, evidence, value in zip(
            item["requirements"], item["marks"], item["quoted"],
            found.marks, found.chosen, found.values, strict=True,
        ):
            rows.append({
                "pair": item["id"],
                "requirement": requirement["text"],
                "real": real,
                "predicted": mark,
                "evidence": evidence.text if evidence else None,
                "value": value,
                "quoted": quoted,
            })
        levels.append((real_level(item), found.result.level))
        same_field += item["same_field"] == found.same_field
        years += abs(item["years"] - found.years) <= YEARS_TOLERANCE
        hits += len(set(item["relevant"]) & set(found.relevant))
        said += len(found.relevant)
        wanted += len(item["relevant"])
    extra = {
        "same_field": (same_field, len(items)),
        "years": (years, len(items)),
        "experiences": (hits, said, wanted),
    }
    return rows, levels, extra


def _share(part, whole):
    return {"part": part, "whole": whole, "value": part / whole if whole else None}


def measure(rows, levels):
    confusion = {real: dict.fromkeys(MARKS, 0) for real in MARKS}
    for row in rows:
        confusion[row["real"]][row["predicted"]] += 1
    said = {mark: sum(confusion[real][mark] for real in MARKS) for mark in MARKS}
    precision = {mark: _share(confusion[mark][mark], said[mark]) for mark in MARKS}
    recall = {mark: _share(confusion[mark][mark], sum(confusion[mark].values())) for mark in MARKS}
    known = [(real, found) for real, found in levels if real is not None and found is not None]
    level_precision = {}
    for threshold in (2, 3):
        # Como en comun/medir.py, los niveles van uno dentro del otro: el filtro 2 muestra el 3.
        shown = [real for real, found in known if found >= threshold]
        level_precision[threshold] = _share(sum(real >= threshold for real in shown), len(shown))
    return {
        "confusion": confusion,
        "precision": precision,
        "recall": recall,
        "false_meets": _share(said[MEETS] - confusion[MEETS][MEETS], said[MEETS]),
        "level_precision": level_precision,
        "without_level": len(levels) - len(known),
    }


def _text(share):
    if share["value"] is None:
        return "sin datos"
    return f"{share['value']:.0%} ({share['part']} de {share['whole']})"


def report(result):
    lines = [
        f"Cumple falsos: {_text(result['false_meets'])}",
        "",
        "Confusión (filas: lo que era; columnas: lo que dijo el modelo)",
        f"{'':10}" + "".join(f"{mark:>10}" for mark in MARKS),
    ]
    lines += [
        f"{real:10}" + "".join(f"{result['confusion'][real][mark]:>10}" for mark in MARKS)
        for real in MARKS
    ]
    lines.append("")
    for mark in MARKS:
        lines.append(
            f"{mark}: precisión {_text(result['precision'][mark])}, "
            f"cobertura {_text(result['recall'][mark])}"
        )
    lines.append("")
    for threshold, share in result["level_precision"].items():
        lines.append(f"Precisión del nivel {threshold}: {_text(share)}")
    lines.append(f"Parejas sin nivel, que no cuentan en las dos líneas de arriba: {result['without_level']}")
    return "\n".join(lines)


def full_report(items, predictions):
    rows, levels, extra = compare(items, predictions)
    lines = [report(measure(rows, levels))]
    for name, key in (("Mismo rubro", "same_field"), ("Años de experiencia", "years")):
        lines.append(f"{name}, coincide con la etiqueta: {_text(_share(*extra[key]))}")
    hits, said, wanted = extra["experiences"]
    lines.append(
        f"Experiencias que cuentan: precisión {_text(_share(hits, said))}, "
        f"cobertura {_text(_share(hits, wanted))}"
    )
    return "\n".join(lines), rows


def errors(rows):
    """Errores agrupados por tipo. Van primero los "cumple" falsos, el peor."""
    grouped = {}
    for row in rows:
        if row["real"] != row["predicted"]:
            kind = f"dijo {row['predicted']} y era {row['real']}"
            grouped.setdefault(kind, []).append(row)
    order = sorted(grouped, key=lambda k: (not k.startswith(FALSE_MEETS), -len(grouped[k]), k))
    return {kind: grouped[kind] for kind in order}


def sample_errors(grouped, count, seed):
    """Hasta `count` errores, repartidos por turnos para que aparezcan todos los tipos."""
    shuffled = {
        kind: random.Random(seed).sample(rows, len(rows)) for kind, rows in grouped.items()
    }
    chosen = {kind: [] for kind in grouped}
    left = min(count, sum(map(len, grouped.values())))
    while left:
        for kind, rows in shuffled.items():
            if left and rows:
                chosen[kind].append(rows.pop())
                left -= 1
    return chosen


def show_errors(grouped):
    lines = []
    for kind, rows in grouped.items():
        lines.append(f"\n## {kind} ({len(rows)})")
        for row in rows:
            lines.append(
                f"- {row['pair']} | pide: {row['requirement']}\n"
                f"  el modelo miró: {row['evidence'] or '(nada)'}\n"
                f"  la etiqueta citó: {row['quoted'] or '(nada)'}"
            )
    return "\n".join(lines)

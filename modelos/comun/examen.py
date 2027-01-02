"""Arma la planilla del examen y junta las dos respuestas.

    python -m comun.examen requisitos
    python -m comun.examen parejas
    python -m comun.examen comparar
    python -m comun.examen unir

Ninguna IA propone requisitos ni marcas: los ponen Arnaldo y Felipe.
"""

import argparse
import csv
import hashlib
import io
import json
from collections import Counter
from datetime import date
from pathlib import Path

from comun import guardado
from comun.etiquetar import visible_profile
from comun.inventar import EXAM_PROFILES, TODAY
from comun.niveles import (
    MARKS,
    REQUIRED_YEARS,
    Undecided,
    employer_level,
    level_from_marks,
    years_worked,
)

SEED = 20261226
PAIRS = 400
# De esas, las que marcan los dos por separado, para ver cuánto coinciden. El resto se reparte.
COMMON = 100
# Las del examen en comun/1_inventar.ipynb.
OFFERS = 80
# Mitad de la misma ocupación, un cuarto de cercanas y un cuarto de otras.
SHARES = {"misma": 0.5, "cercana": 0.25, "otra": 0.25}
LABELERS = ("arnaldo", "felipe")

REQUIRED, PREFERRED = "obligatorio", "deseable"
KINDS = {REQUIRED: "required", PREFERRED: "preferred"}
SLOTS = {REQUIRED: 6, PREFERRED: 3}
FIELD, YEARS = "mismo_rubro", "años"
ANSWERS = ("si", "no")

PAIR_COLUMNS = ["pareja", "oferta", "perfil", "requisito", "tipo", "marca", FIELD, YEARS]
DIFFERENCE_COLUMNS = ["pareja", "tipo", "requisito", "oferta", "perfil", *LABELERS, "acuerdo"]
# Excel y Sheets toman como fórmula una celda que empieza así.
FORMULA_STARTS = ("=", "+", "-", "@", "\t", "\r")
# Una planilla en blanco tiene cientos.
SHOWN_PROBLEMS = 30


def write_sheet(path, columns, rows):
    draft = path.with_name(path.name + ".borrador")
    with draft.open("w", encoding="utf-8-sig", newline="") as file:
        writer = csv.DictWriter(file, columns, delimiter=";")
        writer.writeheader()
        for row in rows:
            writer.writerow({name: _escape(str(value)) for name, value in row.items()})
    # Recién toma su nombre cuando está completo: un corte no deja una planilla a medias.
    draft.replace(path)


def _escape(text):
    return f"'{text}" if text.startswith(FORMULA_STARTS) else text


def _unescape(text):
    return text[1:] if text[:1] == "'" and text[1:].startswith(FORMULA_STARTS) else text


def other_names(path):
    """Los .csv con el nombre de `path` adentro: Sheets y Drive suben copias con otro nombre."""
    stem = path.stem.casefold()
    return sorted(
        other.name
        for other in path.parent.glob("*")
        if other.suffix.lower() == ".csv" and other.name != path.name
        and stem in other.stem.casefold()
    )


def lost_characters(text, original):
    """Al guardar sin UTF-8, lo que no cabe queda como "?"."""
    return (
        text != original
        and len(text) == len(original)
        and all(new in (old, "?") for new, old in zip(text, original, strict=True))
    )


def utf8_hint(original):
    return (
        f"trae '?' donde va «{original}». Se guardó sin UTF-8: corrige el texto y guárdala "
        "como «CSV UTF-8»"
    )


def read_sheet(path, columns):
    """Lee lo que dejan Excel (con ";", a veces sin UTF-8) y Google Sheets (con ",")."""
    others = other_names(path)
    if others:
        raise ValueError(
            f"En {path.parent} sobra {', '.join(others)}. La planilla tiene que llamarse "
            f"{path.name}: deja una sola, con ese nombre."
        )
    content = _existing(path, "¿Corriste el paso anterior?").read_bytes()
    try:
        text = content.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = content.decode("cp1252")
    delimiter = ";" if ";" in text.split("\n", 1)[0] else ","
    reader = csv.DictReader(io.StringIO(text, newline=""), delimiter=delimiter)
    absent = [column for column in columns if column not in (reader.fieldnames or [])]
    if absent:
        raise ValueError(f"{path.name} no trae las columnas {absent}")
    return [
        {name: _unescape(value or "") for name, value in row.items() if name is not None}
        for row in reader
    ]


def _existing(path, hint):
    if not path.exists():
        raise FileNotFoundError(f"Falta {path}. {hint}")
    return path


def _records(folder, name):
    records = guardado.read(_existing(folder / name, "Corre antes 1_inventar.ipynb."))
    if not records:
        raise ValueError(f"{folder / name} está vacío. Corre antes 1_inventar.ipynb.")
    return records


def offer_text(offer):
    parts = [
        ("Experiencia pedida", offer["experienceLevel"]),
        ("Estudios", offer["educationLevel"]),
        ("Idioma", offer["language"]),
        ("Resumen", offer["summary"]),
        ("Experiencia", offer["sectionExperience"]),
        ("Perfil", offer["sectionProfile"]),
        ("Tareas", offer["sectionResponsibilities"]),
    ]
    return "\n".join(f"{label}: {value}" for label, value in parts if value)


def profile_text(profile):
    profile = visible_profile(profile)
    lines = [
        f"Profesión: {profile['profession'] or 'sin datos'}",
        f"Área de interés: {profile['areaOfInterest'] or 'sin datos'}",
        f"Habilidades: {', '.join(profile['skills']) or 'ninguna'}",
        "Experiencias:" if profile["experiences"] else "Experiencias: ninguna",
    ]
    for job in profile["experiences"]:
        years = years_worked([job], date.fromisoformat(TODAY))
        lines.append(
            f"* {job['position']} en {job['company']}, {job['startDate']} a "
            f"{job['endDate'] or 'hoy'} ({str(years).replace('.', ',')} años)"
        )
        if job["description"]:
            lines.append(f"  {job['description']}")
    lines.append("Estudios:" if profile["educations"] else "Estudios: ninguno")
    for study in profile["educations"]:
        name = ", ".join(filter(None, [study["degree"], study["field"], study["institution"]]))
        lines.append(f"* {name} ({study['status']})")
    return "\n".join(lines)


def _warn_if_few(folder):
    offers = len(guardado.read(folder / "ofertas.jsonl"))
    profiles = len(guardado.read(folder / "perfiles.jsonl"))
    if offers < OFFERS or profiles < OFFERS * EXAM_PROFILES:
        print(
            f"Aviso: hay {offers} ofertas de {OFFERS} y {profiles} perfiles de "
            f"{OFFERS * EXAM_PROFILES}. Son {EXAM_PROFILES} perfiles por ocupación: corre de "
            "nuevo 1_inventar.ipynb antes de armar las parejas."
        )


def make_requirements_sheet(folder):
    _warn_if_few(folder)
    path = folder / "requisitos.csv"
    if path.exists():
        print(f"{path} ya existe y no se toca.")
        return 0
    slots = [f"{kind}_{n}" for kind, count in SLOTS.items() for n in range(1, count + 1)]
    rows = [
        {"id": r["id"], "titulo": r["offer"]["title"], "texto": offer_text(r["offer"])}
        for r in sorted(_records(folder, "ofertas.jsonl"), key=lambda r: r["id"])
    ]
    write_sheet(path, ["id", "titulo", "texto", *slots], rows)
    print(f"{path}: {len(rows)} ofertas por completar.")
    return 0


def _read_requirements(folder, offers):
    """{oferta: [(tipo, requisito)]}, con los problemas de la planilla juntos en un error."""
    rows = read_sheet(folder / "requisitos.csv", ["id", "obligatorio_1"])
    found, problems = {}, []
    for number, row in enumerate(rows, 2):
        if not any(value.strip() for value in row.values()):
            continue
        offer = row["id"].strip()
        # En una sola línea: Excel puede cambiar los saltos y después la fila no calzaría.
        requirements = [
            (kind, " ".join(value.split()))
            for kind in KINDS
            for name, value in row.items()
            if name.startswith(f"{kind}_") and value.strip()
        ]
        texts = [text.casefold() for _, text in requirements]
        if offer not in offers:
            problems.append(f"fila {number}: la oferta {offer!r} no está en ofertas.jsonl")
        elif offer in found:
            problems.append(f"fila {number}: la oferta {offer} está dos veces")
        elif not any(kind == REQUIRED for kind, _ in requirements):
            problems.append(f"fila {number}, {offer}: no tiene requisitos obligatorios")
        elif len(set(texts)) < len(texts):
            problems.append(f"fila {number}, {offer}: repite un requisito")
        found[offer] = requirements
    if problems:
        raise ValueError("\n".join(["requisitos.csv:", *problems]))
    return found


def closeness(person, offer):
    if person["occupation"] == offer["occupation"]:
        return "misma"
    return "cercana" if person["isco"][:2] == offer["isco"][:2] else "otra"


def choose_pairs(offers, profiles, seed, total=PAIRS):
    """[(perfil, oferta)], repartidas parejo entre ofertas y perfiles."""

    def turn(pair):
        return hashlib.sha256(f"{seed}:{pair[0]['id']}:{pair[1]['id']}".encode()).digest()

    buckets = {kind: [] for kind in SHARES}
    for person in profiles:
        for offer in offers:
            buckets[closeness(person, offer)].append((person, offer))
    used, chosen = Counter(), []

    def take(kind, count):
        for _ in range(min(count, len(buckets[kind]))):
            pair = min(
                buckets[kind],
                key=lambda p: (used[p[1]["id"]], used[p[0]["id"]], turn(p)),
            )
            buckets[kind].remove(pair)
            used.update(record["id"] for record in pair)
            chosen.append(pair)

    for kind, share in SHARES.items():
        take(kind, round(total * share))
    # Si un grupo no alcanza, como en una prueba chica, se completa con los demás.
    for kind in reversed(SHARES):
        take(kind, total - len(chosen))
    # Las de una misma oferta van juntas, para leer el aviso una sola vez.
    return sorted(chosen, key=lambda p: (hashlib.sha256(p[1]["id"].encode()).digest(), turn(p)))


def share_out(chosen):
    """{oferta: quiénes marcan sus parejas}. Por ofertas enteras, para que cada uno lea menos avisos."""
    sizes = Counter(offer["id"] for _, offer in chosen)
    turns, common, own = {}, 0, Counter()
    # Vienen en un orden al azar, así que las primeras se parecen al resto.
    for offer, size in sizes.items():
        if common < len(chosen) * COMMON / PAIRS:
            turns[offer] = list(LABELERS)
            common += size
        else:
            name = min(LABELERS, key=lambda name: own[name])
            turns[offer] = [name]
            own[name] += size
    return turns


def common_sheet(folder, name):
    return folder / f"comunes_{name}.csv"


def own_sheet(folder, name):
    return folder / f"propias_{name}.csv"


def make_pair_sheets(folder):
    paths = [sheet(folder, name) for sheet in (common_sheet, own_sheet) for name in LABELERS]
    existing = [path.name for path in [*paths, folder / "parejas.jsonl"] if path.exists()]
    if existing:
        print(f"Ya existe {', '.join(existing)} y no se toca nada.")
        return 0
    offers = {r["id"]: r for r in _records(folder, "ofertas.jsonl")}
    requirements = _read_requirements(folder, offers)
    left_out = len(offers) - len(requirements)
    if left_out:
        print(f"Aviso: {left_out} ofertas no están en requisitos.csv y quedan fuera.")
    chosen = choose_pairs(
        [offers[offer] for offer in requirements], _records(folder, "perfiles.jsonl"), SEED
    )

    turns = share_out(chosen)
    pairs, common, own = [], [], {name: [] for name in LABELERS}
    for number, (person, offer) in enumerate(chosen, 1):
        pair_id = f"p{number:03}"
        wanted, labelers = requirements[offer["id"]], turns[offer["id"]]
        pairs.append({
            "pairId": pair_id,
            "offerId": offer["id"],
            "profileId": person["id"],
            "labelers": labelers,
            "requirements": [{"kind": kind, "text": text} for kind, text in wanted],
        })
        shared = {
            "pareja": pair_id,
            "oferta": f"{offer['offer']['title']}\n{offer_text(offer['offer'])}",
            "perfil": profile_text(person["profile"]),
        }
        rows = common if len(labelers) > 1 else own[labelers[0]]
        rows += [{**shared, "requisito": text, "tipo": kind} for kind, text in wanted]

    for name in LABELERS:
        write_sheet(common_sheet(folder, name), PAIR_COLUMNS, common)
        write_sheet(own_sheet(folder, name), PAIR_COLUMNS, own[name])
    # Es la lista oficial: así se nota si alguien borra una fila, aunque sea en las dos planillas.
    write_lines(folder / "parejas.jsonl", pairs)
    kinds = Counter(closeness(person, offer) for person, offer in chosen)
    print(
        f"{len(pairs)} parejas: {kinds['misma']} de la misma ocupación, {kinds['cercana']} "
        f"cercanas y {kinds['otra']} de otras."
    )
    counts = Counter(tuple(pair["labelers"]) for pair in pairs)
    alone = " y ".join(f"{counts[name,]} solo {name.capitalize()}" for name in LABELERS)
    print(f"{counts[LABELERS]} las marcan los dos, {alone}.")
    return 0


def write_lines(path, records):
    draft = path.with_name(path.name + ".borrador")
    draft.write_text(
        "".join(json.dumps(record, ensure_ascii=False) + "\n" for record in records),
        encoding="utf-8",
    )
    draft.replace(path)


def word(value):
    return value.strip().lower().replace("í", "i")


def _answer(tipo, value):
    """La respuesta normalizada, o ValueError si no corresponde."""
    if tipo == YEARS:
        years = float(value.strip().replace(",", "."))
        if not 0 <= years <= 60:
            raise ValueError
        return round(years, 1)
    answer = word(value)
    if answer not in (ANSWERS if tipo == FIELD else MARKS):
        raise ValueError
    return answer


EXPECTED = {FIELD: "si o no", YEARS: "un número, como 2,5"}


def _read_answers(path, pairs):
    """{(pareja, tipo, requisito): respuesta} y los problemas, fila por fila."""
    rows = read_sheet(path, PAIR_COLUMNS)
    expected = {
        (pair["pairId"], r["kind"], r["text"]) for pair in pairs for r in pair["requirements"]
    }
    answers, problems, seen, written, first_row = {}, [], set(), {}, {}
    for number, row in enumerate(rows, 2):
        if not any(value.strip() for value in row.values()):
            continue
        pair, text = row["pareja"].strip(), row["requisito"].strip()
        kind = row["tipo"].strip().lower()
        key = (pair, kind, text)
        where = f"{path.name}, fila {number} ({pair}, «{text}»)"
        if key not in expected:
            lost = [t for p, k, t in expected if (p, k) == (pair, kind) and lost_characters(text, t)]
            if not lost:
                problems.append(f"{where}: no corresponde. No cambies pareja, requisito ni tipo")
                continue
            problems.append(f"{where}: {utf8_hint(lost[0])}")
            # Se sigue con el original, para no culpar además por la fila que falta.
            key = (pair, kind, lost[0])
        if key in seen:
            problems.append(f"{where}: está repetida")
            continue
        seen.add(key)
        first_row.setdefault(pair, number)
        if not row["marca"].strip():
            problems.append(f"{where}: falta la marca")
        else:
            try:
                answers[key] = _answer(kind, row["marca"])
            except ValueError:
                problems.append(f"{where}: {row['marca']!r} no es cumple, parecido ni no")
        # Se buscan en todas las filas de la pareja, por si ordenaron la planilla.
        for name in (FIELD, YEARS):
            if row[name].strip():
                try:
                    written.setdefault((pair, name), set()).add(_answer(name, row[name]))
                except ValueError:
                    written.setdefault((pair, name), set())
                    problems.append(f"{where}: {name} es {row[name]!r} y va {EXPECTED[name]}")
    for pair, kind, text in sorted(expected - seen):
        problems.append(f"{path.name}: falta la fila de {pair}, «{text}»")
    for pair, number in first_row.items():
        for name in (FIELD, YEARS):
            values = written.get((pair, name))
            if values is None:
                problems.append(f"{path.name}, fila {number} ({pair}): falta {name}")
            elif len(values) == 1:
                answers[pair, name, ""] = next(iter(values))
            elif values:
                problems.append(f"{path.name}, fila {number} ({pair}): {name} tiene dos valores")
    return answers, problems


def kappa(first, second):
    """Kappa de Cohen, o None si los dos usaron siempre la misma palabra."""
    total = len(first)
    observed = sum(a == b for a, b in zip(first, second, strict=True)) / total
    counts = Counter(first), Counter(second)
    chance = sum(counts[0][word] * counts[1][word] for word in counts[0]) / total**2
    return None if chance == 1 else (observed - chance) / (1 - chance)


def _report_agreement(keys, first, second):
    marks = [key for key in keys if key[1] in KINDS]
    for label, group in [
        ("las marcas", marks),
        (FIELD, [key for key in keys if key[1] == FIELD]),
        (YEARS, [key for key in keys if key[1] == YEARS]),
    ]:
        same = sum(first[key] == second[key] for key in group)
        print(f"Coinciden en {label}: {same} de {len(group)} ({same / len(group):.0%})")
    value = kappa([first[key] for key in marks], [second[key] for key in marks])
    text = "no se puede calcular, usaron una sola palabra" if value is None else f"{value:.2f}"
    print(f"Kappa de Cohen: {text}")


def _agreements(folder, sheet, differences):
    """Las respuestas acordadas. Deja en desacuerdos.csv lo que todavía falta."""
    path = folder / "desacuerdos.csv"
    saved = []
    if path.exists() or other_names(path):
        saved = read_sheet(path, DIFFERENCE_COLUMNS)
    # Antes de reescribirla: si no, se perderían los acuerdos de esas filas.
    for number, row in enumerate(saved, 2):
        pair, kind, text = (row[name].strip() for name in ("pareja", "tipo", "requisito"))
        for other_pair, other_kind, original in differences:
            if (pair, kind) == (other_pair, other_kind) and lost_characters(text, original):
                raise ValueError(f"desacuerdos.csv, fila {number}: {utf8_hint(original)}.")

    def identity(row):
        values = [row[name].strip() for name in ("pareja", "tipo", "requisito")]
        for name in LABELERS:
            try:
                values.append(_answer(row["tipo"], row[name]))
            except ValueError:
                values.append(row[name])
        return tuple(values)

    written = {identity(row): (number, row["acuerdo"]) for number, row in enumerate(saved, 2)}
    rows, agreed, problems = [], {}, []
    for (pair, kind, text), values in differences.items():
        number, answer = written.get((pair, kind, text, *values), (None, ""))
        rows.append({
            "pareja": pair,
            "tipo": kind,
            "requisito": text,
            **sheet[pair],
            # Con coma decimal: un Excel en español lee "3.0" como otra cosa.
            **{name: str(value).replace(".", ",") for name, value in zip(LABELERS, values, strict=True)},
            "acuerdo": answer,
        })
        try:
            agreed[pair, kind, text] = _answer(kind, answer)
        except ValueError:
            if number:
                expected = EXPECTED.get(kind, "cumple, parecido o no")
                problems.append(f"desacuerdos.csv, fila {number}: en acuerdo va {expected}")
    # Solo se reescribe si cambiaron los desacuerdos: si no, el archivo es de ustedes.
    if differences and {identity(row) for row in rows} != set(written):
        write_sheet(path, DIFFERENCE_COLUMNS, rows)
        problems.append(f"{path}: {len(rows) - len(agreed)} filas por resolver juntos.")
    return agreed, problems


def _stop(problems):
    shown = problems[:SHOWN_PROBLEMS]
    rest = [f"Y {len(problems) - len(shown)} más."] if len(problems) > len(shown) else []
    raise ValueError("\n".join([*shown, *rest, "No se escribió nada."]))


def _pairs(folder):
    return guardado.read(_existing(folder / "parejas.jsonl", "Corre antes el paso de parejas."))


def _marked_by(pairs, *labelers):
    return [pair for pair in pairs if pair["labelers"] == [*labelers]]


def _common_answers(folder, pairs):
    """Las respuestas de las parejas en común, o None si falta acordar alguna."""
    pairs = _marked_by(pairs, *LABELERS)
    (first, problems), (second, more) = (
        _read_answers(common_sheet(folder, name), pairs) for name in LABELERS
    )
    if problems + more:
        _stop(problems + more)
    sheet = {
        row["pareja"].strip(): {"oferta": row["oferta"], "perfil": row["perfil"]}
        for row in read_sheet(common_sheet(folder, LABELERS[0]), PAIR_COLUMNS)
    }
    keys = [
        (pair["pairId"], kind, text)
        for pair in pairs
        for kind, text in [
            *((r["kind"], r["text"]) for r in pair["requirements"]),
            (FIELD, ""),
            (YEARS, ""),
        ]
    ]
    _report_agreement(keys, first, second)
    differences = {key: (first[key], second[key]) for key in keys if first[key] != second[key]}
    agreed, problems = _agreements(folder, sheet, differences)
    if len(agreed) < len(differences):
        print("\n".join(problems))
        print("Completa la columna acuerdo de desacuerdos.csv y vuelve a correr este paso.")
        return None
    return {**first, **agreed}


def compare(folder):
    if _common_answers(folder, _pairs(folder)) is not None:
        print(
            "Listas las que marcan los dos. Ahora cada uno llena su propias_<nombre>.csv, y al "
            "final va el paso unir."
        )
    return 0


def join(folder):
    pairs = _pairs(folder)
    offers = {r["id"]: r["offer"] for r in _records(folder, "ofertas.jsonl")}
    answers = _common_answers(folder, pairs)
    if answers is None:
        return 0
    problems = []
    for name in LABELERS:
        own, more = _read_answers(own_sheet(folder, name), _marked_by(pairs, name))
        answers.update(own)
        problems += more
    if problems:
        _stop(problems)
    _write_exam(folder, pairs, offers, answers)
    return 0


def _write_exam(folder, pairs, offers, answers):
    exam, undecided = [], []
    for pair in pairs:
        pair_id = pair["pairId"]
        marks = [
            {
                "requirement": r["text"],
                "kind": KINDS[r["kind"]],
                "mark": answers[pair_id, r["kind"], r["text"]],
            }
            for r in pair["requirements"]
        ]
        same_field = answers[pair_id, FIELD, ""] == "si"
        years = answers[pair_id, YEARS, ""]
        case = (
            [m["mark"] for m in marks if m["kind"] == "required"],
            [m["mark"] for m in marks if m["kind"] == "preferred"],
            same_field,
            years,
            REQUIRED_YEARS[offers[pair["offerId"]]["experienceLevel"]],
        )
        try:
            levels = {"level": level_from_marks(*case), "employerLevel": employer_level(*case)}
        except Undecided as reason:
            undecided.append({"pareja": pair_id, "motivo": str(reason)})
            continue
        exam.append({
            "pairId": pair_id,
            "offerId": pair["offerId"],
            "profileId": pair["profileId"],
            "marks": marks,
            "sameField": same_field,
            "years": years,
            **levels,
        })
    write_lines(folder / "examen.jsonl", exam)
    write_sheet(folder / "sin_nivel.csv", ["pareja", "motivo"], undecided)
    print(f"{folder / 'examen.jsonl'}: {len(exam)} parejas.")
    if undecided:
        print(
            f"{len(undecided)} parejas quedaron sin nivel y no están en el examen: caen en algo "
            "que las reglas aún no deciden. Mira sin_nivel.csv."
        )


STEPS = {
    "requisitos": make_requirements_sheet,
    "parejas": make_pair_sheets,
    "comparar": compare,
    "unir": join,
}


def main(arguments=None):
    parser = argparse.ArgumentParser(description="Arma la planilla del examen.")
    parser.add_argument("paso", choices=STEPS)
    parser.add_argument("--carpeta", type=Path, default=Path("datos") / "examen")
    options = parser.parse_args(arguments)
    try:
        return STEPS[options.paso](options.carpeta)
    except (FileNotFoundError, ValueError) as error:
        print(error)
        return 1
    except PermissionError as error:
        print(f"No se pudo escribir {error.filename}. Ciérralo en Excel y vuelve a intentar.")
        return 1


if __name__ == "__main__":
    raise SystemExit(main())

"""Punto de partida: multilingual-e5-small sin entrenar, en TalentCLEF 2026 en español.

    python -m candidato.talentclef --descargar
    python -m candidato.talentclef

Cada oferta ordena todos los currículums por coseno. Se mide con MAP, la métrica oficial.
"""

import argparse
import hashlib
import json
import urllib.request
import zipfile
from pathlib import Path

import numpy as np

from candidato.e5 import MODEL, PASSAGE, QUERY, encoder, load_e5

RECORD = "19652670"
API = f"https://zenodo.org/api/records/{RECORD}"
DATA = Path(__file__).resolve().parent.parent / "datos" / "talentclef"
RUN_NAME = "e5-small-es.run"


def download(folder=DATA, open_url=urllib.request.urlopen):
    """Baja la Task A desde el registro oficial y comprueba su md5."""
    folder = Path(folder)
    folder.mkdir(parents=True, exist_ok=True)
    with open_url(API) as response:
        files = json.load(response)["files"]
    chosen = [f for f in files if "taska" in f["key"].lower() and f["key"].endswith(".zip")]
    if not chosen:
        raise ValueError(f"No hay un zip de TaskA en {API}. Hay: {[f['key'] for f in files]}")
    for file in chosen:
        target = folder / Path(file["key"]).name
        with open_url(file["links"]["self"]) as response:
            content = response.read()
        if file["checksum"] != "md5:" + hashlib.md5(content).hexdigest():
            raise ValueError(f"{target.name} llegó incompleto: repite la descarga")
        target.write_bytes(content)
        with zipfile.ZipFile(target) as archive:
            archive.extractall(folder)
        print(f"Listo {target}")


def find_spanish(folder=DATA):
    """La carpeta es/ del conjunto de desarrollo, el único con respuestas publicadas."""
    found = [
        path.parent
        for path in Path(folder).rglob("qrels.tsv")
        if path.parent.name in ("es", "spanish") and "development" in path.parts
    ]
    if len(found) != 1:
        raise FileNotFoundError(
            f"Se esperaba una sola carpeta development/es con qrels.tsv en {folder} y hay "
            f"{len(found)}. Corre antes: python -m candidato.talentclef --descargar"
        )
    return found[0]


def read_texts(folder):
    files = sorted(path for path in Path(folder).iterdir() if path.is_file())
    return {path.stem: path.read_text(encoding="utf-8-sig") for path in files}


def read_qrels(path):
    """Formato TREC sin encabezado: consulta, iteración, documento, relevancia."""
    relevant = {}
    for line in Path(path).read_text(encoding="utf-8-sig").splitlines():
        if line.strip():
            query, _, document, relevance = line.split("\t")
            relevant.setdefault(query, set())
            if int(relevance) > 0:
                relevant[query].add(document)
    return relevant


def average_precision(ranking, relevant):
    if not relevant:
        return 0.0
    hits, total = 0, 0.0
    for position, document in enumerate(ranking, 1):
        if document in relevant:
            hits += 1
            total += hits / position
    return total / len(relevant)


def rank(queries, corpus, encode):
    """Todos los documentos por consulta, del más cercano al más lejano, con su puntaje."""
    documents = list(corpus)
    query_vectors = np.asarray(encode(list(queries.values()), QUERY))
    document_vectors = np.asarray(encode(list(corpus.values()), PASSAGE))
    scores = query_vectors @ document_vectors.T
    return {
        query: [(documents[i], float(row[i])) for i in np.argsort(-row, kind="stable")]
        for query, row in zip(queries, scores, strict=True)
    }


def evaluate(folder, encode):
    folder = Path(folder)
    queries, corpus = read_texts(folder / "queries"), read_texts(folder / "corpus")
    relevant = read_qrels(folder / "qrels.tsv")
    if queries.keys() != relevant.keys():
        raise ValueError(f"Las ofertas {sorted(queries)} no calzan con qrels {sorted(relevant)}")
    unknown = set().union(*relevant.values()) - corpus.keys()
    if unknown:
        raise ValueError(f"qrels nombra currículums que no están: {sorted(unknown)[:5]}")
    ranking = rank(queries, corpus, encode)
    documents = {query: [document for document, _ in row] for query, row in ranking.items()}
    return ranking, {
        "queries": len(queries),
        "documents": len(corpus),
        "map": float(np.mean([average_precision(documents[q], relevant[q]) for q in queries])),
        "p10": float(np.mean([len(set(documents[q][:10]) & relevant[q]) / 10 for q in queries])),
    }


def write_run(ranking, path):
    """Archivo que lee el evaluador oficial, para comprobar la nota con otro programa."""
    with Path(path).open("w", encoding="utf-8") as file:
        # El puntaje va completo: redondeado crea empates, y el evaluador los ordena a su manera.
        for query, row in ranking.items():
            for position, (document, score) in enumerate(row, 1):
                file.write(f"{query} Q0 {document} {position} {score!r} e5-small\n")


def main():
    parser = argparse.ArgumentParser(description="e5-small sin entrenar en TalentCLEF 2026.")
    parser.add_argument("--descargar", action="store_true", help="baja la Task A desde Zenodo")
    if parser.parse_args().descargar:
        download()
        return
    folder = find_spanish()
    model = load_e5()
    ranking, result = evaluate(folder, encoder(model))
    write_run(ranking, DATA / RUN_NAME)

    texts = [PASSAGE + text for text in read_texts(folder / "corpus").values()]
    lengths = [len(ids) for ids in model.tokenizer(texts)["input_ids"]]
    cut = sum(length > model.max_seq_length for length in lengths)
    print(f"Modelo: {MODEL}, versión {model[0].auto_model.config._commit_hash}")
    print(f"Ofertas: {result['queries']}, currículums: {result['documents']}")
    print(f"MAP: {result['map']:.4f}")
    print(f"P@10: {result['p10']:.4f}")
    print(f"Currículums cortados en {model.max_seq_length} tokens: {cut}")
    print(f"Orden completo: {DATA / RUN_NAME}")


if __name__ == "__main__":
    main()

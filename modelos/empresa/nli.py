"""mDeBERTa para NLI: dice si una evidencia confirma una afirmación, y los cortes que deciden."""

import json
from dataclasses import asdict, dataclass
from pathlib import Path

import numpy as np

from comun.niveles import MARKS, MEETS, MISSING, SIMILAR
from comun.qwen import NO_GPU

MODEL = "MoritzLaurer/mDeBERTa-v3-base-xnli-multilingual-nli-2mil7"
# Fija, para que la nota se pueda repetir aunque publiquen otra.
REVISION = "b5113eb38ab63efdd7f280f8c144ea8b13f978ce"
MAX_TOKENS = 512

# Orden en que este módulo entrega las probabilidades, sea cual sea el del modelo.
LABELS = ("entailment", "neutral", "contradiction")
# Con 0 la puntuación es "confirma". El modelo reentrenado aprende "parecido" como neutral, y ahí
# el neutral tiene que sumar para quedar entre los dos cortes.
NEUTRAL_WEIGHTS = (0.0, 0.5)
GRID = np.arange(1, 100) / 100


def label_order(id2label):
    """Posición de confirma, neutral y contradice en la salida del modelo."""
    positions = {name.lower(): int(position) for position, name in id2label.items()}
    if set(positions) != set(LABELS):
        raise ValueError(f"El modelo trae otras etiquetas: {sorted(id2label.values())}")
    return [positions[label] for label in LABELS]


def load_nli(path=None, batch_size=32, device=None):
    """Función que pasa pares (evidencia, afirmación) a (confirma, neutral, contradice).

    `path` es la carpeta de un modelo reentrenado; sin ella se usa el original. Sin GPU se detiene,
    a menos que se pida `device="cpu"`.
    """
    # Se importan aquí para que los tests corran sin torch.
    import torch
    from transformers import AutoModelForSequenceClassification, AutoTokenizer

    if device is None:
        if not torch.cuda.is_available():
            raise RuntimeError(NO_GPU)
        device = "cuda"
    source = {"pretrained_model_name_or_path": path} if path else {
        "pretrained_model_name_or_path": MODEL,
        "revision": REVISION,
    }
    tokenizer = AutoTokenizer.from_pretrained(**source)
    # float32 a propósito: en media precisión mDeBERTa puede dar NaN.
    model = AutoModelForSequenceClassification.from_pretrained(**source, dtype=torch.float32)
    model.to(device).eval()
    order = label_order(model.config.id2label)

    def score(pairs):
        unique = sorted(set(pairs), key=lambda pair: len(pair[0]) + len(pair[1]))
        found = {}
        for start in range(0, len(unique), batch_size):
            batch = unique[start : start + batch_size]
            inputs = tokenizer(
                [premise for premise, _ in batch],
                [claim for _, claim in batch],
                padding=True,
                truncation="only_first",
                max_length=MAX_TOKENS,
                return_tensors="pt",
            ).to(model.device)
            with torch.inference_mode():
                probabilities = model(**inputs).logits.softmax(dim=-1)[:, order]
            found.update(zip(batch, map(tuple, probabilities.tolist()), strict=True))
        return [found[pair] for pair in pairs]

    return score


@dataclass(frozen=True)
class Cuts:
    similar: float
    meets: float
    neutral_weight: float = 0.0


def save_cuts(cuts, path):
    Path(path).parent.mkdir(parents=True, exist_ok=True)
    Path(path).write_text(json.dumps(asdict(cuts)), encoding="utf-8")


def load_cuts(path):
    return Cuts(**json.loads(Path(path).read_text(encoding="utf-8")))


def best(probabilities, neutral_weight):
    """(posición, puntuación) de la mejor evidencia; (None, 0.0) si no hay ninguna."""
    values = [confirms + neutral_weight * neutral for confirms, neutral, _ in probabilities]
    if not values:
        return None, 0.0
    position = max(range(len(values)), key=values.__getitem__)
    return position, values[position]


def mark_for(value, cuts):
    if value >= cuts.meets:
        return MEETS
    return SIMILAR if value >= cuts.similar else MISSING


def _macro_f1(values, marks):
    """F1 macro de cada combinación de cortes: filas el corte de parecido, columnas el de cumple."""
    at_least = {}
    for mark in MARKS:
        own = np.sort([value for value, real in zip(values, marks, strict=True) if real == mark])
        at_least[mark] = (len(own), len(own) - np.searchsorted(own, GRID, side="left"))
    total = {mark: at_least[mark][0] for mark in MARKS}
    everything = sum(total.values())
    above = sum(at_least[mark][1] for mark in MARKS)
    low, high = above[:, None], above[None, :]
    scores = []
    for mark in MARKS:
        own_low, own_high = at_least[mark][1][:, None], at_least[mark][1][None, :]
        hits, predicted = {
            MEETS: (own_high, high),
            SIMILAR: (own_low - own_high, low - high),
            MISSING: (total[mark] - own_low, everything - low),
        }[mark]
        size = np.maximum(predicted + total[mark], 1)
        scores.append(np.broadcast_to(2 * hits / size, (len(GRID), len(GRID))))
    return np.mean(scores, axis=0)


def find_cuts(examples):
    """Los cortes con mejor F1 macro. `examples`: (probabilidades por evidencia, marca real)."""
    if not examples:
        raise ValueError("No hay parejas para buscar los cortes")
    marks = [mark for _, mark in examples]
    found = None
    for weight in NEUTRAL_WEIGHTS:
        table = _macro_f1([best(p, weight)[1] for p, _ in examples], marks)
        table = np.where(np.triu(np.ones_like(table, dtype=bool), k=1), table, -1)
        # En un empate gana el corte de "cumple" más alto: un "cumple" falso es el peor error.
        ties = np.argwhere(table >= table.max() - 1e-9)
        low, high = max(ties.tolist(), key=lambda cut: (cut[1], cut[0]))
        if found is None or table[low, high] > found[0]:
            found = (table[low, high], Cuts(float(GRID[low]), float(GRID[high]), weight))
    return found[1]

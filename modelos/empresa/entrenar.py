"""Reentrena mDeBERTa con las tres marcas como etiquetas."""

import gc
import hashlib
import json
import re
import unicodedata
from collections import Counter
from pathlib import Path

from comun import guardado
from comun.niveles import MARKS
from comun.qwen import NO_GPU
from empresa import nli, textos

# Cada marca usa una etiqueta que el modelo ya trae: así se aprovecha su última capa.
LABEL_FOR_MARK = dict(zip(MARKS, nli.LABELS, strict=True))

_EMPTY_WORDS = {
    "con", "como", "del", "los", "las", "para", "por", "una", "habilidad", "habilidades",
    "experiencia", "experiencias", "perfil", "estudios", "sabe", "tiene",
    "al", "de", "el", "en", "es", "la", "lo", "se", "su", "un",
}


def _words(text):
    plain = unicodedata.normalize("NFKD", text.lower()).encode("ascii", "ignore").decode()
    return {
        word
        for word in re.findall(r"[a-z0-9+#]+", plain)
        # De una letra solo R y C son habilidades.
        if word not in _EMPTY_WORDS and (len(word) > 1 or word in {"r", "c"})
    }


def candidates(evidences, quoted):
    """Posiciones de las evidencias que comparten palabras con la cita; todas si ninguna comparte."""
    wanted = _words(quoted)
    found = [n for n, evidence in enumerate(evidences) if wanted & _words(evidence.words)]
    return found or list(range(len(evidences)))


def examples(items, score, today):
    """(evidencia, afirmación, marca) por requisito.

    La etiqueta es de todo el perfil, pero el modelo lee una evidencia a la vez. La cita puede
    nombrar varias, así que entre las candidatas se usa la que el modelo sin entrenar cree que más
    confirma, que es la que podría terminar en un "cumple" falso.
    """
    planned = []
    for item in items:
        evidences = textos.evidences(item["profile"], today)
        if not evidences:
            continue
        for requirement, mark, quoted in zip(
            item["requirements"], item["marks"], item["quoted"], strict=True
        ):
            texts = [evidences[n].text for n in candidates(evidences, quoted)]
            planned.append((texts, textos.claim(requirement["text"]), mark))
    pairs = [(text, claim) for texts, claim, _ in planned if len(texts) > 1 for text in texts]
    scores = iter(score(pairs) if pairs else [])
    rows = []
    for texts, claim, mark in planned:
        position = 0
        if len(texts) > 1:
            position, _ = nli.best([next(scores) for _ in texts], 0.0)
        rows.append((texts[position], claim, mark))
    return rows


def _fingerprint(data):
    text = json.dumps(data, ensure_ascii=False, sort_keys=True)
    return hashlib.sha256(text.encode()).hexdigest()


def _stale(folder, what):
    return ValueError(
        f"{what}: vienen de otras etiquetas o de otra corrida. No se borró nada. Para partir de "
        f"cero, borra a mano {folder / 'puntos'}, {folder / 'ejemplos_entrenamiento.jsonl'} y "
        f"{folder / 'ejemplos_validacion.jsonl'}, y vuelve a ejecutar todo."
    )


def cached_examples(path, items, build):
    """Se guardan completos: si Colab se corta, se sigue con los mismos y sin recalcularlos.

    La primera línea dice de qué parejas salieron, para no reusarlos con otras.
    """
    path = Path(path)
    mark = _fingerprint(
        [[i["profile"], i["requirements"], i["marks"], i["quoted"]] for i in items]
    )
    if not path.exists():
        lines = [{"huella": mark}]
        lines += [{"premise": p, "claim": c, "mark": m} for p, c, m in build()]
        path.parent.mkdir(parents=True, exist_ok=True)
        draft = path.with_suffix(".borrador")
        # De una vez: Drive limita cuántas operaciones se hacen sobre un archivo.
        draft.write_text(
            "".join(json.dumps(line, ensure_ascii=False) + "\n" for line in lines),
            encoding="utf-8",
        )
        draft.replace(path)
    saved = guardado.read(path)
    if not saved or saved[0].get("huella") != mark:
        raise _stale(path.parent, path)
    return [(r["premise"], r["claim"], r["mark"]) for r in saved[1:]]


def check_points(folder, training, validation):
    """Anota con qué ejemplos se entrena y no deja retomar los puntos de otros."""
    points = Path(folder) / "puntos"
    saved = points / "huella.txt"
    mark = _fingerprint([training, validation])
    if saved.exists():
        if saved.read_text(encoding="utf-8") != mark:
            raise _stale(Path(folder), points)
    elif any(points.glob("checkpoint-*")):
        raise _stale(Path(folder), points)
    else:
        points.mkdir(parents=True, exist_ok=True)
        saved.write_text(mark, encoding="utf-8")


def class_weights(marks):
    """Peso de cada marca, inverso a cuántas hay: "no" es mucho más frecuente."""
    count = Counter(marks)
    absent = [mark for mark in MARKS if not count[mark]]
    if absent:
        raise ValueError(f"No hay ejemplos de {', '.join(absent)} para entrenar")
    return [len(marks) / (len(MARKS) * count[mark]) for mark in MARKS]


# Lo que Trainer necesita para retomar. Drive puede dejar un punto a medio subir.
_CHECKPOINT_FILES = (
    "trainer_state.json", "model.safetensors", "optimizer.pt", "scheduler.pt", "rng_state.pth",
)


def _missing(checkpoint):
    return [
        name
        for name in _CHECKPOINT_FILES
        if not (checkpoint / name).is_file() or not (checkpoint / name).stat().st_size
    ]


def last_checkpoint(folder):
    """El punto guardado completo más avanzado, o None."""
    newest_first = sorted(
        Path(folder).glob("checkpoint-*"), key=lambda p: int(p.name.split("-")[1]), reverse=True
    )
    skipped = []
    for checkpoint in newest_first:
        absent = _missing(checkpoint)
        if not absent:
            if skipped:
                print(f"{', '.join(skipped)}. Se sigue desde {checkpoint.name}.")
            return str(checkpoint)
        skipped.append(f"{checkpoint.name} está incompleto (falta o pesa cero: {', '.join(absent)})")
    if skipped:
        print(f"{', '.join(skipped)}. Se entrena desde el principio.")
    return None


def train(training, validation, folder, **overrides):
    """Entrena y deja en `folder`/mejor el de mejor F1 macro en validación. Devuelve su carpeta.

    `overrides` cambia argumentos de TrainingArguments, para probar con pocos pasos. Sin GPU se
    detiene, a menos que venga `use_cpu=True`.
    """
    folder = Path(folder)
    check_points(folder, training, validation)
    # Se importan aquí para que los tests corran sin torch.
    import torch
    from sklearn.metrics import f1_score
    from transformers import (
        AutoModelForSequenceClassification,
        AutoTokenizer,
        DataCollatorWithPadding,
        Trainer,
        TrainingArguments,
    )

    if not overrides.get("use_cpu") and not torch.cuda.is_available():
        raise RuntimeError(NO_GPU)
    # Suelta el modelo que haya quedado en la GPU antes de cargar este.
    gc.collect()
    torch.cuda.empty_cache()
    tokenizer = AutoTokenizer.from_pretrained(nli.MODEL, revision=nli.REVISION)
    # float32 a propósito: con fp16 mDeBERTa da NaN.
    model = AutoModelForSequenceClassification.from_pretrained(
        nli.MODEL, revision=nli.REVISION, dtype=torch.float32
    )
    positions = dict(zip(nli.LABELS, nli.label_order(model.config.id2label), strict=True))
    label_of = {mark: positions[label] for mark, label in LABEL_FOR_MARK.items()}
    weights = torch.zeros(len(MARKS))
    for mark, weight in zip(MARKS, class_weights([m for _, _, m in training]), strict=True):
        weights[label_of[mark]] = weight

    def encode(rows):
        return [
            {
                **tokenizer(premise, claim, truncation="only_first", max_length=nli.MAX_TOKENS),
                "labels": label_of[mark],
            }
            for premise, claim, mark in rows
        ]

    class WeightedTrainer(Trainer):
        # La pérdida es el promedio de su lote. Sin esto, Trainer supone que ya viene dividida por
        # los pasos de acumulación, y salen al doble ella y los gradientes.
        loss_is_scaled_for_ga = False

        def compute_loss(self, model, inputs, return_outputs=False, **kwargs):
            labels = inputs.pop("labels")
            outputs = model(**inputs)
            loss = torch.nn.functional.cross_entropy(
                outputs.logits, labels, weight=weights.to(outputs.logits.device)
            )
            # Con la etiqueta de vuelta, Trainer la encuentra al evaluar.
            inputs["labels"] = labels
            return (loss, outputs) if return_outputs else loss

    def metrics(evaluation):
        predicted = evaluation.predictions.argmax(axis=-1)
        labels = list(label_of.values())
        return {
            "f1_macro": f1_score(
                evaluation.label_ids, predicted, labels=labels, average="macro", zero_division=0
            )
        }

    arguments = {
        "output_dir": str(folder / "puntos"),
        "num_train_epochs": 3,
        "learning_rate": 2e-5,
        # 8 por 2 equivale a lotes de 16 y cabe con holgura en una T4.
        "per_device_train_batch_size": 8,
        "gradient_accumulation_steps": 2,
        "per_device_eval_batch_size": 16,
        "fp16": False,
        # Un punto pesa unos 3 GB y Drive manda los borrados a la papelera: se guarda uno por época.
        "eval_strategy": "epoch",
        "save_strategy": "epoch",
        # El último, para seguir, y el mejor, si no es el mismo.
        "save_total_limit": 2,
        "load_best_model_at_end": True,
        "metric_for_best_model": "f1_macro",
        "greater_is_better": True,
        "logging_steps": 50,
        "seed": 20261226,
        "report_to": "none",
        **overrides,
    }
    trainer = WeightedTrainer(
        model=model,
        args=TrainingArguments(**arguments),
        train_dataset=encode(training),
        eval_dataset=encode(validation),
        data_collator=DataCollatorWithPadding(tokenizer),
        processing_class=tokenizer,
        compute_metrics=metrics,
    )
    trainer.train(resume_from_checkpoint=last_checkpoint(arguments["output_dir"]))
    best = str(folder / "mejor")
    trainer.save_model(best)
    return best

"""Reentrena mDeBERTa con las tres marcas como etiquetas."""

import gc
import re
import unicodedata
from collections import Counter
from pathlib import Path

from comun import guardado
from comun.niveles import MARKS
from empresa import nli, textos

# Cada marca usa una etiqueta que el modelo ya trae: así se aprovecha su última capa.
LABEL_FOR_MARK = dict(zip(MARKS, nli.LABELS, strict=True))

_EMPTY_WORDS = {
    "con", "como", "del", "los", "las", "para", "por", "una", "habilidad", "habilidades",
    "experiencia", "experiencias", "perfil", "estudios", "sabe", "tiene",
}


def _words(text):
    plain = unicodedata.normalize("NFKD", text.lower()).encode("ascii", "ignore").decode()
    return {
        word
        for word in re.findall(r"[a-z0-9+#]+", plain)
        if word not in _EMPTY_WORDS and (len(word) > 2 or word in {"r", "c", "c#", "go", "ti"})
    }


def match_evidence(evidences, quoted):
    """Cuál de nuestras evidencias citó quien etiquetó, por palabras en común. None si ninguna."""
    wanted = _words(quoted)
    overlaps = []
    for evidence in evidences:
        words = _words(evidence.words)
        common = len(wanted & words)
        overlaps.append(common / min(len(wanted), len(words)) if common else 0)
    if not any(overlaps):
        return None
    return max(range(len(overlaps)), key=overlaps.__getitem__)


def examples(items, score, today):
    """(evidencia, afirmación, marca) por requisito.

    La etiqueta es de todo el perfil, pero el modelo lee una evidencia a la vez. Se usa la que citó
    quien etiquetó; si no citó ninguna, la que el modelo sin entrenar cree que más confirma, que es
    la que podría terminar en un "cumple" falso.
    """
    rows, unmatched = [], []
    for item in items:
        evidences = textos.evidences(item["profile"], today)
        if not evidences:
            continue
        for requirement, mark, quoted in zip(
            item["requirements"], item["marks"], item["quoted"], strict=True
        ):
            claim = textos.claim(requirement["text"])
            position = match_evidence(evidences, quoted)
            if position is None:
                unmatched.append((len(rows), evidences, claim))
                rows.append((None, claim, mark))
            else:
                rows.append((evidences[position].text, claim, mark))
    pairs = [(e.text, claim) for _, evidences, claim in unmatched for e in evidences]
    scores = iter(score(pairs) if pairs else [])
    for number, evidences, claim in unmatched:
        position, _ = nli.best([next(scores) for _ in evidences], 0.0)
        rows[number] = (evidences[position].text, claim, rows[number][2])
    return rows


def cached_examples(path, build):
    """Se guardan completos: si Colab se corta, se sigue con los mismos y sin recalcularlos."""
    path = Path(path)
    if not path.exists():
        draft = path.with_suffix(".borrador")
        draft.unlink(missing_ok=True)
        for premise, claim, mark in build():
            guardado.append(draft, {"premise": premise, "claim": claim, "mark": mark})
        draft.rename(path)
    return [(r["premise"], r["claim"], r["mark"]) for r in guardado.read(path)]


def class_weights(marks):
    """Peso de cada marca, inverso a cuántas hay: "no" es mucho más frecuente."""
    count = Counter(marks)
    absent = [mark for mark in MARKS if not count[mark]]
    if absent:
        raise ValueError(f"No hay ejemplos de {', '.join(absent)} para entrenar")
    return [len(marks) / (len(MARKS) * count[mark]) for mark in MARKS]


def last_checkpoint(folder):
    """El punto guardado más avanzado. Uno cortado a medias no trae trainer_state.json."""
    complete = [path.parent for path in Path(folder).glob("checkpoint-*/trainer_state.json")]
    if not complete:
        return None
    return str(max(complete, key=lambda path: int(path.name.split("-")[1])))


def train(training, validation, folder, **overrides):
    """Entrena y deja en `folder`/mejor el de mejor F1 macro en validación. Devuelve su carpeta.

    `overrides` cambia argumentos de TrainingArguments, para probar con pocos pasos.
    """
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

    # Suelta el modelo que haya quedado en la GPU antes de cargar este.
    gc.collect()
    torch.cuda.empty_cache()
    folder = Path(folder)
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

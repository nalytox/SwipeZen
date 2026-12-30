"""Regresión logística que pasa de las cuatro señales al nivel."""

import numpy as np
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import make_pipeline
from sklearn.preprocessing import StandardScaler

from candidato.senales import SIGNALS
from comun.niveles import LEVELS


def train(signals, levels):
    """`signals`: una fila por pareja. `levels`: su nivel, donde 0 es "de otro rubro"."""
    signals, levels = np.asarray(signals, dtype=float), np.asarray(levels)
    if signals.ndim != 2 or signals.shape[1] != len(SIGNALS):
        raise ValueError(f"Cada pareja lleva {len(SIGNALS)} señales: {', '.join(SIGNALS)}")
    if not set(levels.tolist()) <= set(LEVELS):
        raise ValueError("Hay niveles fuera de 0 a 3. Las parejas sin decidir no se entrenan.")
    # Los cosenos de e5 caen casi todos en un tramo angosto: hay que estirarlos primero.
    model = make_pipeline(StandardScaler(), LogisticRegression(max_iter=1000))
    return model.fit(signals, levels)


def predict(model, signals):
    return [int(level) for level in model.predict(np.asarray(signals, dtype=float))]

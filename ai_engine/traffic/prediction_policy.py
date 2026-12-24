"""Traffic forecast policy for uncertain night-time observations.

The threshold was selected on SUMO seed 2029. Probabilities come directly
from the uncalibrated forest and should not be interpreted as confidence.
"""
import numpy as np

NIGHT_FALLBACK_THRESHOLD = 0.5


def select_predictions(probabilities, current_classes, scenario):
    probabilities = np.asarray(probabilities)
    current_classes = np.asarray(current_classes)
    if probabilities.ndim != 2 or probabilities.shape[1] != 4:
        raise ValueError('Expected four model scores per observation')
    if current_classes.shape != (probabilities.shape[0],):
        raise ValueError('Expected one current class per observation')
    if not np.isfinite(probabilities).all() or np.any(probabilities < 0) or np.any(probabilities > 1):
        raise ValueError('Model scores must be finite and between 0 and 1')
    if not np.allclose(probabilities.sum(axis=1), 1, atol=1e-6):
        raise ValueError('Model scores must sum to 1')
    if np.any((current_classes < 0) | (current_classes > 3) | (current_classes != np.floor(current_classes))):
        raise ValueError('Invalid current traffic class')
    current_classes = current_classes.astype(int)
    predictions = probabilities.argmax(axis=1)
    fallback = np.zeros(len(predictions), dtype=bool)
    if scenario == 'night':
        fallback = probabilities.max(axis=1) < NIGHT_FALLBACK_THRESHOLD
        predictions = np.where(fallback, current_classes, predictions)
    return predictions, fallback

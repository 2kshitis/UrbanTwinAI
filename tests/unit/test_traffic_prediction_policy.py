import numpy as np
import pytest
from ai_engine.traffic.prediction_policy import select_predictions


def test_low_score_night_uses_persistence_without_modifying_scores():
    scores = np.array([[.4, .3, .2, .1], [.1, .2, .5, .2], [.1, .4, .3, .2]])
    original = scores.copy()
    predictions, fallback = select_predictions(scores, [3, 0, 1], 'night')
    assert predictions.tolist() == [3, 2, 1]
    assert fallback.tolist() == [True, False, True]
    np.testing.assert_array_equal(scores, original)


def test_other_scenarios_keep_the_model_prediction():
    predictions, fallback = select_predictions([[.4, .3, .2, .1]], [3], 'morning_rush')
    assert predictions.tolist() == [0]
    assert fallback.tolist() == [False]


@pytest.mark.parametrize('scores,current', [([[.2, .2, .2, .2]], [1]), ([[float('nan'), 0, 0, 1]], [1]), ([[1, 0, 0, 0]], [4]), ([[1, 0, 0, 0]], [])])
def test_invalid_inputs_rejected(scores, current):
    with pytest.raises(ValueError):
        select_predictions(scores, current, 'night')

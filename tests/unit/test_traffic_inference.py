import json
import math
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import pandas as pd
import pytest

from ai_engine.traffic import inference as ai


SCENARIOS = {
    "afternoon": 424,
    "early_morning": 196,
    "evening_rush": 674,
    "morning_rush": 556,
    "night": 160,
    "variable_demand": 196
}


@pytest.fixture(autouse=True)
def reset_cache():
    ai.clear_forecast_cache()
    yield
    ai.clear_forecast_cache()


def test_model_integrity():

    model, features, manifest = ai.load_model()

    assert len(features) == 56
    assert list(model.feature_names_in_) == features
    assert manifest["classes"] == ai.CLASSES
    assert list(model.classes_) == [0, 1, 2, 3]


def test_model_status():

    status = ai.model_status()

    assert status["status"] == "ready"
    assert status["model"] == "Random Forest"
    assert status["version"] == "2.0.0-candidate"
    assert status["available_scenarios"] == 6
    assert status["replay_records"] == 641013
    assert status["prediction_horizon_minutes"] == 5
    assert status["real_world_validated"] is False


@pytest.mark.parametrize(
    "scenario,expected_roads",
    SCENARIOS.items()
)
def test_scenario_prediction(scenario, expected_roads):

    result = ai.predict_frame(scenario, 60)

    assert result["status"] == "ready"
    assert result["scenario"] == scenario
    assert result["minute"] == 60
    assert result["forecast_minute"] == 65

    expected_roads = len(ai.get_minute_frame(scenario, 60))
    assert expected_roads > 0
    assert result["observed_roads"] == expected_roads
    assert len(result["predictions"]) == expected_roads
    assert sum(result["distribution"].values()) == expected_roads

    assert result["real_time_traffic"] is False
    assert result["probabilities_calibrated"] is False


def test_morning_rush_regression():

    result = ai.predict_frame("morning_rush", 60)

    frame = ai.get_minute_frame("morning_rush", 60)
    model, features, _ = ai.load_model()
    expected = model.predict(frame[features].astype("float32"))
    assert [r["predicted_class"] for r in result["predictions"]] == expected.tolist()
    assert result["distribution"] == {label: int((expected == k).sum()) for k, label in enumerate(ai.CLASSES)}
    assert result["worsening_roads"] == int((expected > frame["current_class"].to_numpy()).sum())
    assert result["predicted_severe_roads"] == int((expected == 3).sum())


def test_prediction_probabilities():

    result = ai.predict_frame("morning_rush", 60)

    for road in result["predictions"]:

        probabilities = road["class_probabilities"]

        assert set(probabilities) == set(ai.CLASSES)

        assert all(
            0 <= value <= 1
            for value in probabilities.values()
        )

        assert math.isclose(
            sum(probabilities.values()),
            1.0,
            abs_tol=0.0003
        )

        assert road["predicted_class"] in range(4)

        assert road["model_probability"] == (
            probabilities[road["predicted_congestion"]]
        )


def test_individual_road():

    result = ai.predict_frame(
        "morning_rush",
        60,
        str(ai.get_minute_frame("morning_rush", 60).iloc[0]["road_id"])
    )

    assert result["status"] == "ready"
    assert len(result["predictions"]) == 1

    road = result["predictions"][0]

    assert road["road_id"] == str(ai.get_minute_frame("morning_rush", 60).iloc[0]["road_id"])
    assert road["predicted_congestion"] in ai.CLASSES


def test_missing_road():

    result = ai.predict_frame(
        "morning_rush",
        60,
        "nonexistent-road"
    )

    assert result["status"] == "unavailable"
    assert result["predictions"] == []


def test_invalid_scenario():

    with pytest.raises(ValueError):
        ai.predict_frame("invalid-scenario", 60)


@pytest.mark.parametrize("minute", [0, 236, 240, 241])
def test_invalid_forecast_minute(minute):

    with pytest.raises(ValueError):
        ai.predict_frame("morning_rush", minute)


@pytest.mark.parametrize("minute", [1, 235])
def test_valid_forecast_boundary(minute):

    result = ai.predict_frame("morning_rush", minute)

    assert result["forecast_minute"] == minute + 5
    assert result["status"] in {"ready", "unavailable"}


def test_cache_hit():

    cold = json.loads(
        ai.predict_frame_json("morning_rush", 60)
    )

    warm = json.loads(
        ai.predict_frame_json("morning_rush", 60)
    )

    assert cold["inference_ms"] > 0
    assert warm["inference_ms"] == 0

    cold.pop("inference_ms")
    warm.pop("inference_ms")

    assert cold == warm

    info = ai.forecast_cache_info()

    assert info["hits"] == 1
    assert info["misses"] == 1


def test_cache_mutation_protection():

    first = ai.predict_frame("morning_rush", 60)

    first["predictions"].clear()
    first["distribution"].clear()

    second = ai.predict_frame("morning_rush", 60)

    assert len(second["predictions"]) == len(ai.get_minute_frame("morning_rush", 60))
    assert sum(second["distribution"].values()) == len(ai.get_minute_frame("morning_rush", 60))


def test_cache_capacity():

    for minute in range(60, 80):
        ai.predict_frame_json("morning_rush", minute)

    info = ai.forecast_cache_info()

    assert info["maxsize"] == 16
    assert info["currsize"] == 16
    assert info["misses"] == 20

    ai.predict_frame_json("morning_rush", 60)

    assert ai.forecast_cache_info()["misses"] == 21


def test_concurrent_cache_requests():

    def request(_):
        return json.loads(
            ai.predict_frame_json("morning_rush", 60)
        )

    with ThreadPoolExecutor(max_workers=10) as pool:
        results = list(pool.map(request, range(20)))

    for result in results:
        assert result["status"] == "ready"
        assert result["observed_roads"] == len(ai.get_minute_frame("morning_rush", 60))

    info = ai.forecast_cache_info()

    assert info["misses"] == 1
    assert info["hits"] == 19


@pytest.mark.parametrize(
    "value,expected",
    [
        (None, None),
        (pd.NA, None),
        (np.nan, None),
        (np.inf, None),
        (-np.inf, None),
        (0, 0.0),
        (12.345678, 12.3457)
    ]
)
def test_safe_number(value, expected):

    assert ai.safe_number(value) == expected


def test_night_forecast_uses_policy_and_preserves_model_scores():
    frame = ai.get_minute_frame("night", 60)
    model, features, _ = ai.load_model()
    scores = model.predict_proba(frame[features].astype("float32"))
    expected, fallback = ai.select_predictions(scores, frame["current_class"].to_numpy(), "night")
    result = ai.predict_frame("night", 60)
    assert [road["predicted_class"] for road in result["predictions"]] == expected.tolist()
    assert [road["prediction_source"] for road in result["predictions"]] == [
        "persistence" if value else "model" for value in fallback
    ]
    assert any(fallback)
    for index, road in enumerate(result["predictions"]):
        assert road["model_probability"] == round(float(scores[index, expected[index]]), 4)

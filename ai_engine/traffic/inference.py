import math
import os
from pathlib import Path
from collections import OrderedDict
from functools import lru_cache
from threading import Lock
import hashlib
import json
import time

import numpy as np
import pandas as pd
import lightgbm as lgb

from .prediction_policy import select_predictions

ROOT = Path(__file__).resolve().parents[2]

PACKAGE = ROOT / "models/traffic"

REPLAY = PACKAGE / "replay"

if not (REPLAY / "manifest.json").exists():
    REPLAY = ROOT / "data/processed/traffic/replay"

CLASSES = [
    "Free Flow",
    "Moderate",
    "Heavy",
    "Severe"
]

HORIZON = 5

PREDICTION_LOCK = Lock()
REPLAY_LOCK = Lock()
FORECAST_CACHE_LOCK = Lock()


def safe_number(value):

    if value is None or value is pd.NA:
        return None

    value = float(value)

    return round(value, 4) if math.isfinite(value) else None


@lru_cache(maxsize=1)
def load_model():

    manifest = json.loads(
        (PACKAGE / "manifest.json").read_text()
    )

    metadata = json.loads(
        (PACKAGE / "feature_metadata.json").read_text()
    )

    model_path = PACKAGE / manifest.get("model_file", "lightgbm_model.txt")

    checksum = hashlib.sha256(
        model_path.read_bytes()
    ).hexdigest()

    if checksum != manifest["sha256"]:
        raise RuntimeError("Model integrity check failed")

    features = metadata["model_features"]
    if manifest["classes"] != CLASSES:
        raise RuntimeError("Class mapping mismatch")
    if manifest.get("model_file") == "random_forest.joblib":
        import joblib
        model = joblib.load(model_path)
        model.n_jobs = 1
        if list(model.feature_names_in_) != features or list(model.classes_) != list(range(len(CLASSES))):
            raise RuntimeError("Model feature or class mismatch")
        if manifest.get("network_sha256") != metadata.get("network_sha256") or manifest.get("network_sha256") != replay_manifest().get("network_sha256"):
            raise RuntimeError("Network provenance mismatch")
    else:
        model = lgb.Booster(model_file=str(model_path))
        if model.feature_name() != features or model.num_model_per_iteration() != len(CLASSES):
            raise RuntimeError("Model feature or class mismatch")

    return model, features, manifest


@lru_cache(maxsize=1)
def replay_manifest():

    return json.loads(
        (REPLAY / "manifest.json").read_text()
    )


def scenario_info(scenario):

    for item in replay_manifest()["scenarios"]:

        if item["scenario"] == scenario:
            return item

    raise ValueError(f"Unknown scenario: {scenario}")


@lru_cache(maxsize=8)
def load_minute(scenario, minute):

    info = scenario_info(scenario)

    frame = pd.read_parquet(
        REPLAY / info["file"],
        engine="pyarrow",
        filters=[
            ("minute", "==", int(minute))
        ],
        use_threads=False
    )

    return frame


def get_minute_frame(scenario, minute):

    with REPLAY_LOCK:
        return load_minute(
            scenario,
            int(minute)
        )



def model_status():

    model, features, manifest = load_model()

    replay = replay_manifest()

    return {
        "status": "ready",
        "model": manifest["model_name"],
        "version": manifest["model_version"],
        "features": len(features),
        "prediction_horizon_minutes": HORIZON,
        "classes": CLASSES,
        "simulation_seed": replay["seed"],
        "available_scenarios": len(
            replay["scenarios"]
        ),
        "replay_records": replay["total_records"],
        "real_world_validated": False,
        "data_source": "SUMO simulation replay"
    }


def model_performance():

    return json.loads(
        (PACKAGE / "evaluation.json").read_text()
    )


def _compute_prediction(scenario, minute, road_id=None):

    info = scenario_info(scenario)

    if minute not in info["available_minutes"]:
        raise ValueError(
            f"Minute {minute} is unavailable"
        )

    if minute + HORIZON > info["last_minute"]:
        raise ValueError(
            "Forecast extends beyond simulation duration"
        )

    model, features, manifest = load_model()

    frame = get_minute_frame(scenario, minute)

    if road_id is not None:

        frame = frame[
            frame["road_id"] == str(road_id)
        ]

    if frame.empty:

        return {
            "scenario": scenario,
            "minute": minute,
            "forecast_minute": minute + HORIZON,
            "status": "unavailable",
            "predictions": [],
            "reason": "No observed road measurements"
        }

    X = frame[features].astype("float32")

    start = time.perf_counter()

    with PREDICTION_LOCK:

        if manifest.get("model_file") == "random_forest.joblib":
            probabilities = model.predict_proba(X)
        else:
            probabilities = model.predict(
            X,
            num_threads=max(
                1,
                int(os.environ.get(
                    "TRAFFIC_INFERENCE_THREADS", "1"
                ))
            )
        )

    elapsed = time.perf_counter() - start

    predictions, fallback = select_predictions(
        probabilities, frame["current_class"].to_numpy(), scenario
    )

    roads = []

    for i, row in enumerate(frame.itertuples(index=False)):

        current = int(row.current_class)

        predicted = int(predictions[i])

        if predicted > current:
            trend = "worsening"

        elif predicted < current:
            trend = "improving"

        else:
            trend = "stable"

        roads.append({
            "road_id": str(row.road_id),
            "current_congestion": CLASSES[current],
            "predicted_congestion": CLASSES[predicted],
            "current_class": current,
            "predicted_class": predicted,
            "prediction_source": "persistence" if fallback[i] else "model",
            "trend": trend,
            "speed_kmh": safe_number(
                row.speed_kmh
            ),
            "density": safe_number(
                row.density
            ),
            "occupancy": safe_number(
                row.occupancy
            ),
            "waiting_seconds": safe_number(
                row.waitingTime
            ),
            "time_loss_seconds": safe_number(
                row.timeLoss
            ),
            "sampled_seconds": safe_number(
                row.sampledSeconds
            ),
            "congestion_score": safe_number(
                row.congestion_score
            ),
            "model_probability": round(
                float(probabilities[i][predicted]), 4
            ),
            "class_probabilities": {
                name: round(
                    float(probabilities[i][j]), 4
                )
                for j, name in enumerate(CLASSES)
            },
            "historical_availability": {
                str(lag): bool(
                    getattr(row, f"history_available_{lag}")
                )
                for lag in [1, 3, 5]
            }
        })

    distribution = {
        name: int(np.sum(predictions == i))
        for i, name in enumerate(CLASSES)
    }

    worsening = [
        road for road in roads
        if road["trend"] == "worsening"
    ]

    severe = [
        road for road in roads
        if road["predicted_class"] == 3
    ]

    emerging_hotspots = [
        road for road in severe
        if road["current_class"] < 3
    ]

    emerging_hotspots.sort(
        key=lambda road: road["model_probability"],
        reverse=True
    )

    return {
        "status": "ready",
        "scenario": scenario,
        "minute": minute,
        "forecast_minute": minute + HORIZON,
        "prediction_horizon_minutes": HORIZON,
        "model": manifest["model_name"],
        "prediction_policy": "night_persistence_below_0.5",
        "data_source": "SUMO simulation replay",
        "real_time_traffic": False,
        "probabilities_calibrated": False,
        "observed_roads": len(roads),
        "inference_ms": round(elapsed * 1000, 2),
        "distribution": distribution,
        "worsening_roads": len(worsening),
        "predicted_severe_roads": len(severe),
        "emerging_hotspots": emerging_hotspots[:10],
        "predictions": roads
    }





def serialize_forecast(result):

    return json.dumps(
        result,
        separators=(",", ":"),
        ensure_ascii=False,
        allow_nan=False
    ).encode("utf-8")


# Serialize cold computations on the small production instance, but never
# hold the cache lock during model inference or serialization.
_FORECAST_MISS_LOCK = Lock()
_FORECAST_LIMIT = 16
_forecasts = OrderedDict()
_forecast_stats = {"hits": 0, "misses": 0}


def _build_forecast(scenario, minute):

    result = _compute_prediction(
        scenario, minute
    )

    inference_ms = result.get("inference_ms")

    if result["status"] == "ready":
        result["inference_ms"] = 0.0

    return serialize_forecast(result), inference_ms


def forecast_cache_info():
    with FORECAST_CACHE_LOCK:
        return dict(_forecast_stats, maxsize=_FORECAST_LIMIT, currsize=len(_forecasts))


def clear_forecast_cache():
    with _FORECAST_MISS_LOCK, FORECAST_CACHE_LOCK:
        _forecasts.clear()
        _forecast_stats.update(hits=0, misses=0)


def _lookup_forecast(key):
    with FORECAST_CACHE_LOCK:
        payload = _forecasts.get(key)
        if payload is not None:
            _forecasts.move_to_end(key)
            _forecast_stats["hits"] += 1
        return payload


def predict_frame_json(scenario, minute):
    key = (scenario, minute)
    payload = _lookup_forecast(key)
    if payload is not None:
        return payload

    with _FORECAST_MISS_LOCK:
        # A previous waiter may have just populated this key.
        payload = _lookup_forecast(key)
        if payload is not None:
            return payload
        with FORECAST_CACHE_LOCK:
            _forecast_stats["misses"] += 1
        payload, inference_ms = _build_forecast(scenario, minute)
        with FORECAST_CACHE_LOCK:
            _forecasts[key] = payload
            if len(_forecasts) > _FORECAST_LIMIT:
                _forecasts.popitem(last=False)

    if inference_ms is None:
        return payload

    marker = b'"inference_ms":0.0'

    replacement = (
        b'"inference_ms":'
        + json.dumps(
            inference_ms,
            allow_nan=False
        ).encode("utf-8")
    )

    if payload.count(marker) != 1:
        raise RuntimeError(
            "Unexpected forecast timing field"
        )

    return payload.replace(
        marker,
        replacement,
        1
    )


def predict_frame(scenario, minute, road_id=None):

    if road_id is not None:
        return _compute_prediction(
            scenario, minute, road_id
        )

    return json.loads(
        predict_frame_json(scenario, minute)
    )


if __name__ == "__main__":

    print("=" * 60)
    print("URBANTWINAI - AI INFERENCE ENGINE")
    print("=" * 60)

    print("\nMODEL STATUS")

    print(json.dumps(
        model_status(),
        indent=2
    ))

    print("\nSCENARIO INFERENCE TEST")

    for info in replay_manifest()["scenarios"]:

        scenario = info["scenario"]

        result = predict_frame(
            scenario,
            minute=60
        )

        assert result["status"] == "ready"

        assert sum(
            result["distribution"].values()
        ) == result["observed_roads"]

        assert result["forecast_minute"] == 65

        print(f"\nScenario: {scenario}")

        print(
            "Observed roads:",
            result["observed_roads"]
        )

        print(
            "Predicted distribution:",
            result["distribution"]
        )

        print(
            "Worsening roads:",
            result["worsening_roads"]
        )

        print(
            "Emerging severe hotspots:",
            len(result["emerging_hotspots"])
        )

        print(
            "Inference time:",
            result["inference_ms"],
            "ms"
        )

    print("\nINDIVIDUAL ROAD PREDICTION")

    result = predict_frame(
        "morning_rush",
        minute=60
    )

    road_id = result["predictions"][0]["road_id"]

    individual = predict_frame(
        "morning_rush",
        minute=60,
        road_id=road_id
    )

    assert len(individual["predictions"]) == 1

    print(json.dumps(
        individual["predictions"][0],
        indent=2
    ))

    print("\nUNAVAILABLE ROAD TEST")

    missing = predict_frame(
        "morning_rush",
        minute=60,
        road_id="nonexistent_road"
    )

    assert missing["status"] == "unavailable"

    print("Missing road handling: PASSED")

    print("\nSIMULATION BOUNDARY TEST")

    try:

        predict_frame(
            "morning_rush",
            minute=240
        )

    except ValueError:

        print("Forecast boundary handling: PASSED")

    else:

        raise AssertionError(
            "Forecast boundary validation failed"
        )

    print("\nALL INFERENCE TESTS PASSED")
    print("AI INFERENCE ENGINE READY")

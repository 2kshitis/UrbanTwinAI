"""Optional research-only TreeSHAP for a single replay road."""
import math


def explain_road(scenario, minute, road_id):
    from .inference import (
        load_model, get_minute_frame, scenario_info, PREDICTION_LOCK,
        CLASSES, HORIZON,
    )
    import numpy as np
    from .prediction_policy import select_predictions
    info = scenario_info(scenario)
    if minute not in info["available_minutes"] or minute + HORIZON > info["last_minute"]:
        raise ValueError("Unavailable forecast minute")
    model, features, manifest = load_model()
    frame = get_minute_frame(scenario, minute)
    rows = frame[frame["road_id"] == str(road_id)]
    if rows.empty:
        return {"status": "unavailable", "reason": "No replay observation"}
    if len(rows) != 1:
        raise ValueError("Ambiguous road observation")
    if manifest.get("model_file") != "random_forest.joblib":
        return {"status": "unavailable", "reason": "Unsupported model for probability attribution"}
    try:
        import shap
    except ImportError:
        return {"status": "unavailable", "reason": "Optional SHAP dependency not installed"}
    X = rows[features].astype("float32")
    with PREDICTION_LOCK:
        probabilities = model.predict_proba(X)[0]
        if scenario == "night":
            selected, used_fallback = select_predictions(
                probabilities[None, :], rows["current_class"].to_numpy(), scenario
            )
            target = int(selected[0])
            prediction_source = "persistence" if used_fallback[0] else "model"
        else:
            target = int(np.argmax(probabilities))
            prediction_source = "model"
        explainer = shap.TreeExplainer(model, feature_perturbation="tree_path_dependent")
        # SHAP 0.46 sklearn adapter defaults missing values to the left.
        # Preserve the fitted sklearn routing for replay rows with missing lags.
        for index, estimator in enumerate(model.estimators_):
            tree = estimator.tree_
            defaults = np.where(tree.missing_go_to_left, tree.children_left, tree.children_right)
            explainer.model.children_default[index, :tree.node_count] = defaults
        values = np.asarray(explainer.shap_values(X))
        # SHAP >= 0.45 uses (samples, features, outputs).
        if values.shape != (1, len(features), len(CLASSES)):
            raise RuntimeError("Unexpected SHAP output shape")
        base = float(np.asarray(explainer.expected_value)[target])
        contributions = values[0, :, target].astype(float)
    probability = float(probabilities[target])
    if not all(math.isfinite(v) for v in [base, probability, *contributions]):
        raise RuntimeError("Nonfinite attribution")
    if not math.isclose(base + math.fsum(contributions), probability, abs_tol=1e-5):
        raise RuntimeError("SHAP additivity check failed")
    ranked = sorted(
        [{"feature": name, "contribution": float(value)} for name, value in zip(features, contributions)],
        key=lambda item: (-abs(item["contribution"]), item["feature"]),
    )
    return {
        "status": "ready", "scenario": scenario, "minute": minute,
        "forecast_minute": minute + HORIZON, "road_id": str(road_id),
        "model": manifest["model_name"], "model_sha256": manifest["sha256"],
        "method": "TreeSHAP", "output_space": "model_probability",
        "predicted_class": CLASSES[target], "prediction_source": prediction_source, "base_value": base,
        "model_probability": probability, "contributions": ranked,
        "real_world_validated": False,
        "limitations": ["SUMO replay only; uncalibrated model probabilities.",
                        "Attributions explain the forest score for the selected class, not the persistence decision.",
                        "Attributions are not causal effects or measured traffic conditions."],
    }

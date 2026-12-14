import copy
import json
from pathlib import Path

from ai_engine.traffic.quality_gate import evaluate_promotion


ROOT = Path(__file__).resolve().parents[2]


def current_evaluation():
    return json.loads((ROOT / "models/traffic/evaluation.json").read_text())


def test_committed_fresh_seed_evaluation_passes_gate():
    report = current_evaluation()
    result = evaluate_promotion(report)

    assert result["status"] == "passed"
    assert result["seed"] == 2027
    assert result["real_world_validated"] is False


def test_gate_rejects_candidate_without_global_macro_f1_gain():
    report = copy.deepcopy(current_evaluation())
    report["overall"]["candidate"]["macro_f1"] = report["overall"]["persistence"]["macro_f1"]

    result = evaluate_promotion(report)

    assert result["status"] == "failed"
    assert "overall macro-F1 does not exceed persistence" in result["failures"]


def test_gate_rejects_material_scenario_macro_f1_regression():
    report = copy.deepcopy(current_evaluation())
    report["scenarios"]["night"]["candidate"]["macro_f1"] = (
        report["scenarios"]["night"]["persistence"]["macro_f1"] - 0.02
    )

    result = evaluate_promotion(report)

    assert result["status"] == "failed"
    assert "night macro-F1 regresses beyond tolerance" in result["failures"]


def test_gate_rejects_missing_scenario_metrics():
    report = copy.deepcopy(current_evaluation())
    del report["scenarios"]["night"]

    result = evaluate_promotion(report)

    assert result["status"] == "failed"
    assert any("required scenarios are missing: night" in failure for failure in result["failures"])

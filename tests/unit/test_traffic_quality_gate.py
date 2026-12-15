import copy
import json
from pathlib import Path

from ai_engine.traffic.quality_gate import _audit_evaluation_section, evaluate_promotion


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


def test_gate_rejects_confusion_matrix_record_mismatch():
    report = copy.deepcopy(current_evaluation())
    report["scenarios"]["night"]["confusion_matrix"][0][0] += 1

    result = evaluate_promotion(report)

    assert result["status"] == "failed"
    assert "night confusion matrix total does not match records" in result["failures"]


def test_gate_rejects_class_scores_inconsistent_with_confusion_matrix():
    report = copy.deepcopy(current_evaluation())
    report["overall"]["class_report"]["1"]["precision"] = 0.99

    result = evaluate_promotion(report)

    assert result["status"] == "failed"
    assert any("overall class 1 precision disagrees" in failure for failure in result["failures"])


def _refresh_candidate_metrics_from_confusion_matrix(section):
    matrix = section["confusion_matrix"]
    row_totals = [sum(row) for row in matrix]
    column_totals = [sum(matrix[row][column] for row in range(4)) for column in range(4)]
    total = sum(row_totals)
    class_metrics = []
    for label in range(4):
        tp = matrix[label][label]
        precision = tp / column_totals[label] if column_totals[label] else 0.0
        recall = tp / row_totals[label] if row_totals[label] else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
        section["class_report"][str(label)] = {
            "precision": precision,
            "recall": recall,
            "f1-score": f1,
            "support": row_totals[label],
        }
        class_metrics.append((precision, recall, f1))
    accuracy = sum(matrix[label][label] for label in range(4)) / total
    macro_precision = sum(item[0] for item in class_metrics) / 4
    macro_recall = sum(item[1] for item in class_metrics) / 4
    macro_f1 = sum(item[2] for item in class_metrics) / 4
    supported_recalls = [
        class_metrics[label][1] for label in range(4) if row_totals[label] > 0
    ]
    section["candidate"].update({
        "accuracy": accuracy,
        "macro_f1": macro_f1,
        "balanced_accuracy": sum(supported_recalls) / len(supported_recalls),
    })
    section["class_report"]["accuracy"] = accuracy
    section["class_report"]["macro avg"] = {
        "precision": macro_precision,
        "recall": macro_recall,
        "f1-score": macro_f1,
    }


def test_gate_rejects_scenario_confusion_matrices_that_do_not_aggregate_to_overall():
    report = copy.deepcopy(current_evaluation())
    matrix = report["scenarios"]["afternoon"]["confusion_matrix"]
    matrix[0][0] -= 1
    matrix[0][1] += 1
    _refresh_candidate_metrics_from_confusion_matrix(report["scenarios"]["afternoon"])

    result = evaluate_promotion(report)

    assert result["status"] == "failed"
    assert "scenario confusion matrices do not sum to overall confusion matrix" in result["failures"]


def test_gate_rejects_scenario_counts_that_do_not_sum_to_overall():
    report = copy.deepcopy(current_evaluation())
    report["scenarios"]["night"]["records"] -= 1

    result = evaluate_promotion(report)

    assert result["status"] == "failed"
    assert "scenario record totals do not match overall records" in result["failures"]


def test_integrity_audit_handles_classes_absent_from_true_labels():
    section = {
        "records": 10,
        "candidate": {
            "accuracy": 1.0,
            "macro_f1": 0.5,
            "balanced_accuracy": 1.0,
        },
        "confusion_matrix": [
            [6, 0, 0, 0],
            [0, 4, 0, 0],
            [0, 0, 0, 0],
            [0, 0, 0, 0],
        ],
        "class_report": {
            "0": {"precision": 1.0, "recall": 1.0, "f1-score": 1.0, "support": 6},
            "1": {"precision": 1.0, "recall": 1.0, "f1-score": 1.0, "support": 4},
            "2": {"precision": 0.0, "recall": 0.0, "f1-score": 0.0, "support": 0},
            "3": {"precision": 0.0, "recall": 0.0, "f1-score": 0.0, "support": 0},
            "macro avg": {"precision": 0.5, "recall": 0.5, "f1-score": 0.5},
        },
    }
    failures = []

    passed = _audit_evaluation_section("synthetic", section, failures)

    assert passed
    assert failures == []

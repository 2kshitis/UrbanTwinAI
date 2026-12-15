"""Promotion checks for simulation-backed traffic model candidates."""

from __future__ import annotations

import argparse
import json
import math
from pathlib import Path
from typing import Any


REQUIRED_SCENARIOS = {
    "early_morning",
    "morning_rush",
    "afternoon",
    "evening_rush",
    "night",
    "variable_demand",
}
METRIC_TOLERANCE = 0.001


def _valid_metric(value: Any) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
        and 0 <= value <= 1
    )



def _valid_count(value: Any) -> bool:
    return (
        isinstance(value, (int, float))
        and not isinstance(value, bool)
        and math.isfinite(value)
        and value >= 0
        and float(value).is_integer()
    )


def _matches(value: Any, expected: float) -> bool:
    return _valid_metric(value) and abs(value - expected) <= 1e-6


def _valid_confusion_matrix(matrix: Any) -> bool:
    return (
        isinstance(matrix, list)
        and len(matrix) == 4
        and all(isinstance(row, list) and len(row) == 4 for row in matrix)
        and all(_valid_count(value) for row in matrix for value in row)
    )


def _audit_evaluation_section(
    name: str,
    section: dict[str, Any],
    failures: list[str],
) -> bool:
    """Check that summarized classification metrics agree with their confusion matrix."""
    section_failures: list[str] = []
    records = section.get("records")
    if not _valid_count(records) or records <= 0:
        section_failures.append(f"{name} record count is missing or invalid")

    matrix = section.get("confusion_matrix")
    if not _valid_confusion_matrix(matrix):
        section_failures.append(f"{name} confusion matrix is missing or invalid")
        failures.extend(section_failures)
        return False

    row_totals = [sum(row) for row in matrix]
    column_totals = [sum(matrix[row][column] for row in range(4)) for column in range(4)]
    total = sum(row_totals)
    if _valid_count(records) and total != records:
        section_failures.append(f"{name} confusion matrix total does not match records")

    class_report = section.get("class_report")
    if not isinstance(class_report, dict):
        section_failures.append(f"{name} class report is missing or invalid")
        failures.extend(section_failures)
        return False

    candidate = section.get("candidate", section)
    if not isinstance(candidate, dict):
        section_failures.append(f"{name} candidate metrics are invalid")
        failures.extend(section_failures)
        return False

    class_f1: list[float] = []
    class_precision: list[float] = []
    class_recall: list[float] = []
    for label in range(4):
        key = str(label)
        metrics = class_report.get(key)
        if not isinstance(metrics, dict):
            section_failures.append(f"{name} class report is missing label {key}")
            continue

        tp = matrix[label][label]
        support = row_totals[label]
        predicted = column_totals[label]
        precision = tp / predicted if predicted else 0.0
        recall = tp / support if support else 0.0
        f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0

        if not _valid_count(metrics.get("support")) or metrics["support"] != support:
            section_failures.append(f"{name} class {key} support disagrees with confusion matrix")
        for metric, expected in (
            ("precision", precision),
            ("recall", recall),
            ("f1-score", f1),
        ):
            if not _matches(metrics.get(metric), expected):
                section_failures.append(f"{name} class {key} {metric} disagrees with confusion matrix")

        class_precision.append(precision)
        class_recall.append(recall)
        class_f1.append(f1)

    if len(class_f1) == 4:
        accuracy = sum(matrix[label][label] for label in range(4)) / total if total else 0.0
        macro_f1 = sum(class_f1) / 4
        supported_recalls = [
            recall for recall, support in zip(class_recall, row_totals)
            if support > 0
        ]
        balanced_accuracy = (
            sum(supported_recalls) / len(supported_recalls)
            if supported_recalls else 0.0
        )
        macro_recall = sum(class_recall) / 4
        for metric, expected in (
            ("accuracy", accuracy),
            ("macro_f1", macro_f1),
            ("balanced_accuracy", balanced_accuracy),
        ):
            if not _matches(candidate.get(metric), expected):
                section_failures.append(f"{name} candidate {metric} disagrees with confusion matrix")

        macro_report = class_report.get("macro avg")
        if isinstance(macro_report, dict):
            for metric, expected in (
                ("precision", sum(class_precision) / 4),
                ("recall", macro_recall),
                ("f1-score", macro_f1),
            ):
                if not _matches(macro_report.get(metric), expected):
                    section_failures.append(f"{name} macro average {metric} disagrees with confusion matrix")

    failures.extend(section_failures)
    return not section_failures


def evaluate_promotion(report: dict[str, Any]) -> dict[str, Any]:
    """Require a global gain and prevent material scenario-level macro-F1 regression.

    This gate measures held-out SUMO performance only. It does not establish
    field calibration or real-world traffic accuracy.
    """
    failures: list[str] = []
    checks: list[dict[str, Any]] = []

    overall = report.get("overall")
    if not isinstance(overall, dict):
        failures.append("overall metrics are missing")
        overall = {}
    else:
        integrity_failures: list[str] = []
        integrity_passed = _audit_evaluation_section("overall", overall, integrity_failures)
        checks.append({
            "name": "evaluation_metrics_match_confusion_matrix",
            "section": "overall",
            "passed": integrity_passed,
        })
        failures.extend(integrity_failures)

    candidate = overall.get("candidate", {})
    persistence = overall.get("persistence", {})
    if not isinstance(candidate, dict):
        failures.append("overall candidate metrics are invalid")
        candidate = {}
    if not isinstance(persistence, dict):
        failures.append("overall persistence metrics are invalid")
        persistence = {}
    for name, metrics in (("candidate", candidate), ("persistence", persistence)):
        for metric in ("macro_f1", "balanced_accuracy"):
            if not _valid_metric(metrics.get(metric)):
                failures.append(f"overall {name}.{metric} is missing or invalid")

    if _valid_metric(candidate.get("macro_f1")) and _valid_metric(persistence.get("macro_f1")):
        passed = candidate["macro_f1"] > persistence["macro_f1"]
        checks.append({
            "name": "overall_macro_f1_beats_persistence",
            "passed": passed,
            "candidate": candidate["macro_f1"],
            "persistence": persistence["macro_f1"],
        })
        if not passed:
            failures.append("overall macro-F1 does not exceed persistence")

    if _valid_metric(candidate.get("balanced_accuracy")) and _valid_metric(persistence.get("balanced_accuracy")):
        delta = candidate["balanced_accuracy"] - persistence["balanced_accuracy"]
        passed = delta >= -METRIC_TOLERANCE
        checks.append({
            "name": "overall_balanced_accuracy_not_materially_worse",
            "passed": passed,
            "candidate": candidate["balanced_accuracy"],
            "persistence": persistence["balanced_accuracy"],
            "tolerance": METRIC_TOLERANCE,
        })
        if not passed:
            failures.append("overall balanced accuracy regresses beyond tolerance")

    scenarios = report.get("scenarios")
    if not isinstance(scenarios, dict):
        failures.append("scenario metrics are missing")
        scenarios = {}

    missing = sorted(REQUIRED_SCENARIOS - set(scenarios))
    if missing:
        failures.append(f"required scenarios are missing: {', '.join(missing)}")

    for scenario in sorted(REQUIRED_SCENARIOS & set(scenarios)):
        metrics = scenarios[scenario]
        if not isinstance(metrics, dict):
            failures.append(f"{scenario} metrics are invalid")
            continue
        integrity_failures = []
        integrity_passed = _audit_evaluation_section(
            scenario, metrics, integrity_failures
        )
        checks.append({
            "name": "evaluation_metrics_match_confusion_matrix",
            "section": scenario,
            "passed": integrity_passed,
        })
        failures.extend(integrity_failures)

        scenario_candidate = metrics.get("candidate", {})
        scenario_persistence = metrics.get("persistence", {})
        if not isinstance(scenario_candidate, dict) or not isinstance(scenario_persistence, dict):
            failures.append(f"{scenario} candidate or persistence metrics are invalid")
            continue
        c_f1 = scenario_candidate.get("macro_f1")
        p_f1 = scenario_persistence.get("macro_f1")
        if not _valid_metric(c_f1) or not _valid_metric(p_f1):
            failures.append(f"{scenario} macro-F1 is missing or invalid")
            continue

        passed = c_f1 - p_f1 >= -METRIC_TOLERANCE
        checks.append({
            "name": "scenario_macro_f1_not_materially_worse",
            "scenario": scenario,
            "passed": passed,
            "candidate": c_f1,
            "persistence": p_f1,
            "tolerance": METRIC_TOLERANCE,
        })
        if not passed:
            failures.append(f"{scenario} macro-F1 regresses beyond tolerance")

    scenario_matrices = [
        scenarios.get(name, {}).get("confusion_matrix")
        for name in REQUIRED_SCENARIOS
        if isinstance(scenarios.get(name), dict)
    ]
    overall_matrix = overall.get("confusion_matrix") if isinstance(overall, dict) else None
    if (
        len(scenario_matrices) == len(REQUIRED_SCENARIOS)
        and _valid_confusion_matrix(overall_matrix)
        and all(_valid_confusion_matrix(matrix) for matrix in scenario_matrices)
    ):
        scenario_matrix_total = [
            [
                sum(matrix[row][column] for matrix in scenario_matrices)
                for column in range(4)
            ]
            for row in range(4)
        ]
        if scenario_matrix_total != overall_matrix:
            failures.append(
                "scenario confusion matrices do not sum to overall confusion matrix"
            )

    if isinstance(overall, dict) and isinstance(scenarios, dict):
        overall_records = overall.get("records")
        scenario_records = [scenarios[name].get("records") for name in REQUIRED_SCENARIOS
                            if isinstance(scenarios.get(name), dict)]
        if (
            _valid_count(overall_records)
            and len(scenario_records) == len(REQUIRED_SCENARIOS)
            and all(_valid_count(value) for value in scenario_records)
            and sum(scenario_records) != overall_records
        ):
            failures.append("scenario record totals do not match overall records")

    if report.get("real_world_validated") is not False:
        failures.append("report must preserve real_world_validated=false for this simulation-only gate")

    return {
        "status": "passed" if not failures else "failed",
        "scope": "held-out SUMO simulation only",
        "model": report.get("model"),
        "seed": report.get("seed"),
        "checks": checks,
        "failures": failures,
        "real_world_validated": False,
    }


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("report", type=Path, help="Fresh-seed evaluation JSON")
    args = parser.parse_args()
    result = evaluate_promotion(json.loads(args.report.read_text(encoding="utf-8")))
    print(json.dumps(result, indent=2))
    return 0 if result["status"] == "passed" else 1


if __name__ == "__main__":
    raise SystemExit(main())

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

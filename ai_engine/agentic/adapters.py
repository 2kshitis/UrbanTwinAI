"""Pure read-only adapters; no network calls or operational actions."""
from datetime import datetime, timedelta
from math import isfinite
from ai_engine.config import city
from .contracts import Observation

def metric(module, name, value, unit, source, kind, at, scope, limitations, stale=False):
    valid = type(value) in (int, float) and isfinite(value) and value >= 0
    return Observation(module, name, float(value) if valid else None, unit,
                       source, kind, at if valid else None, scope,
                       ("stale" if stale else "available") if valid else "missing",
                       tuple(limitations))

def traffic(payload, evaluated_at):
    ready = payload.get("status") == "ready"
    scope = f"SUMO replay: {payload.get('scenario')}, minute {payload.get('minute')}"
    return metric("traffic", "predicted_severe_roads", payload.get("predicted_severe_roads") if ready else None,
                  "roads", "SUMO / traffic model", "simulation", evaluated_at, scope,
                  ("Timestamp is evaluation time, not real traffic observation.", "Not real-world validated."))

def flood(payload, evaluated_at):
    value = payload.get("mean_score")
    if type(value) not in (int, float) or not 0 <= value <= 100 or not payload.get("available"):
        value = None
    return metric("flood", "mean_susceptibility", value, "index 0-100", "UrbanTwin flood model",
                  "heuristic", evaluated_at, "Roads with available terrain indicators",
                  ("Timestamp is scenario evaluation time.", "Not flood depth or probability."))

def environment(payload, now):
    candidates = []
    if payload.get("status") == "available":
        for t, v in zip(payload.get("times", []), payload.get("pollutants", {}).get("pm2_5", [])):
            try:
                at = datetime.fromisoformat(t)
                if at.utcoffset() is not None and at <= now:
                    candidates.append((at, v))
            except (ValueError, TypeError):
                continue
    at, value = max(candidates, key=lambda item: item[0]) if candidates else (now, None)
    stale = payload.get("stale") is True or now - at >= timedelta(hours=1)
    return metric("environment", "pm2_5", value, "μg/m³", "Open-Meteo / CAMS global",
                  "modeled", at, f"{city()['name']} approximately 45 km model grid",
                  ("Not station observations or street-level exposure.",), stale)

def energy(payload):
    balance = payload.get("balance", {})
    value = balance.get("totals", {}).get("deficit_kwh") if balance.get("complete") else None
    rows = balance.get("rows", [])
    try:
        at = datetime.fromisoformat(rows[-1]["interval_end_utc"])
        if at.utcoffset() is None:
            raise ValueError("Missing timezone")
    except (IndexError, KeyError, ValueError, TypeError):
        at, value = None, None
    return metric("energy", "scenario_deficit", value, "kWh", "UrbanTwin synthetic demand and PV",
                  "simulation", at, "Hypothetical 24-hour system",
                  ("Timestamp is interval end, not measurement.", "Mode: "+str(payload.get("mode", "unknown")),
                   "Not measured utility demand or outage risk.",
                   "Historical forecast replay is used when live weather retrieval is unavailable; it is not current weather." if payload.get("mode") == "historical_forecast_replay" else "Last successful forecast retained during provider failure; not current weather." if payload.get("mode") == "cached_forecast" else "Forecast data is modeled, not observed."), payload.get("mode") in ("historical_forecast_replay", "cached_forecast"))

def emergency(payload, evaluated_at):
    rows = payload.get("incidents")
    valid = payload.get("simulation_only") is True and isinstance(rows, list) and all(
        isinstance(row, dict) and row.get("status") in ("Open", "Resolved")
        and row.get("severity") in ("Low", "Moderate", "High", "Critical")
        for row in rows)
    value = sum(row["status"] == "Open" and row["severity"] == "Critical" for row in rows) if valid else None
    return metric("emergency", "critical_open_scenarios", value, "scenarios",
                  "UrbanTwin research incident store", "simulation", evaluated_at,
                  "Authorized research scenario records",
                  ("Not real incidents or medical triage.", "Timestamp is evaluation time.",
                   "Count applies only to supplied records, not citywide incidents.",
                   "Protected incident records are not included in public scenario evaluations." if not valid else "Authorized simulation records only."))

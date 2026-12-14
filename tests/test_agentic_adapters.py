from datetime import datetime, timezone, timedelta
from ai_engine.agentic import adapters

NOW = datetime(2026, 12, 4, 12, tzinfo=timezone.utc)

def test_traffic():
    assert adapters.traffic(dict(status="ready", scenario="morning_rush", minute=60, predicted_severe_roads=4), NOW).value == 4
    assert adapters.traffic({}, NOW).availability == "missing"

def test_flood():
    assert adapters.flood(dict(mean_score=30, available=10), NOW).value == 30
    assert adapters.flood(dict(mean_score=101, available=10), NOW).availability == "missing"

def test_environment():
    payload = dict(status="available", times=[(NOW-timedelta(hours=2)).isoformat(), (NOW+timedelta(hours=1)).isoformat()], pollutants={"pm2_5":[20, 99]})
    result = adapters.environment(payload, NOW)
    assert result.value == 20 and result.availability == "stale"
    assert adapters.environment({}, NOW).availability == "missing"

def test_environment_explicit_stale_flag():
    payload = dict(status="available", stale=True, times=[(NOW-timedelta(minutes=5)).isoformat()], pollutants={"pm2_5":[18]})
    result = adapters.environment(payload, NOW)
    assert result.value == 18
    assert result.availability == "stale"

def test_environment_recent_fresh_value_stays_available():
    payload = dict(status="available", stale=False, times=[(NOW-timedelta(minutes=5)).isoformat()], pollutants={"pm2_5":[18]})
    result = adapters.environment(payload, NOW)
    assert result.value == 18
    assert result.availability == "available"

def test_energy():
    payload = dict(mode="historical_forecast_replay", balance=dict(complete=True, totals={"deficit_kwh":12}, rows=[{"interval_end_utc":NOW.isoformat()}]))
    assert adapters.energy(payload).availability == "stale"
    assert adapters.energy({}).value is None

def test_emergency():
    assert adapters.emergency(dict(simulation_only=True, incidents=[]), NOW).value == 0
    assert adapters.emergency(dict(simulation_only=True, incidents=[dict(status="Open", severity="Critical")]), NOW).value == 1
    assert adapters.emergency(dict(incidents=[]), NOW).availability == "missing"
    assert adapters.emergency(dict(simulation_only=True, incidents=[{}]), NOW).availability == "missing"

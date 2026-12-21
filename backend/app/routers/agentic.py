from datetime import datetime, timezone
from contextlib import closing
import logging
from fastapi import APIRouter, Query, Response, Header, HTTPException
from ai_engine.agentic import adapters
from ai_engine.agentic.agents import run_agents

router = APIRouter(prefix="/api/v1/agentic", tags=["Research Agentic Intelligence"])
log = logging.getLogger(__name__)

def collect(loader, adapter, *args):
    try:
        return adapter(loader(), *args)
    except Exception:
        log.exception("Agentic module unavailable")
        return adapter({}, *args)

def emergency_evidence(authorization):
    from backend.app.routers import emergency
    if not authorization:
        return {}
    emergency.authorize(authorization)
    with closing(emergency.database()) as connection:
        db = next(connection)
        return emergency.list_incidents(db)

@router.get("/scenario")
def scenario(response: Response,
             traffic_scenario: str = Query("morning_rush", pattern="^(early_morning|morning_rush|afternoon|evening_rush|night|variable_demand)$"),
             minute: int = Query(60, ge=1, le=235),
             rainfall: float = Query(50, ge=0, le=300),
             duration_minutes: float = Query(120, gt=0, le=1440),
             runoff_coefficient: float = Query(.8, ge=0, le=1),
             drainage_mm_h: float = Query(10, ge=0, le=300),
             maximum_speed_reduction: float = Query(.5, ge=0, le=.9),
             authorization: str = Header(default="")):
    from ai_engine.traffic.inference import predict_frame
    from backend.app.routers import flood, environment, energy
    now = datetime.now(timezone.utc)
    response.headers["Cache-Control"] = "no-store"
    from ai_engine.flood.mobility import couple
    traffic_payload = {}
    flood_payload = {}
    from ai_engine.config import module_enabled
    try:
        if module_enabled("traffic_ai"):
            traffic_payload = predict_frame(traffic_scenario, minute)
    except Exception:
        log.exception("Traffic scenario unavailable")
    try:
        flood_payload = flood.scenario(rainfall, duration_minutes, runoff_coefficient, drainage_mm_h)
    except Exception:
        log.exception("Flood scenario unavailable")
    emergency_payload = {}
    if authorization:
        try:
            emergency_payload = emergency_evidence(authorization)
        except HTTPException as exc:
            if exc.status_code != 503:
                raise
            log.warning("Emergency research evidence unavailable")
    observations = [
        adapters.traffic(traffic_payload, now),
        adapters.flood(flood_payload, now),
        collect(environment.service.get, adapters.environment, now),
        collect(lambda: energy.scenario(Response(), 5, .8, 5, "residential", .02), adapters.energy),
        adapters.emergency(emergency_payload, now),
    ]
    result = run_agents(observations)
    result["scenario"] = {"traffic": traffic_scenario, "minute": minute, "rainfall_mm_h": rainfall,
                          "duration_minutes": duration_minutes,
                          "runoff_coefficient": runoff_coefficient,
                          "drainage_mm_h": drainage_mm_h}
    result["scenario"]["maximum_speed_reduction"] = maximum_speed_reduction
    impact = {"status": "unavailable", "real_world_validated": False,
              "limitation": "Hypothetical linear speed stress; not calibrated impact or safe routing advice."}
    if traffic_payload.get("status") == "ready" and flood_payload.get("available"):
        try:
            scores = {r["road_id"]: r["score"] for r in flood_payload["roads"]}
            roads = couple(traffic_payload["predictions"], scores, maximum_speed_reduction)
            matched = [r for r in roads if r["status"] == "available"]
            impact.update(status="available" if matched else "unavailable",
                          traffic_roads=len(roads), matched_roads=len(matched),
                          unavailable_roads=len(roads)-len(matched),
                          mean_baseline_speed_kmh=round(sum(r["baseline_speed_kmh"] for r in matched)/len(matched), 4) if matched else None,
                          mean_scenario_speed_kmh=round(sum(r["scenario_speed_kmh"] for r in matched)/len(matched), 4) if matched else None,
                          mean_speed_reduction_kmh=round(sum(r["baseline_speed_kmh"]-r["scenario_speed_kmh"] for r in matched)/len(matched), 4) if matched else None)
        except Exception:
            log.exception("Integrated mobility impact unavailable")
    result["mobility_impact"] = impact
    result["evaluated_at"] = now.isoformat()
    return result


@router.get("/cascade")
def cascade(response: Response,
            origin: str = Query("flood", pattern="^(traffic|flood|environment|energy|emergency)$"),
            stress: float = Query(0.8, ge=0, le=1),
            transfer: float = Query(0.5, ge=0, le=1)):
    from ai_engine.agentic.cascade import simulate_cascade
    response.headers["Cache-Control"] = "no-store"
    return simulate_cascade(origin, stress, transfer)

"""Illustrative cross-module scenario analysis; not an operational hazard forecast."""
from fastapi import APIRouter, Query

from ai_engine.config import city

router = APIRouter(prefix="/api/v1/intelligence", tags=["Urban Intelligence"])

@router.get("/scenario")
def scenario(
    rainfall_mm_h: float = Query(0, ge=0, le=300),
    drainage_capacity_mm_h: float = Query(30, gt=0, le=300),
    exposed_road_fraction: float = Query(0.1, ge=0, le=1),
):
    excess = max(0.0, rainfall_mm_h - drainage_capacity_mm_h)
    stress = min(1.0, excess / drainage_capacity_mm_h)
    disruption = stress * exposed_road_fraction
    return {
        "mode": "hypothetical_simulation",
        "real_world_validated": False,
        "inputs": {
            "rainfall_mm_h": rainfall_mm_h,
            "drainage_capacity_mm_h": drainage_capacity_mm_h,
            "assumed_exposed_road_fraction": exposed_road_fraction,
        },
        "environment": {"rainfall_excess_mm_h": round(excess, 3)},
        "flood": {"illustrative_drainage_stress": round(stress, 4)},
        "mobility": {"illustrative_disruption_index": round(disruption, 4)},
        "response": {
            "recommendation": "Evaluate hypothetical road closures in SUMO" if disruption > 0 else "No disruption indicated by this scenario",
            "routing_executed": False,
        },
        "limitations": [
            "Inputs are user-defined assumptions, not live observations.",
            "No terrain, hydrology, road-level exposure or emergency routing model is applied.",
            "Indices are illustrative, not probabilities or forecasts.",
            "Not suitable for real-world emergency decisions.",
        ],
    }


@router.get("/environment-traffic")
def environment_traffic(
    date: str = Query("2024-12-30"),
    traffic_scenario: str = Query("morning_rush"),
    minute: int = Query(60, ge=1, le=235),
):
    from backend.app.routers.environment import forecast_replay
    from backend.app.routers.traffic_ai import execute
    from ai_engine.traffic.inference import predict_frame
    from fastapi import HTTPException

    if traffic_scenario not in {"early_morning", "morning_rush", "afternoon", "evening_rush", "night", "variable_demand"}:
        raise HTTPException(status_code=400, detail="Unsupported traffic scenario")
    environment = forecast_replay(date)
    traffic = execute(predict_frame, traffic_scenario, minute)
    if traffic.get("status") != "ready" or not traffic.get("observed_roads") or not traffic.get("distribution"):
        raise HTTPException(status_code=503, detail="Traffic scenario unavailable")
    return {
        "mode": "hypothetical_simulation",
        "real_world_validated": False,
        "environment": environment,
        "traffic": {
            "source": "SUMO simulation replay",
            "scenario": traffic_scenario,
            "simulation_minute": minute,
            "forecast_minute": traffic["forecast_minute"],
            "simulated_roads": traffic["observed_roads"],
            "predicted_congestion_distribution": traffic["distribution"],
            "real_time_traffic": False,
        },
        "limitations": [
            "Historical environmental and simulated traffic inputs are not synchronized.",
            "No causal pollution attribution or street-level pollution estimate.",
            "Not an operational forecast or health or emergency recommendation.",
        ],
    }

@router.get("/road-exposure")
def road_exposure(
    longitude: float = Query(city()['longitude'], ge=-180, le=180),
    latitude: float = Query(city()['latitude'], ge=-90, le=90),
    radius_m: float = Query(500, gt=0, le=2000),
    rainfall_mm_h: float = Query(45, ge=0, le=300),
    drainage_capacity_mm_h: float = Query(30, gt=0, le=300),
):
    """Intersect an assumed circular exposure zone with existing road geometry."""
    from backend.app.road_exposure import load_roads, select_roads
    roads = load_roads()
    selected = select_roads(roads, longitude, latitude, radius_m)
    stress = min(1.0, max(0.0, rainfall_mm_h - drainage_capacity_mm_h) / drainage_capacity_mm_h)
    return {
        "mode": "hypothetical_geographic_exposure",
        "real_world_validated": False,
        "zone": {"longitude": longitude, "latitude": latitude, "radius_m": radius_m},
        "intersecting_segments": len(selected),
        "total_segments": len(roads),
        "illustrative_drainage_stress": stress,
        "roads": selected,
        "limitations": ["User-defined circular zone, not a modeled flood extent.",
                        "No terrain, drainage network or inundation depth data.",
                        "Intersection does not imply road closure or unsafe travel."],
    }

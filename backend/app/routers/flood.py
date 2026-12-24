"""Experimental road susceptibility API, not emergency guidance."""
import hashlib
import json
import sys
from functools import lru_cache
from pathlib import Path
from fastapi import APIRouter, Query, HTTPException
from ai_engine.flood.rainfall import rainfall_balance
from ai_engine.flood.susceptibility import assess_road
from ai_engine.config import data_file, module_enabled, settings

router = APIRouter(prefix="/api/v1/flood", tags=["Experimental Flood Intelligence"])
ROOT = Path(__file__).resolve().parents[3]


def _validate_indicators(manifest, rows):
    if not isinstance(manifest, dict) or not isinstance(rows, dict):
        raise ValueError("Expected flood manifest and indicators to be objects")
    for field in ("sha256", "limitations"):
        if not isinstance(manifest.get(field), str) or not manifest[field].strip():
            raise ValueError(f"Invalid flood manifest field: {field}")
    if any(type(manifest.get(key)) is not int for key in ("roads", "available")):
        raise ValueError("Invalid flood manifest counts")
    if not 0 <= manifest["available"] <= manifest["roads"]:
        raise ValueError("Invalid available road count")

    measurements = ("maximum_geometric_fill_m", "maximum_contributing_area_m2", "waterway_distance_m")
    available = 0
    for row in rows.values():
        if not isinstance(row, dict) or not isinstance(row.get("status"), str):
            raise ValueError("Invalid flood indicator record")
        if not row["status"].strip():
            raise ValueError("Empty flood indicator status")
        if row["status"] != "available":
            continue
        available += 1
        for key in measurements:
            if key not in row:
                raise ValueError(f"Missing flood indicator: {key}")
            value = row[key]
            # assess_road handles explicit nulls and negative readings per road.
            if value is None:
                continue
            if type(value) not in (int, float) or not -sys.float_info.max <= value <= sys.float_info.max:
                raise ValueError(f"Invalid flood indicator: {key}")
    if available != manifest["available"]:
        raise ValueError("Available road count mismatch")


@lru_cache(maxsize=1)
def load_indicators():
    indicators = data_file("flood/road_terrain_indicators.json")
    if indicators is None:
        raise FileNotFoundError("Road indicators unavailable")
    raw = indicators.read_bytes()
    manifest = json.loads((indicators.parent/"terrain_indicator_manifest.json").read_text())
    rows = json.loads(raw)
    _validate_indicators(manifest, rows)
    if hashlib.sha256(raw).hexdigest() != manifest["sha256"]:
        raise ValueError("Indicator checksum mismatch")
    if len(rows) != manifest["roads"]:
        raise ValueError("Indicator count mismatch")
    return rows, manifest

def dataset():
    try:
        return load_indicators()
    except (OSError, ValueError, KeyError) as exc:
        raise HTTPException(503, "Verified flood indicators unavailable") from exc

@router.get("/status")
def status():
    rows, manifest = dataset()
    return {"status":"ready","model_version":"0.2-experimental","roads":len(rows),
            "available":manifest["available"],"real_world_validated":False,
            "limitations":manifest["limitations"]}

@router.get("/scenario")
def scenario(intensity_mm_h: float = Query(50, ge=0, le=300),
             duration_minutes: float = Query(120, gt=0, le=1440),
             runoff_coefficient: float = Query(.8, ge=0, le=1),
             drainage_mm_h: float = Query(10, ge=0, le=300)):
    rows, _ = dataset()
    args = (intensity_mm_h, duration_minutes, runoff_coefficient, drainage_mm_h)
    balance = rainfall_balance(*args)
    results = [{"road_id":k, **assess_road(v,*args)} for k,v in rows.items()]
    scores = [r["score"] for r in results if r["score"] is not None]
    return {"model_version":"0.2-experimental","real_world_validated":False,
            "water_balance":balance,"road_count":len(results),
            "available":len(scores),"mean_score":round(sum(scores)/len(scores),3) if scores else None,
            "roads":results,"limitations":"Exploratory index with uncalibrated weights; not flood probability, depth, or safe routing advice."}


@router.get("/mobility")
def mobility(traffic_scenario: str = Query("morning_rush"),
             minute: int = Query(60, ge=1, le=240),
             intensity_mm_h: float = Query(50, ge=0, le=300),
             duration_minutes: float = Query(120, gt=0, le=1440),
             runoff_coefficient: float = Query(.8, ge=0, le=1),
             drainage_mm_h: float = Query(10, ge=0, le=300),
             maximum_speed_reduction: float = Query(.5, ge=0, le=.9)):
    if not module_enabled("traffic_ai"):
        raise HTTPException(503, "Traffic forecast model is switched off for this city")
    from ai_engine.traffic.inference import predict_frame
    from ai_engine.flood.mobility import couple
    rows, _ = dataset()
    args = (intensity_mm_h, duration_minutes, runoff_coefficient, drainage_mm_h)
    try:
        traffic = predict_frame(traffic_scenario, minute)
    except ValueError as exc:
        raise HTTPException(400, str(exc)) from exc
    scores = {k:assess_road(v,*args)["score"] for k,v in rows.items()}
    results = couple(traffic["predictions"], scores, maximum_speed_reduction)
    available = [r for r in results if r["status"]=="available"]
    return {"mode":"hypothetical_speed_stress","real_world_validated":False,
            "traffic_scenario":traffic_scenario,"minute":minute,
            "maximum_speed_reduction":maximum_speed_reduction,
            "water_balance":rainfall_balance(*args),
            "traffic_roads":len(results),"matched_roads":len(available),
            "unavailable_roads":len(results)-len(available),
            "roads":results,
            "limitations":"Assumed linear speed reduction on SUMO replay speeds, not a calibrated flood impact model. No traffic redistribution, closures or safe routing inferred."}


@lru_cache(maxsize=1)
def routing_graph():
    from ai_engine.flood.routing import load_graph
    network = ROOT/settings()["data"]["network"]
    if not network.is_file():
        # Inside the Docker image only the built frontend exists, not frontend/public.
        relative = Path(settings()["data"]["network"])
        if relative.parts[:2] == ("frontend", "public"):
            network = ROOT/"frontend"/"dist"/Path(*relative.parts[2:])
    return load_graph(network)

@router.get("/routing/endpoints")
def routing_endpoints():
    rows, _ = dataset()
    try:
        _, costs = routing_graph()
    except (OSError, ValueError) as exc:
        raise HTTPException(503,"Routing network unavailable") from exc
    return {"road_ids":sorted(k for k in costs if rows.get(k,{}).get("status")=="available"),
            "real_world_validated":False}

@router.get("/routing")
def routing(start: str = Query(...,min_length=1,max_length=128),
            end: str = Query(...,min_length=1,max_length=128),
            intensity_mm_h: float = Query(50,ge=0,le=300),
            duration_minutes: float = Query(120,gt=0,le=1440),
            runoff_coefficient: float = Query(.8,ge=0,le=1),
            drainage_mm_h: float = Query(10,ge=0,le=300),
            maximum_speed_reduction: float = Query(.5,ge=0,le=.9)):
    from ai_engine.flood.routing import compare_routes
    rows,_=dataset()
    try:
        graph,costs=routing_graph()
    except (OSError,ValueError) as exc:
        raise HTTPException(503,"Routing network unavailable") from exc
    scores={k:assess_road(v,intensity_mm_h,duration_minutes,runoff_coefficient,drainage_mm_h)["score"] for k,v in rows.items()}
    try:
        result=compare_routes(graph,costs,scores,start,end,maximum_speed_reduction)
    except ValueError as exc:
        raise HTTPException(400,str(exc)) from exc
    return {**result,"start":start,"end":end,"mode":"hypothetical_static_reference_routing",
            "maximum_speed_reduction":maximum_speed_reduction,
            "water_balance":rainfall_balance(intensity_mm_h,duration_minutes,runoff_coefficient,drainage_mm_h)}


@router.get("/response")
def response(origins: list[str] = Query(...,min_length=1,max_length=10),
             destination: str = Query(...,min_length=1,max_length=128),
             intensity_mm_h: float = Query(50,ge=0,le=300),
             duration_minutes: float = Query(120,gt=0,le=1440),
             runoff_coefficient: float = Query(.8,ge=0,le=1),
             drainage_mm_h: float = Query(10,ge=0,le=300),
             maximum_speed_reduction: float = Query(.5,ge=0,le=.9)):
    from ai_engine.flood.response import compare_dispatch
    if any(not origin or len(origin)>128 for origin in origins):
        raise HTTPException(422,"Invalid origin road ID")
    rows,_=dataset()
    try:
        graph,costs=routing_graph()
    except (OSError,ValueError) as exc:
        raise HTTPException(503,"Routing network unavailable") from exc
    args=(intensity_mm_h,duration_minutes,runoff_coefficient,drainage_mm_h)
    scores={k:assess_road(v,*args)["score"] for k,v in rows.items()}
    try:
        result=compare_dispatch(graph,costs,scores,origins,destination,maximum_speed_reduction)
    except ValueError as exc:
        raise HTTPException(400,str(exc)) from exc
    return {**result,"water_balance":rainfall_balance(*args),
            "maximum_speed_reduction":maximum_speed_reduction}

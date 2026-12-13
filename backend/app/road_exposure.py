"""Spatial screening only; no hydrological model."""
import json
import math
from functools import lru_cache
from pathlib import Path
from fastapi import HTTPException

ROOT = Path(__file__).resolve().parents[2]

@lru_cache(maxsize=1)
def load_roads():
    for folder in ("dist", "public"):
        path = ROOT / "frontend" / folder / "data/traffic_roads.geojson"
        if path.is_file():
            return json.loads(path.read_text())["features"]
    raise HTTPException(status_code=503, detail="Road geometry unavailable")

def select_roads(features, lon, lat, radius):
    # Local equirectangular projection, appropriate for this small study area.
    scale_x = 111195 * math.cos(math.radians(lat))
    scale_y = 111195
    selected = []
    for feature in features:
        if feature["geometry"]["type"] != "LineString":
            continue
        points = [((x-lon)*scale_x, (y-lat)*scale_y) for x,y in feature["geometry"]["coordinates"]]
        for (ax,ay),(bx,by) in zip(points, points[1:]):
            dx,dy = bx-ax,by-ay
            norm = dx*dx+dy*dy
            t = max(0,min(1,-(ax*dx+ay*dy)/norm)) if norm else 0
            if math.hypot(ax+t*dx,ay+t*dy) <= radius:
                p = feature["properties"]
                selected.append({"edge_id":p["edge_id"],"name":p.get("name","Unnamed road"),
                                 "road_class":p.get("osm_highway","unknown"),
                                 "geometry":feature["geometry"]})
                break
    return selected

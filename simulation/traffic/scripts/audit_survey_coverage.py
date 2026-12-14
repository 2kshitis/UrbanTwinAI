"""Measure survey-location coverage against the current traffic road GeoJSON."""
import argparse
import csv
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
EARTH_RADIUS_M = 6_371_008.8
RADII_M = (10, 25, 50)


def local_xy(lon, lat, origin_lon, origin_lat):
    """Project a short Nagpur-area segment to local metres."""
    x = EARTH_RADIUS_M * math.radians(lon - origin_lon) * math.cos(math.radians(origin_lat))
    y = EARTH_RADIUS_M * math.radians(lat - origin_lat)
    return x, y


def point_segment_distance(point, start, end):
    dx = end[0] - start[0]
    dy = end[1] - start[1]
    length_squared = dx * dx + dy * dy
    if length_squared == 0:
        return math.hypot(point[0] - start[0], point[1] - start[1])
    t = ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / length_squared
    t = min(1.0, max(0.0, t))
    return math.hypot(point[0] - (start[0] + t * dx), point[1] - (start[1] + t * dy))


def nearest_road(site, features):
    lat = float(site["latitude"])
    lon = float(site["longitude"])
    point = (0.0, 0.0)
    best = None
    for feature in features:
        coords = feature.get("geometry", {}).get("coordinates", [])
        if len(coords) < 2:
            continue
        projected = [local_xy(c[0], c[1], lon, lat) for c in coords]
        distance = min(point_segment_distance(point, a, b) for a, b in zip(projected, projected[1:]))
        if best is None or distance < best["distance_m"]:
            props = feature.get("properties", {})
            best = {
                "edge_id": props.get("edge_id", feature.get("id")),
                "road_name": props.get("name"),
                "distance_m": distance,
            }
    return best


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--roads",
        type=Path,
        default=ROOT / "frontend/public/data/traffic_roads.geojson",
        help="Current road-network GeoJSON",
    )
    parser.add_argument(
        "--sites",
        type=Path,
        default=ROOT / "simulation/traffic/data/external/iraste_survey_locations.csv",
        help="Survey location CSV",
    )
    parser.add_argument("--output", type=Path, help="Optional JSON output path")
    args = parser.parse_args()

    roads = json.loads(args.roads.read_text(encoding="utf-8"))["features"]
    with args.sites.open(newline="", encoding="utf-8") as source:
        sites = list(csv.DictReader(source))

    results = []
    for site in sites:
        nearest = nearest_road(site, roads)
        if nearest is None:
            continue
        results.append({
            "survey_id": int(site["survey_id"]),
            "location": site["location"],
            "ctvc": site["ctvc"].lower() == "true",
            **nearest,
            "within_m": {str(radius): nearest["distance_m"] <= radius for radius in RADII_M},
        })

    coordinates = [
        coord
        for feature in roads
        for coord in feature.get("geometry", {}).get("coordinates", [])
    ]
    report = {
        "road_features": len(roads),
        "survey_locations": len(sites),
        "network_bounds_wgs84": {
            "min_lon": min(c[0] for c in coordinates),
            "min_lat": min(c[1] for c in coordinates),
            "max_lon": max(c[0] for c in coordinates),
            "max_lat": max(c[1] for c in coordinates),
        },
        "distance_method": "local equirectangular projection with point-to-LineString-segment distance",
        "match_counts": {
            str(radius): sum(row["distance_m"] <= radius for row in results)
            for radius in RADII_M
        },
        "locations": results,
    }
    rendered = json.dumps(report, indent=2, ensure_ascii=False)
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(rendered + "\n", encoding="utf-8")
    else:
        print(rendered)


if __name__ == "__main__":
    main()

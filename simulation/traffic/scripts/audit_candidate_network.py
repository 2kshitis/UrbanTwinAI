"""Audit candidate OSM road coverage without changing simulation inputs."""
import argparse
import json
import math
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_BASELINE = ROOT / "network" / "nagpur.osm"
EARTH_RADIUS_M = 6_371_000
MHALGI_SITE = (21.10766, 79.11961)  # latitude, longitude (iRASTE Table 4.4)


def load_roads(path):
    """Return node coordinates and highway ways from an OSM XML file."""
    nodes = {}
    roads = []
    for _, element in ET.iterparse(path, events=("end",)):
        if element.tag == "node":
            nodes[element.attrib["id"]] = (
                float(element.attrib["lat"]),
                float(element.attrib["lon"]),
            )
            element.clear()
        elif element.tag == "way":
            tags = {tag.attrib.get("k"): tag.attrib.get("v") for tag in element.findall("tag")}
            if tags.get("highway"):
                refs = [nd.attrib["ref"] for nd in element.findall("nd")]
                if len(refs) >= 2:
                    roads.append((element.attrib["id"], refs))
            element.clear()
    if not nodes or not roads:
        raise ValueError(f"No usable OSM road network found in {path}")
    return nodes, roads


def local_xy(lat, lon, site):
    site_lat, site_lon = site
    x = math.radians(lon - site_lon) * EARTH_RADIUS_M * math.cos(math.radians(site_lat))
    y = math.radians(lat - site_lat) * EARTH_RADIUS_M
    return x, y


def point_to_segment_distance_m(a, b):
    """Distance from the survey point (origin) to a projected segment."""
    ax, ay = a
    bx, by = b
    dx, dy = bx - ax, by - ay
    length_squared = dx * dx + dy * dy
    if length_squared == 0:
        return math.hypot(ax, ay)
    fraction = max(0.0, min(1.0, -(ax * dx + ay * dy) / length_squared))
    return math.hypot(ax + fraction * dx, ay + fraction * dy)


def nearest_road(site, nodes, roads):
    nearest_m = None
    nearest_way_id = None
    missing_node_refs = 0
    for way_id, refs in roads:
        missing_node_refs += sum(ref not in nodes for ref in refs)
        for first_ref, second_ref in zip(refs, refs[1:]):
            first = nodes.get(first_ref)
            second = nodes.get(second_ref)
            if first is None or second is None:
                continue
            a = local_xy(*first, site)
            b = local_xy(*second, site)
            distance = point_to_segment_distance_m(a, b)
            if nearest_m is None or distance < nearest_m:
                nearest_m = distance
                nearest_way_id = way_id
    return nearest_m, nearest_way_id, missing_node_refs


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate_osm", type=Path, help="Path to candidate.osm")
    parser.add_argument(
        "--baseline",
        type=Path,
        default=DEFAULT_BASELINE,
        help=f"Existing baseline OSM input (default: {DEFAULT_BASELINE})",
    )
    parser.add_argument(
        "--output",
        type=Path,
        help="Optional JSON report path; existing files are not overwritten",
    )
    parser.add_argument(
        "--site",
        nargs=2,
        type=float,
        metavar=("LATITUDE", "LONGITUDE"),
        default=MHALGI_SITE,
        help="Survey point to inspect (default: Mhalgi Nagar Square)",
    )
    args = parser.parse_args()
    site = tuple(args.site)
    if not (-90 <= site[0] <= 90 and -180 <= site[1] <= 180):
        parser.error("site latitude or longitude is outside valid bounds")

    baseline_nodes, baseline_roads = load_roads(args.baseline)
    candidate_nodes, candidate_roads = load_roads(args.candidate_osm)
    baseline_road_nodes = {ref for _, refs in baseline_roads for ref in refs}
    candidate_road_nodes = {ref for _, refs in candidate_roads for ref in refs}
    shared_nodes = baseline_road_nodes & candidate_road_nodes
    shared_ways = {way_id for way_id, _ in baseline_roads} & {
        way_id for way_id, _ in candidate_roads
    }

    baseline_nearest, baseline_way, baseline_missing = nearest_road(
        site, baseline_nodes, baseline_roads
    )
    candidate_nearest, candidate_way, candidate_missing = nearest_road(
        site, candidate_nodes, candidate_roads
    )
    if baseline_nearest is None or candidate_nearest is None:
        raise ValueError("Could not measure a complete road segment for both OSM files")
    report = {
        "status": "candidate_screening_only",
        "site": {"latitude": site[0], "longitude": site[1]},
        "distance_method": "local equirectangular projection; point-to-LineString segment distance",
        "baseline": {
            "source": str(args.baseline),
            "highway_ways": len(baseline_roads),
            "road_nodes": len(baseline_road_nodes),
            "nearest_road_distance_m": round(baseline_nearest, 3),
            "nearest_osm_way_id": baseline_way,
            "missing_way_node_references": baseline_missing,
        },
        "candidate": {
            "source": str(args.candidate_osm),
            "highway_ways": len(candidate_roads),
            "road_nodes": len(candidate_road_nodes),
            "nearest_road_distance_m": round(candidate_nearest, 3),
            "nearest_osm_way_id": candidate_way,
            "missing_way_node_references": candidate_missing,
        },
        "comparison": {
            "shared_highway_way_ids": len(shared_ways),
            "shared_road_node_ids": len(shared_nodes),
            "site_distance_improvement_m": round(baseline_nearest - candidate_nearest, 3),
            "candidate_is_closer_to_site": candidate_nearest < baseline_nearest,
            "shared_ids_are_not_full_connectivity_validation": True,
        },
        "limitations": [
            "OSM proximity and shared IDs do not confirm the surveyed approach or direction.",
            "This report does not validate SUMO junctions, routes, signals, or simulation behavior.",
            "Keep the candidate network separate from the production baseline.",
        ],
    }
    serialized = json.dumps(report, indent=2) + "\n"
    if args.output:
        with args.output.open("x", encoding="utf-8") as output_file:
            output_file.write(serialized)
    print(serialized, end="")


if __name__ == "__main__":
    main()

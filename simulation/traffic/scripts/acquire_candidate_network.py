"""Download an isolated OSM road snapshot for candidate network expansion.

This script never writes to the production SUMO network or the map GeoJSON.
"""
import argparse
import datetime
import hashlib
import json
import xml.etree.ElementTree as ET
from pathlib import Path
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen

ENDPOINT = "https://overpass-api.de/api/interpreter"
DEFAULT_BBOX = (21.0985, 79.0399, 21.1733, 79.1301)  # south, west, north, east


def build_query(bbox):
    south, west, north, east = bbox
    return (
        "[out:xml][timeout:180];"
        f'way["highway"]({south},{west},{north},{east});'
        "(._;>;);out body;"
    )


def parse_endpoint(value):
    parsed = urlparse(value)
    if parsed.scheme != "https" or not parsed.netloc or parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise argparse.ArgumentTypeError("endpoint must be an HTTPS Overpass API URL")
    return value.rstrip("/")


def build_request(endpoint, query, contact):
    return Request(
        endpoint,
        data=urlencode({"data": query}).encode(),
        headers={"User-Agent": f"UrbanTwinAI candidate network research ({contact})"},
    )


def parse_candidate_response(raw):
    try:
        root = ET.fromstring(raw)
    except ET.ParseError as exc:
        raise ValueError("Overpass returned invalid XML") from exc

    if root.tag != "osm":
        detail = " ".join("".join(root.itertext()).split())[:400]
        suffix = f": {detail}" if detail else ""
        raise ValueError(f"Overpass returned {root.tag!r} instead of OSM XML{suffix}")

    remark = root.find("remark")
    if remark is not None:
        detail = " ".join("".join(remark.itertext()).split())[:400]
        raise ValueError(
            "Overpass reported an incomplete response: "
            + (detail or "no diagnostic text")
        )

    ways = [
        element
        for element in root.findall("way")
        if element.find("tag[@k='highway']") is not None
    ]
    nodes = root.findall("node")
    if not ways or not nodes:
        raise ValueError("OSM response contains no usable highway ways or nodes")

    return root, ways, nodes


def parse_bbox(values):
    if len(values) != 4:
        raise argparse.ArgumentTypeError("bbox needs south west north east")
    bbox = tuple(values)
    south, west, north, east = bbox
    if not (-90 <= south < north <= 90 and -180 <= west < east <= 180):
        raise argparse.ArgumentTypeError("bbox coordinates are invalid")
    return bbox


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--contact",
        required=True,
        help="Contact email for the Overpass API User-Agent",
    )
    parser.add_argument(
        "--endpoint",
        type=parse_endpoint,
        default=ENDPOINT,
        help="HTTPS Overpass API endpoint (default: %(default)s)",
    )
    parser.add_argument(
        "--bbox",
        nargs=4,
        type=float,
        default=DEFAULT_BBOX,
        metavar=("SOUTH", "WEST", "NORTH", "EAST"),
        help="OSM query bounds (default covers current roads and Mhalgi Nagar)",
    )
    parser.add_argument(
        "--output",
        type=Path,
        required=True,
        help="New candidate directory; it must not already exist",
    )
    args = parser.parse_args()
    bbox = parse_bbox(args.bbox)

    query = build_query(bbox)
    request = build_request(args.endpoint, query, args.contact)
    with urlopen(request, timeout=240) as response:
        raw = response.read(50_000_001)
    if len(raw) > 50_000_000:
        raise ValueError("Overpass response exceeds the 50 MB safety limit")

    _, ways, nodes = parse_candidate_response(raw)

    output = args.output.resolve()
    if output.exists():
        raise FileExistsError(f"Candidate output already exists: {output}")
    output.mkdir(parents=True, exist_ok=False)
    (output / "candidate.osm").write_bytes(raw)
    manifest = {
        "source": args.endpoint,
        "license": "OpenStreetMap data is available under the ODbL",
        "attribution": "© OpenStreetMap contributors",
        "retrieved_utc": datetime.datetime.now(datetime.timezone.utc).isoformat(),
        "sha256": hashlib.sha256(raw).hexdigest(),
        "bbox_south_west_north_east": list(bbox),
        "highway_ways": len(ways),
        "nodes": len(nodes),
        "status": "candidate_snapshot_not_validated",
        "intended_use": "Candidate road-network coverage review only; not connected to baseline inputs",
    }
    (output / "manifest.json").write_text(json.dumps(manifest, indent=2) + "\n", encoding="utf-8")
    print(f"Saved {len(ways)} highway ways and {len(nodes)} nodes to {output}")
    print("Candidate snapshot only; inspect and validate before any SUMO conversion.")


if __name__ == "__main__":
    main()

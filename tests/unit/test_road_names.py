import json
import xml.etree.ElementTree as ET
from pathlib import Path
from simulation.traffic.scripts.enrich_road_names import enrich

ROOT = Path(__file__).resolve().parents[2]

def test_committed_names_match_osm():
    data = json.loads((ROOT / "frontend/public/data/traffic_roads.geojson").read_text(encoding="utf-8"))
    osm = ET.parse(ROOT / "simulation/traffic/network/nagpur.osm").getroot()
    original = json.loads(json.dumps(data))
    for feature in data["features"]:
        props = feature["properties"]
        if props.get("name_source") == "osm_way_name":
            props["name"] = "Unnamed road"
            props.pop("name_source")
            props.pop("osm_way_id")
    assert enrich(data, osm) == original
    assert sum(f["properties"]["name_source"] == "osm_way_name" for f in data["features"]) == 352

def test_unknown_ids_remain_unknown():
    data = {"features":[{"id":"1234","geometry":None,"properties":{"edge_id":"1234","name":"Unnamed road"}}]}
    assert enrich(data, ET.fromstring("<osm/>"))["features"][0]["properties"]["name_source"] == "unknown"

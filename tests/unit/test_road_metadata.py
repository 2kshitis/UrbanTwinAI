import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]

def test_metadata_matches_source():
    roads = json.loads((ROOT / "frontend/public/data/traffic_roads.geojson").read_text(encoding="utf-8"))
    ways = {w.get("id"): {t.get("k"):t.get("v") for t in w.findall("tag")} for w in ET.parse(ROOT / "simulation/traffic/network/nagpur.osm").getroot().findall("way")}
    assert len(roads["features"]) == 2811
    for feature in roads["features"]:
        p = feature["properties"]
        assert feature["id"] == p["edge_id"]
        assert re.fullmatch(r"-?(\d+)(?:#\d+)?", p["edge_id"])[1] == p["osm_way_id"]
        tags = ways[p["osm_way_id"]]
        assert p["osm_highway"] == tags["highway"]
        for key in ("ref","name:en","name:mr","name:hi","official_name","alt_name","surface","oneway","lanes","maxspeed","bridge","tunnel","ele"):
            assert p.get("osm_"+key.replace(":","_")) == tags.get(key)

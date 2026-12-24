"""Exercise the cached flood loader through its public HTTP endpoints."""
import hashlib
import json

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from backend.app.routers import flood

client = TestClient(app)
ROAD = {
    "status": "available",
    "maximum_geometric_fill_m": 0.5,
    "maximum_contributing_area_m2": 900,
    "waterway_distance_m": 0,
}


@pytest.fixture
def artifacts(tmp_path, monkeypatch):
    indicators = tmp_path / "road_terrain_indicators.json"
    manifest = tmp_path / "terrain_indicator_manifest.json"
    monkeypatch.setattr(flood, "data_file", lambda path: indicators)
    flood.load_indicators.cache_clear()

    def write(rows):
        raw = json.dumps(rows).encode()
        indicators.write_bytes(raw)
        metadata = {
            "sha256": hashlib.sha256(raw).hexdigest(),
            "roads": len(rows) if isinstance(rows, (dict, list)) else 1,
            "available": sum(
                isinstance(row, dict) and row.get("status") == "available"
                for row in rows.values()
            ) if isinstance(rows, dict) else 0,
            "limitations": "Synthetic fixture",
        }
        manifest.write_text(json.dumps(metadata))
        return metadata

    try:
        yield write, manifest
    finally:
        flood.load_indicators.cache_clear()


def assert_unavailable():
    for endpoint in ("status", "scenario"):
        response = client.get(f"/api/v1/flood/{endpoint}")
        assert response.status_code == 503
        assert response.json() == {"detail": "Verified flood indicators unavailable"}


@pytest.mark.parametrize("bad_manifest", [None, [], "invalid", {}])
def test_invalid_manifest(artifacts, bad_manifest):
    write, manifest = artifacts
    write({"a": ROAD})
    manifest.write_text(json.dumps(bad_manifest))
    assert_unavailable()


@pytest.mark.parametrize("field", ["sha256", "roads", "available", "limitations"])
def test_missing_manifest_field(artifacts, field):
    write, manifest = artifacts
    metadata = write({"a": ROAD})
    del metadata[field]
    manifest.write_text(json.dumps(metadata))
    assert_unavailable()


@pytest.mark.parametrize("field, value", [
    ("sha256", "0" * 64), ("roads", 2), ("roads", True),
    ("available", "1"), ("limitations", []),
    ("available", 0), ("limitations", " "), ("available", 2), ("sha256", None),
])
def test_invalid_manifest_field(artifacts, field, value):
    write, manifest = artifacts
    metadata = write({"a": ROAD})
    metadata[field] = value
    manifest.write_text(json.dumps(metadata))
    assert_unavailable()


@pytest.mark.parametrize("rows", [
    None, [ROAD], {"a": None}, {"a": []}, {"a": {}},
    {"a": {"status": "available"}},
    {"a": {**ROAD, "waterway_distance_m": "near"}},
    {"a": {**ROAD, "waterway_distance_m": 10**400}},
    {"a": {**ROAD, "waterway_distance_m": float("nan")}},
    {"a": {**ROAD, "maximum_geometric_fill_m": []}},
    {"a": {**ROAD, "maximum_geometric_fill_m": True}},
    {"a": {**ROAD, "status": False}},
    {"a": {**ROAD, "status": " "}},
    {"a": {k: v for k, v in ROAD.items() if k != "waterway_distance_m"}},
])
def test_invalid_rows_with_matching_checksum(artifacts, rows):
    write, _ = artifacts
    write(rows)
    assert_unavailable()


def test_repaired_artifacts_are_loaded_without_clearing_cache(artifacts):
    write, _ = artifacts
    write({"a": None})
    assert_unavailable()
    write({"a": ROAD, "b": {"status": "invalid_geometry", "waterway_distance_m": None}})
    status = client.get("/api/v1/flood/status")
    assert status.status_code == 200
    assert status.json()["available"] == 1
    scenario = client.get("/api/v1/flood/scenario")
    assert scenario.status_code == 200
    first, second = scenario.json()["roads"]
    assert first["score"] is not None
    assert second["score"] is None


@pytest.mark.parametrize("measurement", [None, -1])
def test_unusable_measurement_only_affects_one_road(artifacts, measurement):
    write, _ = artifacts
    write({"a": ROAD, "b": {**ROAD, "maximum_contributing_area_m2": measurement}})
    assert client.get("/api/v1/flood/status").status_code == 200
    response = client.get("/api/v1/flood/scenario")
    assert response.status_code == 200
    roads = {row["road_id"]: row for row in response.json()["roads"]}
    assert roads["a"]["score"] is not None
    assert roads["b"]["status"] == "unavailable"
    assert roads["b"]["score"] is None


def test_invalid_json_syntax(artifacts):
    write, manifest = artifacts
    write({"a": ROAD})
    manifest.write_text("{")
    assert_unavailable()

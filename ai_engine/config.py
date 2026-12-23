"""Project settings shared by the backend and the AI engine.

All city details and module switches live in ``config/urbantwin.json``.
Set ``URBANTWIN_CONFIG`` to use a different file, either absolute or relative to
the project root (the same rule as ``frontend/vite.config.ts``).
"""
import json
import os
from functools import lru_cache
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_PATH = PROJECT_ROOT / "config" / "urbantwin.json"

DEFAULTS = {
    "city": {
        "name": "Nagpur",
        "state": "Maharashtra",
        "country": "India",
        "latitude": 21.1458,
        "longitude": 79.0882,
        "timezone": "Asia/Kolkata",
        "studyArea": "Central Nagpur",
        # Rectangles as [south, west, north, east]: whole study area, detailed core, pilot block.
        "bounds": [20.99, 78.94, 21.30, 79.25],
        "coreBounds": [21.10, 79.03, 21.19, 79.15],
        "pilotBounds": [21.135, 79.075, 21.155, 79.100],
    },
    "modules": {
        "digital_twin": True,
        "traffic": True,
        "traffic_ai": True,
        "environment": True,
        "flood": True,
        "energy": True,
        "satellite": True,
        "emergency": True,
        "agentic": True,
    },
    "appearance": {"accent": "lime", "theme": "light"},
    # Where the city's map and simulation files live, relative to frontend/public.
    "data": {
        "path": "/data",
        "buildings": "nagpur_buildings.geojson",
        "geography": "nagpur-geography.json",
        # SUMO road network used for flood routing, relative to the project root.
        "network": "simulation/traffic/network/nagpur.net.xml",
    },
}


def _load() -> tuple[Path, dict]:
    """Read the selected settings file; only the default file is allowed to be absent."""
    selected = os.environ.get("URBANTWIN_CONFIG")
    path = PROJECT_ROOT / selected if selected else DEFAULT_PATH
    if not path.is_file():
        if selected:
            raise FileNotFoundError(f"URBANTWIN_CONFIG={selected!r}: no config file at {path}")
        return path, {}
    try:
        return path, json.loads(path.read_text(encoding="utf-8"))
    except ValueError as error:
        raise ValueError(f"Invalid city config {path}: {error}") from error


@lru_cache(maxsize=1)
def settings() -> dict:
    path, loaded = _load()
    merged = {}
    for section, defaults in DEFAULTS.items():
        merged[section] = {**defaults, **loaded.get(section, {})}
    city = merged["city"]
    if not (-90 <= float(city["latitude"]) <= 90 and -180 <= float(city["longitude"]) <= 180):
        raise ValueError(f"Invalid city coordinates in {path}")
    return merged


def city() -> dict:
    return settings()["city"]


def module_enabled(key: str) -> bool:
    return bool(settings()["modules"].get(key, True))


def data_file(name: str) -> Path | None:
    """Find a file in the city's data folder (built frontend first, then source)."""
    root = Path(__file__).resolve().parents[1] / "frontend"
    relative = settings()["data"]["path"].strip("/")
    for folder in ("dist", "public"):
        path = root / folder / relative / name
        if path.is_file():
            return path
    return None

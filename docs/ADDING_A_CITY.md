# Adding a city

UrbanTwin AI reads everything about a city from two places:

1. **A settings file** in `config/`, such as `config/urbantwin.json` for Nagpur or `config/testville.json` for the demo. It holds the city name, coordinates, study area, which modules are on, and where the data lives.
2. **A data pack**: a folder under `frontend/public/data/` with the map, traffic, flood, satellite and emergency files.

The app uses `config/urbantwin.json` unless the `URBANTWIN_CONFIG` environment variable points somewhere else.

## Try the demo city

Testville is a **made-up** city. Every file in its pack is synthetic: streets, buildings, traffic, terrain, satellite grids and facilities. It sits on empty desert in western Rajasthan, so the made-up streets don't land on a real town. Live weather, air quality and energy still come from the real APIs for those coordinates.

```bash
# Build the pack again (it is identical every time; change --seed for a different one)
.venv/bin/python scripts/generate_demo_city.py

# Backend on :8001 and frontend on :5174, both reading the Testville settings
URBANTWIN_CONFIG=config/testville.json .venv/bin/python -m uvicorn backend.app.main:app --port 8001
cd frontend && URBANTWIN_CONFIG=config/testville.json URBANTWIN_API=http://127.0.0.1:8001 npm run dev -- --port 5174 --bypass-lock
```

For platform-independent local setup instructions (Linux, macOS and Windows PowerShell), including how to start the backend and frontend and switch to Testville, see [Local development quick start](LOCAL_DEVELOPMENT.md).

Generator options: `--name`, `--slug`, `--lat`, `--lon`, `--timezone`, `--seed`.

## The settings file

```jsonc
{
  "city": {
    "name": "Testville", "state": "…", "country": "…",
    "latitude": 26.62, "longitude": 71.38, "timezone": "Asia/Kolkata",
    "studyArea": "…",
    "bounds":      [south, west, north, east],  // whole study area; points outside are rejected
    "coreBounds":  [south, west, north, east],  // area used for detailed overlays
    "pilotBounds": [south, west, north, east]   // small block outlined on the 3D map
  },
  "modules": { "traffic_ai": false, … },        // turn off what the pack can't support
  "data": {
    "path": "/data/packs/testville",            // the pack folder, as served by the frontend
    "buildings": "buildings.geojson",
    "geography": "geography.json",
    "network": "frontend/public/data/packs/testville/network.net.xml"  // from the project root
  }
}
```

Any bounds you leave out default to squares of 15 km, 5 km and 1 km around the centre.

## What goes in a pack

Every file is optional. If a file is missing, only the views that need it show "unavailable".

| File | Used by | Format (see the Testville pack for a full example) |
|---|---|---|
| `buildings.geojson` | Overview, analytics, 3D | Polygons with `osm_id, name, building, height, height_source` |
| `city-buildings/manifest.json` + `<x>-<y>.geojson` tiles + `search-index.json` | 3D explorer, building search | Zoom-15 tiles of MultiPolygons |
| `landmarks.geojson` | 3D explorer | Points with `name, category, osm_id, osm_type` |
| `geography.json` | 3D "roads and landscape" | Overpass JSON: `elements` of ways with `tags` and `geometry` (max 2,500) |
| `traffic_roads.geojson` | Traffic, flood, elevation, emergency | One LineString per **directed** road edge: `edge_id, name, length_m, speed_limit_kmh, lanes, passenger_access, osm_highway` |
| `traffic_timeline.json` | Mobility replay, emergency routing | 60 one-minute `frames`, each `roads: {edge_id: {speed_kmh, speed_ratio, congestion, …}}` |
| `traffic_analytics.json` | Traffic intelligence | Three `scenarios` (`low`, `moderate`, `baseline`) with summary numbers |
| `network.net.xml` | Flood routing (backend) | SUMO network: `edge` + `lane` (speed, length) + `connection` |
| `emergency/topology.json` | Emergency routing | `{edge_id: {from, to}}` junction ids |
| `emergency/facilities.json` | Emergency | `rows` of `{id, kind: hospital/police/fire_station, lat, lon, name}`; needs at least one of each kind |
| `road_elevation.json` | Elevation | Per edge: `minimum_m, maximum_m, mean_m, variation_m, endpoint_surface_gradient_pct` |
| `flood/road_terrain_indicators.json` + `terrain_indicator_manifest.json` | Flood (backend) | Per edge terrain indicators; the manifest's `sha256` must match the file's bytes |
| `flood/waterways.geojson` | Flood map | LineStrings with `waterway, name` |
| `satellite/*.geojson` | Satellite | Grids of Polygons: `ndvi_grid`, `temperature_grid`, `landcover_grid` and the `wide_*` versions |

The `edge_id` values must match across roads, timeline, topology, elevation, flood indicators and the SUMO network.

## Swapping in real data

Work layer by layer. Copy the Testville pack, then replace one file at a time with real data:

- **Easy: buildings, landmarks, emergency facilities, geography.** Extract these from OpenStreetMap; `scripts/prepare_city_buildings.py`, `prepare_city_landmarks.py`, `generate_emergency_facilities.py` and `fetch_nagpur_geography.py` do this for Nagpur. Change their bounding box.
- **Medium: roads, topology, elevation.** Build a SUMO network from OSM (`netconvert`), then export `traffic_roads.geojson` and run `scripts/export_emergency_topology.py`.
- **Hard: traffic timeline, flood terrain, satellite.** These need a SUMO simulation run, a terrain model (DSM) and satellite downloads. The Nagpur scripts in `scripts/` and `simulation/` are the starting point.
- **Traffic AI forecast:** the model in `models/traffic` is trained on Nagpur's roads. Keep `"traffic_ai": false` until you retrain it on the new city. While it is off, the forecast panels, model explainability and flood "speed impact" are hidden or report unavailable; everything else works.

Delete the "synthetic" labels only from files you have actually replaced with real data.

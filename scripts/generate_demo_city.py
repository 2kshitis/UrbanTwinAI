"""Generate a synthetic demo city pack for UrbanTwin AI.

Every file this script writes is made up. It exists so you can try the
"bring a new city" flow without real data, and so you can see the exact
file formats a real city pack needs.

    python scripts/generate_demo_city.py              # writes the Testville pack
    URBANTWIN_CONFIG=config/testville.json  ...       # run the app on it

Output:
    frontend/public/data/packs/<slug>/   map, traffic, flood, satellite, emergency files
    config/<slug>.json                   settings file that points the app at the pack

Standard library only; a fixed random seed makes every run identical.
"""
import argparse
import hashlib
import json
import math
import random
from datetime import datetime, timezone
from pathlib import Path
from xml.sax.saxutils import quoteattr

ROOT = Path(__file__).resolve().parents[1]
LABEL = "Synthetic demo data - generated, not real observations"
SOURCE = "UrbanTwin demo generator (scripts/generate_demo_city.py)"
LICENSE = "CC0 - synthetic data"
GENERATED_AT = "2026-12-01T00:00:00+00:00"  # fixed so files are reproducible

# City layout in local metres around the centre: x east, y north.
HALF = 1800            # the street grid spans -HALF..HALF on both axes
SPACING = 300          # distance between parallel streets
LINES = list(range(-HALF, HALF + 1, SPACING))  # 13 street lines each way

# Street class by position: centre lines are arterials, edges are a ring road.
def street_class(position):
    if position == 0:
        return "primary", 2, 60
    if abs(position) == 1200:
        return "secondary", 2, 50
    if abs(position) == HALF:
        return "tertiary", 1, 50
    if abs(position) == 600:
        return "tertiary", 1, 40
    return "residential", 1, 30


EW_NAMES = {0: "Central Boulevard", 1200: "North Parkway", -1200: "South Parkway",
            HALF: "North Ring Road", -HALF: "South Ring Road"}
NS_NAMES = {0: "Station Avenue", 1200: "East Parkway", -1200: "West Parkway",
            HALF: "East Ring Road", -HALF: "West Ring Road"}


class Frame:
    """Converts local metres to longitude/latitude around the city centre."""

    def __init__(self, lat, lon):
        self.lat, self.lon = lat, lon
        self.m_lat = 111320.0
        self.m_lon = 111320.0 * math.cos(math.radians(lat))

    def ll(self, x, y):
        return [round(self.lon + x / self.m_lon, 7), round(self.lat + y / self.m_lat, 7)]

    def bounds(self, half_m):
        """[south, west, north, east] for a square of half-width half_m."""
        south, west = self.lat - half_m / self.m_lat, self.lon - half_m / self.m_lon
        north, east = self.lat + half_m / self.m_lat, self.lon + half_m / self.m_lon
        return [round(v, 5) for v in (south, west, north, east)]


# ---------------------------------------------------------------- terrain

RIVER = [(-2300, 1500), (-1500, 1050), (-800, 820), (-150, 420), (450, -80),
         (1000, -520), (1650, -900), (2300, -1450)]
LAKE = (-750, -750, 150)        # centre x, y, radius in metres
PARKS = [(-450, 750, "Riverside Park"), (750, 450, "Unity Gardens"),
         (-1050, -1050, "Lakeside Commons"), (1350, -1350, "Sports Ground")]
HILL = (1100, 1100, 650)


def seg_distance(px, py, ax, ay, bx, by):
    dx, dy = bx - ax, by - ay
    t = max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)))
    return math.hypot(px - ax - t * dx, py - ay - t * dy)


def river_distance(x, y):
    return min(seg_distance(x, y, *RIVER[i], *RIVER[i + 1]) for i in range(len(RIVER) - 1))


def elevation(x, y):
    """Gentle slope down to the south-east, a hill in the north-east, a river valley."""
    hx, hy, hr = HILL
    z = 252 - 0.0035 * x + 0.0025 * y
    z += 9 * math.exp(-((x - hx) ** 2 + (y - hy) ** 2) / hr ** 2)
    z -= 6 * math.exp(-river_distance(x, y) ** 2 / 180 ** 2)
    lx, ly, lr = LAKE
    z -= 3 * math.exp(-((x - lx) ** 2 + (y - ly) ** 2) / (lr * 1.8) ** 2)
    return z


def in_block(x, y, cx, cy, half):
    return abs(x - cx) <= half and abs(y - cy) <= half


def block_use(cx, cy):
    """What occupies the block centred at (cx, cy)."""
    lx, ly, _ = LAKE
    if in_block(lx, ly, cx, cy, SPACING / 2):
        return "lake"
    for px, py, _ in PARKS:
        if in_block(px, py, cx, cy, SPACING / 2):
            return "park"
    if cx > 600 and cy < -600 and math.hypot(cx, cy) > 1100:
        return "industrial"
    return "urban"


# ---------------------------------------------------------------- roads

def build_roads(frame, rng):
    # Junctions on the grid, nudged a little so it doesn't look ruled.
    jitter = {}
    for x in LINES:
        for y in LINES:
            edge = abs(x) == HALF or abs(y) == HALF or x == 0 or y == 0
            jitter[(x, y)] = (0, 0) if edge else (rng.uniform(-14, 14), rng.uniform(-14, 14))

    def node_id(x, y):
        return f"j{LINES.index(x)}_{LINES.index(y)}"

    def pos(x, y):
        dx, dy = jitter[(x, y)]
        return x + dx, y + dy

    streets = []  # (name, highway, lanes, limit, [grid points])
    for y in LINES:
        highway, lanes, limit = street_class(y)
        streets.append((EW_NAMES.get(y, f"{LINES.index(y) + 1} Cross Street"), highway, lanes, limit,
                        [(x, y) for x in LINES]))
    for x in LINES:
        highway, lanes, limit = street_class(x)
        letter = "ABCDEFGHIJKLM"[LINES.index(x)]
        streets.append((NS_NAMES.get(x, f"{letter} Lane"), highway, lanes, limit,
                        [(x, y) for y in LINES]))

    edges = []
    for way, (name, highway, lanes, limit, points) in enumerate(streets, start=1):
        for seg in range(len(points) - 1):
            a, b = points[seg], points[seg + 1]
            (ax, ay), (bx, by) = pos(*a), pos(*b)
            length = math.hypot(bx - ax, by - ay)
            base = f"demo{way}#{seg}"
            for edge_id, start, end, p0, p1 in ((base, a, b, (ax, ay), (bx, by)),
                                                (f"-{base}", b, a, (bx, by), (ax, ay))):
                edges.append({
                    "id": edge_id, "way": way, "name": name, "highway": highway,
                    "lanes": lanes, "limit": limit, "length": round(length, 2),
                    "from": node_id(*start), "to": node_id(*end),
                    "p0": p0, "p1": p1,
                    "mid": ((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2),
                    "street_points": points,
                })
    junctions = {node_id(x, y): pos(x, y) for x in LINES for y in LINES}
    return edges, junctions, streets, pos


def roads_geojson(frame, edges):
    features = []
    for e in edges:
        features.append({"type": "Feature", "properties": {
            "edge_id": e["id"], "name": e["name"], "length_m": e["length"],
            "speed_limit_kmh": e["limit"], "lanes": e["lanes"], "passenger_access": True,
            "name_source": "synthetic", "osm_way_id": f"demo{e['way']}", "osm_highway": e["highway"],
        }, "geometry": {"type": "LineString", "coordinates": [frame.ll(*e["p0"]), frame.ll(*e["p1"])]}})
    return {"type": "FeatureCollection", "note": LABEL, "features": features}


def sumo_network(edges, junctions):
    """A minimal SUMO-format network: enough for the flood routing graph."""
    out = ['<?xml version="1.0" encoding="UTF-8"?>',
           f"<!-- {LABEL}. Minimal SUMO-style network for routing; not a simulation network. -->",
           '<net version="1.20">']
    for jid, (x, y) in sorted(junctions.items()):
        out.append(f'    <junction id="{jid}" type="priority" x="{x:.2f}" y="{y:.2f}"/>')
    for e in edges:
        (ax, ay), (bx, by) = e["p0"], e["p1"]
        out.append(f'    <edge id={quoteattr(e["id"])} from="{e["from"]}" to="{e["to"]}" priority="1">')
        for lane in range(e["lanes"]):
            out.append(f'        <lane id={quoteattr(e["id"] + "_" + str(lane))} index="{lane}" '
                       f'speed="{e["limit"] / 3.6:.2f}" length="{e["length"]:.2f}" '
                       f'shape="{ax:.2f},{ay:.2f} {bx:.2f},{by:.2f}"/>')
        out.append("    </edge>")
    incoming, outgoing = {}, {}
    for e in edges:
        incoming.setdefault(e["to"], []).append(e)
        outgoing.setdefault(e["from"], []).append(e)
    for jid in sorted(junctions):
        for a in incoming.get(jid, []):
            for b in outgoing.get(jid, []):
                if b["to"] == a["from"]:
                    continue  # no U-turns
                out.append(f'    <connection from={quoteattr(a["id"])} to={quoteattr(b["id"])} fromLane="0" toLane="0"/>')
    out.append("</net>")
    return "\n".join(out) + "\n"


# ---------------------------------------------------------------- traffic

def congestion_pressure(e):
    """How busy a road tends to be: arterials and the centre are busiest."""
    mx, my = e["mid"]
    centre = math.exp(-(mx * mx + my * my) / 900 ** 2)
    weight = {"primary": 0.75, "secondary": 0.6, "tertiary": 0.45, "residential": 0.25}[e["highway"]]
    return weight * (0.45 + 0.55 * centre)


def traffic_timeline(city, edges, rng, demand_scale=1.0):
    frames, observations = [], 0
    pressure = {e["id"]: congestion_pressure(e) for e in edges}
    for minute in range(60):
        demand = demand_scale * (0.45 + 0.55 * math.sin(math.pi * min(minute, 50) / 60) ** 2)
        roads = {}
        for e in edges:
            if rng.random() > 0.72:   # not every road reports every minute
                continue
            load = max(0.0, min(1.0, pressure[e["id"]] * demand * 1.6 + rng.gauss(0, 0.06)))
            ratio = round(max(0.08, min(1.0, 1.0 - 0.88 * load)), 2)
            speed = round(e["limit"] * ratio, 2)
            travel = e["length"] / max(speed / 3.6, 0.5)
            free = e["length"] / (e["limit"] / 3.6)
            density = round(load * 110 * e["lanes"], 2)
            roads[e["id"]] = {
                "speed_kmh": speed, "speed_ratio": ratio, "density": density,
                "occupancy": round(min(95.0, load * 62), 2),
                "waiting_seconds": round(max(0.0, (travel - free) * 0.6), 2),
                "time_loss_seconds": round(max(0.0, travel - free), 2),
                "travel_seconds": round(travel, 2),
                "sampled_seconds": round(density * e["length"] / 1000 * 60 / max(e["lanes"], 1), 2),
                "congestion": "smooth" if ratio >= 0.7 else "moderate" if ratio >= 0.4 else "severe",
            }
        observations += len(roads)
        frames.append({"begin": minute * 60, "end": (minute + 1) * 60, "roads": roads})
    return {"city": city, "scenario": "baseline", "data_type": LABEL,
            "interval_seconds": 60, "duration_seconds": 3600, "total_road_edges": len(edges),
            "total_observations": observations, "unmatched_observations": 0,
            "congestion_method": "Relative speed thresholds (synthetic)", "frames": frames}


def traffic_analytics(city, edges, junctions, seed):
    def scenario(sid, name, vehicles, speed, waiting, loss, duration, route, teleports, rate):
        inserted = round(vehicles * rate / 100)
        jam = round(teleports * 0.62)
        return {"id": sid, "name": name, "scheduled_vehicles": vehicles, "inserted_vehicles": inserted,
                "running_vehicles": round(inserted * (0.04 + 0.4 * (1 - speed / 55))),
                "waiting_for_insertion": vehicles - inserted, "teleport_events": teleports,
                "jam_teleports": jam, "yield_teleports": teleports - jam,
                "average_speed_kmh": speed, "average_waiting_seconds": waiting,
                "average_time_loss_seconds": loss, "average_duration_seconds": duration,
                "average_route_length_m": route, "simulation_duration_seconds": 3600.0,
                "execution_time_seconds": round(vehicles / 600, 2),
                "real_time_factor": round(3600 / max(vehicles / 600, 0.01), 2),
                "insertion_rate_percent": rate}
    return {"city": city, "engine": SOURCE, "data_type": LABEL, "random_seed": seed,
            "road_edges": len(edges), "junctions": len(junctions), "traffic_signal_controllers": 9,
            "limitations": ["Synthetic demo numbers, not a traffic simulation",
                            "Made-up street grid; no real place is represented",
                            "Use only to test the app with a new city's file formats"],
            "scenarios": [
                scenario("low", "Low demand", 400, 46.8, 4.1, 31.5, 118.2, 1710.4, 0, 100.0),
                scenario("moderate", "Moderate demand", 850, 35.2, 96.7, 141.9, 236.5, 1622.8, 18, 99.65),
                scenario("baseline", "High demand", 1600, 21.4, 412.3, 488.6, 602.9, 1398.1, 164, 98.4),
            ]}


# ---------------------------------------------------------------- buildings & places

def rect(frame, cx, cy, w, h, angle=0.0):
    ca, sa = math.cos(angle), math.sin(angle)
    ring = []
    for dx, dy in ((-w / 2, -h / 2), (w / 2, -h / 2), (w / 2, h / 2), (-w / 2, h / 2), (-w / 2, -h / 2)):
        ring.append(frame.ll(cx + dx * ca - dy * sa, cy + dx * sa + dy * ca))
    return ring


def build_buildings(frame, rng):
    buildings, next_id = [], 1
    named = {(150, 150): ("Testville Tower", "commercial", 96),
             (-150, 150): ("Civic Centre", "civic", 28),
             (150, -150): ("Central Market", "retail", 14),
             (-150, -150): ("Testville Central Station", "train_station", 18)}
    for i in range(len(LINES) - 1):
        for j in range(len(LINES) - 1):
            bx0, by0 = LINES[i], LINES[j]
            cx, cy = bx0 + SPACING / 2, by0 + SPACING / 2
            use = block_use(cx, cy)
            if use in ("lake", "park"):
                continue
            r = math.hypot(cx, cy)
            plot = SPACING / 4
            for pi in range(4):
                for pj in range(4):
                    px = bx0 + plot * (pi + 0.5)
                    py = by0 + plot * (pj + 0.5)
                    if river_distance(px, py) < 55 or rng.random() > 0.8:
                        continue
                    special = named.get((round(cx), round(cy))) if (pi, pj) == (1, 1) else None
                    if special:
                        name, kind, height = special
                        w, h = 52, 52
                    elif use == "industrial":
                        name, kind = None, rng.choice(["industrial", "warehouse", "industrial"])
                        w, h = rng.uniform(40, 62), rng.uniform(30, 55)
                        height = round(rng.uniform(6, 14), 1)
                    elif r < 700:
                        name, kind = None, rng.choice(["commercial", "apartments", "office", "commercial"])
                        w, h = rng.uniform(32, 52), rng.uniform(32, 52)
                        height = round(rng.uniform(18, 72) * (1 - r / 1400), 1)
                    elif r < 1400:
                        name, kind = None, rng.choice(["apartments", "residential", "commercial", "residential"])
                        w, h = rng.uniform(24, 44), rng.uniform(22, 40)
                        height = round(rng.uniform(9, 27), 1)
                    else:
                        name, kind = None, rng.choice(["house", "house", "residential", "yes"])
                        w, h = rng.uniform(14, 30), rng.uniform(12, 26)
                        height = round(rng.uniform(4, 10), 1)
                    w, h = min(w, plot - 14), min(h, plot - 14)
                    ring = rect(frame, px, py, w, h, rng.uniform(-0.05, 0.05))
                    osm_id = -next_id   # negative: never matches a real OpenStreetMap id
                    buildings.append({
                        "properties": {
                            "osm_id": osm_id, "osm_type": "way", "building_id": f"demo/{next_id}",
                            "name": name or f"Synthetic building {next_id}", "building": kind,
                            "height": height, "height_source": "Synthetic (demo generator)",
                        },
                        "ring": ring, "centre": frame.ll(px, py),
                    })
                    next_id += 1
    return buildings


def tile_of(lon, lat, zoom=15):
    n = 2 ** zoom
    x = int((lon + 180) / 360 * n)
    y = int((1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2 * n)
    return f"{x}-{y}"


def write_buildings(out, buildings):
    flat = {"type": "FeatureCollection", "note": LABEL, "features": [
        {"type": "Feature", "properties": {k: v for k, v in b["properties"].items() if k not in ("osm_type", "building_id")},
         "geometry": {"type": "Polygon", "coordinates": [b["ring"]]}} for b in buildings]}
    write_json(out / "buildings.geojson", flat)

    tiles = {}
    for b in buildings:
        tiles.setdefault(tile_of(*b["centre"]), []).append(
            {"type": "Feature", "properties": b["properties"],
             "geometry": {"type": "MultiPolygon", "coordinates": [[b["ring"]]]}})
    (out / "city-buildings").mkdir(parents=True, exist_ok=True)
    for name, features in tiles.items():
        write_json(out / "city-buildings" / f"{name}.geojson", {"type": "FeatureCollection", "features": features})
    write_json(out / "city-buildings" / "manifest.json", {
        "zoom": 15, "building_count": len(buildings), "tiles": sorted(f"{t}.geojson" for t in tiles),
        "attribution": LABEL})
    write_json(out / "city-buildings" / "search-index.json", [
        {**b["properties"], "longitude": b["centre"][0], "latitude": b["centre"][1]} for b in buildings])


PLACES = [
    ("hospital", "Testville General Hospital", (-450, 150)), ("hospital", "Northside Hospital", (750, 1350)),
    ("hospital", "Riverside Medical Centre", (-1350, 450)),
    ("clinic", "Elm Street Clinic", (450, -450)), ("clinic", "Family Health Clinic", (-750, 1050)),
    ("clinic", "Eastside Clinic", (1350, 150)), ("clinic", "Harbour Clinic", (150, -1350)),
    ("pharmacy", "Central Pharmacy", (150, 450)), ("pharmacy", "Parkside Pharmacy", (-450, -450)),
    ("pharmacy", "Ring Road Pharmacy", (1650, -750)),
    ("school", "Testville Primary School", (-1050, 750)), ("school", "Hillview School", (1050, 1050)),
    ("school", "Lakeside School", (-1350, -750)), ("school", "Southgate School", (450, -1050)),
    ("college", "Testville Technical College", (1050, -150)), ("college", "City Arts College", (-150, 1050)),
    ("bank", "First Demo Bank", (150, 150)), ("bank", "Union Savings", (-450, -150)),
    ("bank", "Market Bank", (450, 150)),
    ("fuel", "North Ring Fuel", (0, 1650)), ("fuel", "East Ring Fuel", (1650, 300)),
    ("fuel", "South Ring Fuel", (-300, -1650)),
    ("police", "Central Police Station", (-150, 450)), ("police", "East Police Post", (1350, -450)),
    ("fire_station", "Testville Fire Station 1", (450, 750)), ("fire_station", "Testville Fire Station 2", (-1050, -450)),
    ("place_of_worship", "Old Town Temple", (-750, 450)), ("place_of_worship", "Hill Chapel", (1050, 750)),
    ("place_of_worship", "Riverside Mosque", (-150, -750)),
    ("community_centre", "Testville Community Hall", (750, -750)), ("community_centre", "Northside Centre", (-450, 1350)),
    ("station", "Testville Central Station", (-150, -150)), ("station", "Parkway Bus Terminal", (1200, 1200)),
    ("monument", "Founders' Column", (0, 0)),
]


def landmarks(frame):
    features = []
    for i, (category, name, (x, y)) in enumerate(PLACES, start=1):
        features.append({"type": "Feature", "properties": {"name": name, "category": category,
                                                           "osm_id": -i, "osm_type": "node"},
                         "geometry": {"type": "Point", "coordinates": frame.ll(x + 20, y + 20)}})
    for i, (x, y, name) in enumerate(PARKS, start=len(PLACES) + 1):
        features.append({"type": "Feature", "properties": {"name": name, "category": "park",
                                                           "osm_id": -i, "osm_type": "node"},
                         "geometry": {"type": "Point", "coordinates": frame.ll(x, y)}})
    return {"type": "FeatureCollection", "note": LABEL, "features": features}


def emergency_facilities(frame):
    rows = []
    for i, (category, name, (x, y)) in enumerate(PLACES, start=1):
        if category in ("hospital", "police", "fire_station"):
            lon, lat = frame.ll(x + 20, y + 20)
            rows.append({"id": f"demo:{i}", "kind": category, "lat": lat, "lon": lon, "name": name})
    return {"rows": rows, "at": GENERATED_AT, "source": SOURCE, "license": LICENSE,
            "attribution": LABEL, "operational_availability_verified": False}


def geography(frame, streets, pos):
    elements, next_id = [], 1
    for name, highway, lanes, limit, points in streets:
        elements.append({"type": "way", "id": next_id, "tags": {"highway": highway, "name": name},
                         "geometry": [dict(zip(("lon", "lat"), frame.ll(*pos(*p)))) for p in points]})
        next_id += 1
    lx, ly, lr = LAKE
    ring = [frame.ll(lx + lr * math.cos(a / 24 * 2 * math.pi), ly + lr * 0.8 * math.sin(a / 24 * 2 * math.pi))
            for a in range(25)]
    elements.append({"type": "way", "id": next_id, "tags": {"natural": "water", "name": "Testville Lake"},
                     "geometry": [{"lon": p[0], "lat": p[1]} for p in ring]})
    next_id += 1
    for px, py, name in PARKS:
        ring = rect(frame, px, py, SPACING - 30, SPACING - 30)
        elements.append({"type": "way", "id": next_id, "tags": {"leisure": "park", "name": name},
                         "geometry": [{"lon": p[0], "lat": p[1]} for p in ring]})
        next_id += 1
    return {"version": 0.6, "generator": SOURCE, "note": LABEL, "elements": elements}


# ---------------------------------------------------------------- elevation & flood

def sample_line(p0, p1, step=30):
    length = math.hypot(p1[0] - p0[0], p1[1] - p0[1])
    n = max(2, int(length // step) + 1)
    return [(p0[0] + (p1[0] - p0[0]) * k / (n - 1), p0[1] + (p1[1] - p0[1]) * k / (n - 1)) for k in range(n)]


def road_elevation(edges):
    rows = {}
    for e in edges:
        zs = [elevation(x, y) for x, y in sample_line(e["p0"], e["p1"])]
        gradient = (zs[-1] - zs[0]) / e["length"] * 100 if e["length"] >= 60 else None
        rows[e["id"]] = {"sample_count": len(zs), "valid_samples": len(zs),
                         "minimum_m": round(min(zs), 2), "maximum_m": round(max(zs), 2),
                         "mean_m": round(sum(zs) / len(zs), 2), "variation_m": round(max(zs) - min(zs), 2),
                         "endpoint_surface_gradient_pct": None if gradient is None else round(gradient, 1)}
    return rows


def flood_files(frame, edges, rng):
    waterways = {"type": "FeatureCollection", "note": LABEL, "features": [
        {"type": "Feature", "properties": {"osm_way_id": "demo-river-1", "waterway": "river",
                                           "name": "Demo River (synthetic)", "source": SOURCE},
         "geometry": {"type": "LineString", "coordinates": [frame.ll(x, y) for x, y in RIVER]}},
    ]}
    proximity, indicators = {}, {}
    for e in edges:
        samples = sample_line(e["p0"], e["p1"])
        distance = min(river_distance(x, y) for x, y in samples)
        zs = [elevation(x, y) for x, y in samples]
        proximity[e["id"]] = {"distance_m": round(distance, 2), "nearest_waterway_id": "demo-river-1",
                              "waterway_type": "river", "geometry_intersects": distance < 1}
        lx, ly, _ = LAKE
        low = math.exp(-distance / 220) + 0.6 * math.exp(-math.hypot(e["mid"][0] - lx, e["mid"][1] - ly) / 300)
        fill = max(0.0, 4.2 * low + rng.gauss(0, 0.35) - 0.4)
        area = 900 * math.exp(min(10.0, 7.5 * low + rng.uniform(0, 1.5)))
        indicators[e["id"]] = {"waterway_distance_m": round(distance, 2),
                               "surface_elevation_mean_m": round(sum(zs) / len(zs), 2),
                               "status": "available", "sampled_cells": len(samples),
                               "maximum_geometric_fill_m": round(fill, 3),
                               "maximum_contributing_area_m2": round(area)}
    raw = json.dumps(indicators, separators=(",", ":")).encode()
    manifest = {"roads": len(indicators), "available": len(indicators), "partial": 0, "unavailable": 0,
                "positive_fill_roads": sum(1 for v in indicators.values() if v["maximum_geometric_fill_m"] > 0),
                "limitations": LABEL + ". Indicators come from a made-up terrain surface.",
                "source_run_id": None, "sha256": hashlib.sha256(raw).hexdigest()}
    return waterways, proximity, raw, manifest


# ---------------------------------------------------------------- satellite

LANDCOVER = {10: "Tree cover", 30: "Grassland", 40: "Cropland", 50: "Built-up",
             60: "Bare / sparse vegetation", 80: "Permanent water bodies"}


def cell_character(x, y):
    """Mix of land cover in a cell, plus vegetation and surface heat."""
    lx, ly, lr = LAKE
    inside = abs(x) <= HALF and abs(y) <= HALF
    mix = {}
    if math.hypot(x - lx, y - ly) < lr or river_distance(x, y) < 40:
        mix = {80: 0.7, 10: 0.2, 30: 0.1}
    elif any(in_block(x, y, px, py, SPACING / 2) for px, py, _ in PARKS):
        mix = {10: 0.6, 30: 0.3, 50: 0.1}
    elif inside:
        core = math.exp(-(x * x + y * y) / 1500 ** 2)
        built = 0.55 + 0.4 * core
        mix = {50: built, 10: (1 - built) * 0.5, 30: (1 - built) * 0.5}
    elif math.hypot(x, y) < 3800:
        mix = {40: 0.55, 30: 0.25, 60: 0.15, 50: 0.05}
    else:
        mix = {60: 0.7, 30: 0.2, 40: 0.1}
    vegetation = mix.get(10, 0) * 0.75 + mix.get(30, 0) * 0.45 + mix.get(40, 0) * 0.5 + mix.get(60, 0) * 0.08 \
        + mix.get(50, 0) * 0.12 - mix.get(80, 0) * 0.1
    heat = 27 + 9 * mix.get(50, 0) + 7 * mix.get(60, 0) - 6 * mix.get(80, 0) - 4 * mix.get(10, 0)
    return mix, vegetation, heat


def grid_cells(frame, half, size):
    n = int(2 * half // size)
    for i in range(n):
        for j in range(n):
            x0, y0 = -half + i * size, -half + j * size
            ring = [frame.ll(x0, y0 + size), frame.ll(x0 + size, y0 + size), frame.ll(x0 + size, y0),
                    frame.ll(x0, y0), frame.ll(x0, y0 + size)]
            yield x0 + size / 2, y0 + size / 2, ring


def distribution(mix, pixels):
    rows, used = [], 0
    for code, fraction in sorted(mix.items()):
        count = round(pixels * fraction)
        rows.append({"code": code, "label": LANDCOVER[code], "pixels": count})
        used += count
    total = max(used, 1)
    for r in rows:
        r["fraction"] = r["pixels"] / total
    return rows, used


def satellite_files(frame, rng, core_half, wide_half):
    meta_common = {"source": SOURCE, "license": LICENSE, "attribution": LABEL,
                   "acquisition_utc": "2026-11-28T05:10:00Z", "year": 2026, "valid_fraction": 1.0}

    def landcover(half, size, pixels, scope):
        features, totals = [], {}
        for x, y, ring in grid_cells(frame, half, size):
            mix, _, _ = cell_character(x, y)
            rows, used = distribution(mix, pixels)
            for r in rows:
                totals[r["code"]] = totals.get(r["code"], 0) + r["pixels"]
            dominant = max(rows, key=lambda r: r["pixels"])["code"]
            features.append({"type": "Feature", "properties": {
                "valid_pixels": used, "total_pixels": used, "valid_fraction": 1.0,
                "distribution": rows, "dominant_codes": [dominant]},
                "geometry": {"type": "Polygon", "coordinates": [ring]}})
        used = sum(totals.values())
        rows = [{"code": code, "label": LANDCOVER[code], "pixels": count, "fraction": count / used}
                for code, count in sorted(totals.items())]
        return {"type": "FeatureCollection", "metadata": {
            **meta_common, "valid_pixels": used, "total_pixels": used, "distribution": rows,
            "dominant_codes": [max(rows, key=lambda r: r["pixels"])["code"]],
            "scope": scope, "cell_count": len(features)}, "features": features}

    def ndvi(half, size, scope):
        features, values = [], []
        for x, y, ring in grid_cells(frame, half, size):
            _, veg, _ = cell_character(x, y)
            value = round(max(-0.2, min(0.85, veg + rng.gauss(0, 0.03))), 4)
            values.append(value)
            features.append({"type": "Feature", "properties": {"mean_ndvi": value, "valid_fraction": 1.0},
                             "geometry": {"type": "Polygon", "coordinates": [ring]}})
        ordered = sorted(values)
        return {"type": "FeatureCollection", "metadata": {
            **meta_common, "mean_ndvi": sum(values) / len(values), "median_ndvi": ordered[len(ordered) // 2],
            "ndvi_above_0_3_fraction": sum(v > 0.3 for v in values) / len(values),
            "resolution_m": size, "scope": scope, "cell_count": len(features)}, "features": features}

    def temperature(half, size, scope):
        features, values = [], []
        for x, y, ring in grid_cells(frame, half, size):
            _, _, heat = cell_character(x, y)
            values.append(round(heat + rng.gauss(0, 0.5), 3))
        ordered = sorted(values)
        p90 = ordered[int(len(ordered) * 0.9)]
        for value, (x, y, ring) in zip(values, grid_cells(frame, half, size)):
            features.append({"type": "Feature", "properties": {
                "mean_c": value, "valid_fraction": 1.0, "hotspot_fraction": 1.0 if value >= p90 else 0.0},
                "geometry": {"type": "Polygon", "coordinates": [ring]}})
        return {"type": "FeatureCollection", "metadata": {
            **meta_common, "mean_c": sum(values) / len(values), "min_c": ordered[0], "max_c": ordered[-1],
            "p90_c": p90, "hotspot_fraction": sum(v >= p90 for v in values) / len(values),
            "temperature_type": "synthetic surface temperature", "nominal_cell_size_m": size,
            "scope": scope, "cell_count": len(features)}, "features": features}

    def change(half, size, scope):
        features, changes = [], []
        for x, y, ring in grid_cells(frame, half, size):
            _, veg, _ = cell_character(x, y)
            before = round(max(-0.2, min(0.85, veg + rng.gauss(0, 0.03))), 4)
            growth = -0.06 if abs(x) < HALF + 400 and abs(y) < HALF + 400 else 0.0
            after = round(max(-0.2, min(0.85, before + growth + rng.gauss(0, 0.03))), 4)
            changes.append(after - before)
            features.append({"type": "Feature", "properties": {
                "ndvi_2025": before, "ndvi_2026": after, "change": round(after - before, 4),
                "paired_valid_fraction": 1.0}, "geometry": {"type": "Polygon", "coordinates": [ring]}})
        return {"type": "FeatureCollection", "metadata": {
            **meta_common, "bounds": frame.bounds(half), "resolution_m": size,
            "paired_valid_fraction": 1.0, "mean_change": sum(changes) / len(changes),
            "scope": scope, "cell_size_m": size, "cell_count": len(features)}, "features": features}

    core_scope = "Synthetic demo grid over the Testville core; not satellite imagery"
    wide_scope = "Synthetic demo grid over the wider study area; not satellite imagery"
    files = {
        "landcover_grid.geojson": landcover(core_half, 200, 400, core_scope),
        "ndvi_grid.geojson": ndvi(core_half, 200, core_scope),
        "temperature_grid.geojson": temperature(core_half, 200, core_scope),
        "wide_grid.geojson": change(wide_half, 500, wide_scope),
        "wide_landcover_grid.geojson": landcover(wide_half, 500, 1000, wide_scope),
        "wide_temperature_grid.geojson": temperature(wide_half, 500, wide_scope),
    }
    summary = {k: v for k, v in files["ndvi_grid.geojson"]["metadata"].items()}
    return files, summary


# ---------------------------------------------------------------- output

def write_json(path, data, compact=True):
    path.parent.mkdir(parents=True, exist_ok=True)
    text = json.dumps(data, separators=(",", ":")) if compact else json.dumps(data, indent=2)
    path.write_text(text + ("\n" if not compact else ""))


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--name", default="Testville")
    parser.add_argument("--slug", default="testville")
    # Default spot: open desert in western Rajasthan, so the made-up streets don't sit on a real town.
    parser.add_argument("--lat", type=float, default=26.62)
    parser.add_argument("--lon", type=float, default=71.38)
    parser.add_argument("--timezone", default="Asia/Kolkata")
    parser.add_argument("--seed", type=int, default=7)
    args = parser.parse_args()

    rng = random.Random(args.seed)
    frame = Frame(args.lat, args.lon)
    out = ROOT / "frontend" / "public" / "data" / "packs" / args.slug
    out.mkdir(parents=True, exist_ok=True)

    edges, junctions, streets, pos = build_roads(frame, rng)
    write_json(out / "traffic_roads.geojson", roads_geojson(frame, edges))
    (out / "network.net.xml").write_text(sumo_network(edges, junctions))
    write_json(out / "emergency" / "topology.json",
               {e["id"]: {"from": e["from"], "to": e["to"]} for e in sorted(edges, key=lambda e: e["id"])})
    write_json(out / "traffic_timeline.json", traffic_timeline(args.name, edges, rng))
    write_json(out / "traffic_analytics.json", traffic_analytics(args.name, edges, junctions, args.seed), compact=False)

    buildings = build_buildings(frame, rng)
    write_buildings(out, buildings)
    write_json(out / "landmarks.geojson", landmarks(frame))
    write_json(out / "emergency" / "facilities.json", emergency_facilities(frame), compact=False)
    write_json(out / "geography.json", geography(frame, streets, pos))

    write_json(out / "road_elevation.json", road_elevation(edges))
    write_json(out / "road_elevation_manifest.json",
               {"source": SOURCE, "note": LABEL, "roads": len(edges)}, compact=False)
    waterways, proximity, indicators_raw, indicator_manifest = flood_files(frame, edges, rng)
    write_json(out / "flood" / "waterways.geojson", waterways)
    write_json(out / "flood" / "road_waterway_proximity.json", proximity)
    (out / "flood" / "road_terrain_indicators.json").write_bytes(indicators_raw)
    write_json(out / "flood" / "terrain_indicator_manifest.json", indicator_manifest, compact=False)
    write_json(out / "flood" / "manifest.json", {"source": SOURCE, "note": LABEL,
                                                 "waterways": len(waterways["features"])}, compact=False)

    satellite, summary = satellite_files(frame, rng, core_half=2000, wide_half=6000)
    for name, data in satellite.items():
        write_json(out / "satellite" / name, data)
    write_json(out / "satellite" / "summary.json", summary, compact=False)

    write_json(out / "README.json", {
        "pack": args.name, "synthetic": True, "warning": LABEL, "generator": SOURCE,
        "seed": args.seed, "generated_at": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "counts": {"road_edges": len(edges), "junctions": len(junctions), "buildings": len(buildings),
                   "landmarks": len(PLACES) + len(PARKS)}}, compact=False)

    pilot = frame.bounds(300)
    config = {
        "city": {"name": args.name, "state": "Demo State", "country": "Synthetic",
                 "latitude": args.lat, "longitude": args.lon, "timezone": args.timezone,
                 "studyArea": f"{args.name} demo grid (synthetic data)",
                 "bounds": frame.bounds(6000), "coreBounds": frame.bounds(2000), "pilotBounds": pilot},
        "modules": {"digital_twin": True, "traffic": True, "traffic_ai": False, "environment": True,
                    "flood": True, "energy": True, "satellite": True, "emergency": True, "agentic": True},
        "appearance": {"accent": "cobalt", "theme": "light"},
        "data": {"path": f"/data/packs/{args.slug}", "buildings": "buildings.geojson",
                 "geography": "geography.json",
                 "network": f"frontend/public/data/packs/{args.slug}/network.net.xml"},
    }
    config_path = ROOT / "config" / f"{args.slug}.json"
    config_path.write_text(json.dumps(config, indent=2) + "\n")

    size = sum(p.stat().st_size for p in out.rglob("*") if p.is_file())
    print(f"{args.name}: {len(edges)} road edges, {len(junctions)} junctions, {len(buildings)} buildings, "
          f"{len(PLACES) + len(PARKS)} landmarks")
    print(f"Pack:   {out.relative_to(ROOT)}  ({size / 1e6:.1f} MB)")
    print(f"Config: {config_path.relative_to(ROOT)}")


if __name__ == "__main__":
    main()

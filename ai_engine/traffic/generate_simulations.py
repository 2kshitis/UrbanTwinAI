from pathlib import Path
import subprocess
import os
import sys
import sysconfig
import xml.etree.ElementTree as ET
import argparse
from concurrent.futures import ThreadPoolExecutor
import hashlib
import json
import time

ROOT = Path(__file__).resolve().parents[2]

NETWORK = ROOT / "simulation/traffic/network/nagpur.net.xml"
OUTPUT = ROOT / "data/raw/traffic"
SUMO_HOME = Path(sysconfig.get_path("purelib")) / "sumo"

RANDOM_TRIPS = SUMO_HOME / "tools/randomTrips.py"
SUMO_BINARY = SUMO_HOME / "bin/sumo"

def validate_sumo_installation():
    """Check the SUMO installation when running, not when importing helpers."""
    required = [RANDOM_TRIPS, SUMO_BINARY, SUMO_HOME / "bin/duarouter"]
    missing = [path for path in required if not path.is_file()]
    if missing:
        paths = ", ".join(str(path) for path in missing)
        raise FileNotFoundError(f"Required SUMO component(s) missing: {paths}")

DURATION = 14400

SCENARIOS = {
    "early_morning": 8.0,
    "morning_rush": 1.5,
    "afternoon": 4.0,
    "evening_rush": 1.2,
    "night": 12.0,
    "variable_demand": [8.0, 2.0, 4.0, 1.5]
}


def run_command(command, log_file):
    with log_file.open("w") as log:
        environment = os.environ.copy()
        environment["SUMO_HOME"] = str(SUMO_HOME)
        subprocess.run(
            [str(item) for item in command],
            stdout=log,
            stderr=subprocess.STDOUT,
            check=True,
            env=environment,
        )


def generate(name, period, seed, duration):
    folder = OUTPUT / f"{name}_seed_{seed}"
    folder.mkdir(parents=True, exist_ok=True)

    routes = folder / "traffic.rou.xml"
    trips = folder / "traffic.trips.xml"
    metrics = folder / "edge_metrics.xml"
    additional = folder / "edge_data.add.xml"

    print("\nScenario:", name, flush=True)
    print("Random seed:", seed, flush=True)
    print("Departure period:", period, flush=True)
    print("Duration:", duration / 3600, "hours", flush=True)

    started = time.time()

    periods = period if isinstance(period, list) else [period]

    print("Generating vehicle routes...", flush=True)

    run_command([
        sys.executable,
        RANDOM_TRIPS,
        "-n", NETWORK,
        "-o", trips,
        "-r", routes,
        "-b", "0",
        "-e", str(duration),
        "--period", *map(str, periods),
        "--seed", str(seed),
        "--vehicle-class", "passenger"
    ], folder / "route_generation.log")

    root = ET.Element("additional")

    ET.SubElement(root, "edgeData", {
        "id": "traffic_metrics",
        "period": "60",
        "file": str(metrics),
        "excludeEmpty": "true",
        "withInternal": "false"
    })

    ET.ElementTree(root).write(
        additional,
        encoding="UTF-8",
        xml_declaration=True
    )

    print("Running SUMO simulation...", flush=True)

    run_command([
        SUMO_BINARY,
        "--net-file", NETWORK,
        "--route-files", routes,
        "--additional-files", additional,
        "--begin", "0",
        "--end", str(duration),
        "--step-length", "1",
        "--seed", str(seed),
        "--summary-output", folder / "summary.xml",
        "--statistic-output", folder / "statistics.xml",
        "--no-step-log", "true",
        "--duration-log.statistics", "true"
    ], folder / "simulation.log")

    intervals = 0
    records = 0

    import defusedxml.ElementTree as SafeET
    for _, element in SafeET.iterparse(metrics, events=("end",)):
        if element.tag == "edge":
            records += 1
            element.clear()
        elif element.tag == "interval":
            intervals += 1
            element.clear()

    metadata = {
        "scenario": name,
        "seed": seed,
        "duration_seconds": duration,
        "departure_period": period,
        "intervals": intervals,
        "records": records,
        "source": "SUMO simulation",
        "network_sha256": hashlib.sha256(NETWORK.read_bytes()).hexdigest(),
        "network_file": NETWORK.name,
        "runtime_seconds": round(time.time() - started, 2)
    }

    (folder / "metadata.json").write_text(
        json.dumps(metadata, indent=2)
    )

    print("Completed:", name, flush=True)
    print("Intervals:", intervals, flush=True)
    print("Traffic records:", records, flush=True)
    print("Runtime:", metadata["runtime_seconds"], "seconds", flush=True)


def run_scenarios(selected, seed, duration, workers=1):
    """Run independent scenarios sequentially or with a bounded thread pool."""
    jobs = [(name, period, seed, duration) for name, period in selected]
    if workers == 1:
        for job in jobs:
            generate(*job)
        return

    with ThreadPoolExecutor(max_workers=workers) as executor:
        futures = [executor.submit(generate, *job) for job in jobs]
        for future in futures:
            future.result()


def main():
    global NETWORK, OUTPUT
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--scenario",
        choices=["all", *SCENARIOS.keys()],
        default="all"
    )

    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--duration", type=int, default=DURATION)
    parser.add_argument(
        "--workers", type=int, default=1,
        help="Concurrent independent scenarios (1–4); keep at 1 on memory-limited machines",
    )

    parser.add_argument('--network', type=Path, default=NETWORK)
    parser.add_argument('--output', type=Path, default=OUTPUT)
    args = parser.parse_args()
    NETWORK = args.network.resolve()
    OUTPUT = args.output.resolve()
    if not NETWORK.is_file():
        parser.error('Network file does not exist')

    if args.duration <= 0:
        parser.error("Duration must be positive")

    if not 1 <= args.workers <= 4:
        parser.error("--workers must be between 1 and 4")

    validate_sumo_installation()

    selected = (
        SCENARIOS.items()
        if args.scenario == "all"
        else [(args.scenario, SCENARIOS[args.scenario])]
    )

    print("UrbanTwinAI Simulation Generator")
    print("=" * 45)

    run_scenarios(selected, args.seed, args.duration, args.workers)

    print("\nAll selected simulations completed.")


if __name__ == "__main__":
    main()

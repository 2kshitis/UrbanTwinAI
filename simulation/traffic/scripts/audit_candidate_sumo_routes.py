"""Validate routed SUMO trips against a candidate network's directed turns."""
import argparse
import json
import xml.etree.ElementTree as ET
from pathlib import Path


def load_network(path):
    """Return external edge IDs and directed connection pairs from a SUMO net."""
    edges = {}
    connections = set()
    for _, element in ET.iterparse(path, events=("end",)):
        if element.tag == "edge" and element.get("function") != "internal":
            edge_id = element.get("id")
            if edge_id:
                edges[edge_id] = (element.get("from"), element.get("to"))
        elif element.tag == "connection":
            source, target = element.get("from"), element.get("to")
            if source and target:
                connections.add((source, target))
        element.clear()
    if not edges:
        raise ValueError(f"No usable SUMO road edges found in {path}")
    return edges, connections


def audit_routes(network_path, routes_path, expected_vehicles=None):
    edges, connections = load_network(network_path)
    vehicles = 0
    valid_vehicles = 0
    missing_routes = 0
    missing_edges = 0
    disconnected_turns = 0
    examples = {"missing_edges": [], "disconnected_turns": []}

    for _, vehicle in ET.iterparse(routes_path, events=("end",)):
        if vehicle.tag != "vehicle":
            continue
        vehicles += 1
        route = vehicle.find("route")
        if route is None:
            distribution = vehicle.find("routeDistribution")
            route = distribution.find("route") if distribution is not None else None
        route_edges = route.get("edges", "").split() if route is not None else []
        if not route_edges:
            missing_routes += 1
        else:
            unknown = [edge for edge in route_edges if edge not in edges]
            turn_errors = [
                (source, target)
                for source, target in zip(route_edges, route_edges[1:])
                if source in edges and target in edges and (source, target) not in connections
            ]
            if unknown:
                missing_edges += len(unknown)
                if len(examples["missing_edges"]) < 10:
                    examples["missing_edges"].extend(unknown[:10-len(examples["missing_edges"])])
            disconnected_turns += len(turn_errors)
            if len(examples["disconnected_turns"]) < 10:
                examples["disconnected_turns"].extend(
                    [[source, target] for source, target in turn_errors[:10-len(examples["disconnected_turns"])]]
                )
            if not unknown and not turn_errors:
                valid_vehicles += 1
        vehicle.clear()

    routed_vehicles = vehicles - missing_routes
    result = {
        "status": "pass" if vehicles and valid_vehicles == vehicles and (expected_vehicles is None or vehicles == expected_vehicles) else "fail",
        "network": str(network_path),
        "routes": str(routes_path),
        "network_edges": len(edges),
        "allowed_directed_connections": len(connections),
        "vehicles": vehicles,
        "expected_vehicles": expected_vehicles,
        "routed_vehicles": routed_vehicles,
        "valid_vehicles": valid_vehicles,
        "missing_routes": missing_routes,
        "missing_edge_references": missing_edges,
        "disconnected_turns": disconnected_turns,
        "invalid_vehicles": vehicles - missing_routes - valid_vehicles,
        "route_coverage": valid_vehicles / vehicles if vehicles else 0.0,
        "examples": examples,
        "limitations": [
            "Checks routed edge existence and directed SUMO connections only.",
            "Does not validate access permissions, demand realism, travel times, signals, or field calibration.",
            "A passing candidate remains isolated until surveyed junction identity and movements are verified.",
        ],
    }
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("network", type=Path, help="Candidate SUMO network (.net.xml)")
    parser.add_argument("routes", type=Path, help="SUMO routed vehicles (.rou.xml)")
    parser.add_argument("--expected-vehicles", type=int)
    parser.add_argument("--output", type=Path, help="Optional JSON output; existing files are not overwritten")
    args = parser.parse_args()
    if args.expected_vehicles is not None and args.expected_vehicles < 0:
        parser.error("expected vehicle count cannot be negative")
    result = audit_routes(args.network, args.routes, args.expected_vehicles)
    serialized = json.dumps(result, indent=2) + "\n"
    if args.output:
        with args.output.open("x", encoding="utf-8") as handle:
            handle.write(serialized)
    print(serialized, end="")
    if result["status"] != "pass":
        raise SystemExit(1)


if __name__ == "__main__":
    main()

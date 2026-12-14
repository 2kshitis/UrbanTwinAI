"""Screen undirected OSM road topology before SUMO conversion."""
import argparse
import json
from pathlib import Path

from audit_candidate_network import DEFAULT_BASELINE, load_roads


def components(nodes, roads):
    parent = {}

    def root(node):
        while parent[node] != node:
            parent[node] = parent[parent[node]]
            node = parent[node]
        return node

    for _, refs in roads:
        for ref in refs:
            if ref in nodes:
                parent.setdefault(ref, ref)
        for a, b in zip(refs, refs[1:]):
            if a in parent and b in parent and a in nodes and b in nodes:
                parent[root(a)] = root(b)
    groups = {}
    for node in parent:
        groups.setdefault(root(node), set()).add(node)
    return sorted(groups.values(), key=lambda group: (-len(group), min(group)))


def audit(baseline, candidate):
    bn, br = load_roads(baseline)
    cn, cr = load_roads(candidate)
    bg = components(bn, br)
    cg = components(cn, cr)
    baseline_refs = set().union(*bg)
    total = sum(map(len, cg))
    return {
        "status": "undirected_topology_screening_only",
        "baseline_components": len(bg),
        "candidate_components": len(cg),
        "candidate_road_nodes": total,
        "largest_component_fraction": len(cg[0]) / total if total else None,
        "components_touching_baseline": sum(bool(g & baseline_refs) for g in cg),
        "components_touching_largest_baseline_component": sum(
            bool(g & bg[0]) for g in cg
        ) if bg else 0,
        "missing_candidate_node_references": sum(
            ref not in cn for _, refs in cr for ref in refs
        ),
        "limitations": [
            "Shared node IDs are a topology screen, not verified road geometry.",
            "Includes all highway types; ignores direction, access and turn restrictions.",
            "Does not establish SUMO route feasibility or surveyed approach alignment."
        ],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("candidate", type=Path)
    parser.add_argument("--baseline", type=Path, default=DEFAULT_BASELINE)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    report = json.dumps(audit(args.baseline, args.candidate), indent=2) + "\n"
    if args.output:
        with args.output.open("x", encoding="utf-8") as handle:
            handle.write(report)
    print(report, end="")


if __name__ == "__main__":
    main()

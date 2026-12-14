# Validate candidate SUMO routes

Run this after converting a reviewed candidate network and generating a routed vehicle file. Keep both files in the candidate directory; do not replace the production network or scenario.

```bash
python simulation/traffic/scripts/audit_candidate_sumo_routes.py \
  simulation/traffic/data/candidates/<candidate>/candidate.net.xml \
  simulation/traffic/data/candidates/<candidate>/candidate.rou.xml \
  --expected-vehicles <count-from-demand-input> \
  --output simulation/traffic/data/candidates/<candidate>/route-audit.json
```

The audit reads external SUMO edges and directed `<connection>` records, then checks that each vehicle has a route, every listed edge exists, and each consecutive edge pair is an allowed connection. Internal SUMO edges are excluded from the route edge inventory. The expected vehicle count should come from the source demand file, so a truncated route file fails the audit. The JSON report includes route coverage, invalid counts, and up to ten examples of missing edges or disconnected turns. Exit code 0 means the checks passed; a nonzero exit means the candidate needs review.

Run the same demand inputs through the candidate and baseline routing workflows, recording each network and route file separately. Compare routing results only when demand, time horizon, vehicle configuration, and routing options match. Routing success alone does not show that traffic volumes, speeds, travel times, or signal timing are calibrated.

This offline check does not establish access permissions, turn restrictions beyond SUMO connections, survey approach identity, signal phase validity, traffic performance, or real-world calibration. A passing candidate stays isolated until the surveyed signal node and approach movements are matched and a controlled simulation comparison is documented. The audit writes a requested JSON output only if that path does not already exist.

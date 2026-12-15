# Mhalgi candidate road-coverage expansion

The current Nagpur traffic network does not reach Mhalgi Nagar Square, the location of the published Approach 1 signal-cycle observations. This workflow acquires a separate OpenStreetMap road snapshot that can be reviewed as a candidate for future coverage expansion.

## Acquire a candidate snapshot

From the repository root, run:

```bash
python simulation/traffic/scripts/acquire_candidate_network.py \
  --contact you@example.com \
  --output "simulation/traffic/data/candidates/mhalgi-$(date -u +%Y%m%dT%H%M%SZ)"
```

The default bounding box (south, west, north, east) spans the current traffic-map extent and the Mhalgi survey point with a small margin. Supply `--bbox SOUTH WEST NORTH EAST` to use different bounds. The script writes a new directory containing:

- `candidate.osm`: the Overpass XML response with highway ways and referenced nodes.
- `manifest.json`: the query bounds, retrieval time, source, feature counts, and SHA-256 digest.

The script requires a new output directory and will not overwrite an existing directory. If the default Overpass instance is unavailable, pass `--endpoint https://<instance>/api/interpreter` to select another HTTPS instance. The selected endpoint is recorded in the manifest. Overpass error responses are shown in the command output when the server includes a diagnostic. Avoid repeated retries against an instance that is returning errors or throttling requests. The script does not run `netconvert`, edit `nagpur.osm` or `nagpur.net.xml`, update the frontend road GeoJSON, or change any simulation configuration. OSM is available under the Open Database License; retain the attribution recorded in the manifest.

## Review before any simulation use

A successful download only confirms that Overpass returned highway ways and nodes. It does not establish that the candidate network is complete, connected to the current network, aligned with the survey approach, or suitable for traffic simulation. Before considering conversion, compare the candidate bounds and road geometry with the existing network, inspect connectivity and junctions, and document any OSM identifier changes. Keep all converted networks and SUMO outputs in a separate candidate scenario until they have been reviewed. The baseline remains the reference scenario.

## Audit a downloaded snapshot

After acquisition, compare the candidate with the existing OSM input:

```bash
python simulation/traffic/scripts/audit_candidate_network.py \
  simulation/traffic/data/candidates/mhalgi-<timestamp>/candidate.osm
```

The report prints the nearest road-segment distance to Mhalgi Nagar Square for both networks, nearest OSM way IDs, shared OSM way/node counts, and any missing way-node references. An optional `--output report.json` writes a new JSON report without overwriting an existing file. The distance is a local equirectangular screen in metres.

Treat this as a coverage and identifier check only. Shared OSM IDs do not prove that the converted SUMO network is connected, and a nearby road does not establish the surveyed approach or direction. For a converted candidate, use the [directed route validation guide](SUMO_CANDIDATE_ROUTE_VALIDATION.md) to check edge references and legal consecutive turns. Neither audit establishes signal calibration.

## Candidate review, 2026-12-14

A separate OSM snapshot was acquired from `https://ovp.dresel.systems/api-as/interpreter` after other public Overpass instances were unavailable. It is retained outside the repository and is not a production input.

| Check | Result |
| --- | --- |
| Snapshot retrieved | 2026-12-14 17:11:53 UTC |
| Snapshot SHA-256 | `74b1a109d6df0831557a8cb0fc13b81b4488d3648eadcd1707b0f43db3714519` |
| OSM highway ways / referenced nodes | 11,220 / 45,118 |
| Nearest road to Mhalgi survey point | 0.94 m in candidate; 3,513.66 m in baseline |
| Shared baseline highway ways / road nodes | 779 / 4,058; no missing way-node references |
| Converted candidate SUMO edges / traffic-light junctions | 53,712 / 77 |
| Nearest candidate mapped traffic-light junction to survey point | 1,253.7 m |

The candidate was converted with SUMO 1.28.0 and the baseline `netconvert` options. Its 28 undirected OSM road components have no missing node references, but this topology screen does not verify access, direction, turn restrictions, or signal movements. Baseline trip endpoints on ways split by conversion were mapped to the split segment with the same original endpoint nodes. All 1,800 trips then had a route; one trip legitimately begins and ends on the same edge.

A one-hour candidate SUMO run inserted 1,784 vehicles and recorded 250 teleports (141 jam, 109 yield). The same baseline demand on the production network inserted 1,779 and recorded 327 teleports (204 jam, 123 yield). These figures are diagnostic only: converting and rerouting changes paths, so the runs are not a controlled performance comparison or evidence of calibration.

The candidate brings roads close to the surveyed location, but the nearest traffic-light junction is still 1.25 km away. The published study reports a 125-second cycle and green durations of 32, 25, 35, and 25 seconds for approaches 1–4, plus Approach 1 demand and delay observations. The paper does not establish a matched SUMO signal node and movement mapping in this candidate snapshot. Therefore neither those observations nor the reported timings have been applied to the production network. See Mattungal and Vanajakshi, [PLOS ONE (2025)](https://doi.org/10.1371/journal.pone.0319325).

**Decision:** keep the candidate isolated. Reconsider promotion only after the intersection node and four approach movements are matched to the survey geometry, signal phases and clearance intervals are documented, and candidate-route regression is run against a controlled reference demand. Preserve OSM attribution (`© OpenStreetMap contributors`) and the ODbL terms when retaining or redistributing the snapshot.

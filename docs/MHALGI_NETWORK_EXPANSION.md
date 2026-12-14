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

The script requires a new output directory and will not overwrite an existing directory. It does not run `netconvert`, edit `nagpur.osm` or `nagpur.net.xml`, update the frontend road GeoJSON, or change any simulation configuration. OSM is available under the Open Database License; retain the attribution recorded in the manifest.

## Review before any simulation use

A successful download only confirms that Overpass returned highway ways and nodes. It does not establish that the candidate network is complete, connected to the current network, aligned with the survey approach, or suitable for traffic simulation. Before considering conversion, compare the candidate bounds and road geometry with the existing network, inspect connectivity and junctions, and document any OSM identifier changes. Keep all converted networks and SUMO outputs in a separate candidate scenario until they have been reviewed. The baseline remains the reference scenario.

## Audit a downloaded snapshot

After acquisition, compare the candidate with the existing OSM input:

```bash
python simulation/traffic/scripts/audit_candidate_network.py \
  simulation/traffic/data/candidates/mhalgi-<timestamp>/candidate.osm
```

The report prints the nearest road-segment distance to Mhalgi Nagar Square for both networks, nearest OSM way IDs, shared OSM way/node counts, and any missing way-node references. An optional `--output report.json` writes a new JSON report without overwriting an existing file. The distance is a local equirectangular screen in metres.

Treat this as a coverage and identifier check only. Shared OSM IDs do not prove that the converted SUMO network is connected, and a nearby road does not establish the surveyed approach or direction. Inspect junctions and routes separately before considering a candidate SUMO conversion.

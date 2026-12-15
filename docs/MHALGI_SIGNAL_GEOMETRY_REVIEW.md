# Mhalgi study signal-geometry review

## Purpose

This review checks whether the four approaches in the published Mhalgi Nagar study can be mapped to a current OpenStreetMap candidate. It is a geometry screen, not a traffic calibration.

## Published site geometry

Figure 1 in Mattungal and Vanajakshi (2025) depicts a four-approach junction where a cross street meets Ring Road. In the figure, Approach 1 is the northeast arm of Ring Road, Approach 3 is the southwest arm, Approach 4 is the northwest cross-street arm, and Approach 2 is the southeast cross-street arm. The paper describes a four-legged, at-grade intersection.

The paper reports a 125-second fixed-time signal cycle and green durations of 32, 25, 35, and 25 seconds for Approaches 1 through 4. The reported greens sum to 117 seconds. The article does not provide the phase sequence, concurrent movements, or intergreen plan, so the 8-second numerical difference cannot be assigned to yellow, all-red, or other lost time. Do not infer a SUMO phase plan from these values alone.

The PLOS supporting workbook includes Approach 1 field demand and delay observations and the signal-control summary. It does not provide surveyed stop-line coordinates or a georeferenced phase-to-movement map.

## Coordinate correction

An earlier version of this review used 21.1458, 79.0882. That was the wrong location. Disregard all findings previously reported for that point, including the roundabout, flyover, and signal-distance observations. The project audit script defines the Mhalgi survey point as 21.10766, 79.11961, citing iRASTE Table 4.4.

## Current OSM geometry screen

A Geofabrik Western Zone extract dated 2026-12-14 was screened around the project coordinate (21.10766, 79.11961). The file has SHA-256 `bd836b3b857868ab07e418c87a61287041e10bdf9da2379b715b9fa03d315c9c`.

The extract maps Ring Road and Hudkeshwar Road meeting at the survey location. Ring Road is divided into two one-way carriageways, so the crossing is represented by two nearby junction nodes rather than one shared node:

| OSM node | Coordinates | Connected road ways |
| --- | --- | --- |
| 4273126445 | 21.1076573, 79.1195863 | Ring Road way 262682406 and Hudkeshwar Road way 143273091 |
| 293826970 | 21.1075528, 79.1196172 | Ring Road way 27113384 and Hudkeshwar Road way 143273091 |

The nodes are about 12 metres apart. Their road geometry broadly matches the paper's four-approach layout, with the divided Ring Road represented by its two carriageways. The OSM nodes have no signal tags, and no `highway=traffic_signals` node was found within 180 metres. The nearest tagged signal in the screened Geofabrik area was about 1,869 metres away. The separate Overpass candidate review recorded its nearest mapped signal at 1,253.7 metres. These differing distances reflect separate snapshots and do not establish the physical signal location.

This screen supports a plausible geometric match at the road-junction level. It does not establish which SUMO connections correspond to each paper approach, whether the two adjacent nodes share a controller, or which movements receive each reported green interval.

## Decision

Keep the candidate and signal timings isolated from production. Before using the field timings in SUMO, map all four study approaches to the directed connections around both carriageway nodes, verify whether the real controller coordinates both nodes, and document permitted movements and yellow/all-red intervals. Then rerun candidate-route and signal checks against that mapping.

This review does not change the production network, route demand, signal configuration, or model outputs. OpenStreetMap data is © OpenStreetMap contributors and is available under the Open Database License.

## Sources

- Mattungal VS, Vanajakshi LD (2025), [An analytical delay model for multi-class and lane-free traffic condition](https://doi.org/10.1371/journal.pone.0319325), PLOS ONE 20(2): e0319325. See Figure 1 and Supporting Information S1.
- Project survey coordinate: [candidate-network audit script](https://github.com/samyak1hub/UrbanTwinAI/blob/main/simulation/traffic/scripts/audit_candidate_network.py), which cites iRASTE Table 4.4.
- Geofabrik, [Western Zone OpenStreetMap extract](https://download.geofabrik.de/asia/india/western-zone.html), retrieved 2026-12-14. The checksum above identifies the screened PBF snapshot.

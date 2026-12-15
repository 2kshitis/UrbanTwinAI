# Mhalgi study signal-geometry review

## Purpose

This review checks whether the four approaches in the published Mhalgi Nagar study can be mapped to a signalized junction in a current OpenStreetMap candidate. It is a geometry screen, not a traffic calibration.

## Published site geometry

Figure 1 in Mattungal and Vanajakshi (2025) depicts a four-approach junction where a cross street meets Ring Road. In the map, Approach 1 is the northeast arm of Ring Road, Approach 3 is the southwest arm, Approach 4 is the northwest cross-street arm, and Approach 2 is the southeast cross-street arm. The paper describes the site as a four-legged, at-grade intersection.

The paper reports a 125-second fixed-time signal cycle. Green durations for Approaches 1 through 4 are 32, 25, 35, and 25 seconds. These greens total 117 seconds, leaving 8 seconds of the cycle unaccounted for in the published timing summary. The source does not specify how that remainder is divided among yellow, all-red, or other lost time. It must not be assigned to SUMO phases without additional evidence.

The PLOS supporting workbook includes the Approach 1 field demand and delay observations and the signal-control summary. These data support the timing values above, but do not provide surveyed coordinates for each stop line or a georeferenced phase-to-movement map.

## Current OSM geometry screen

A separate Geofabrik Western Zone extract dated 2026-12-14 was screened around the project survey coordinate (approximately 21.1458, 79.0882). The file was downloaded from the Geofabrik regional PBF endpoint and has SHA-256 `bd836b3b857868ab07e418c87a61287041e10bdf9da2379b715b9fa03d315c9c`.

At that coordinate, the extract places road geometry within about one metre, but the mapped topology differs from Figure 1. The local secondary-road geometry includes OSM way 503491203, tagged `junction=roundabout`, and nearby one-way segments tagged `name=Flyover` and `bridge=yes`. No `highway=traffic_signals` node was found within 180 metres of the approximate survey coordinate. The nearest such node in the screened area was about 729 metres away. PBF object metadata dates way 503491203 to 2022-12-15 and the nearby Flyover way 766186127 to 2024-09-18. These are last-edit timestamps, not proof of when the study intersection changed. These findings are specific to this Geofabrik snapshot and are not interchangeable with the separate Overpass candidate reviewed on 2026-12-14, for which the recorded nearest mapped signal was 1,253.7 metres away.

This comparison indicates that road proximity is insufficient to identify the study junction. The present-day extract does not show the same four-arm, at-grade signal geometry as the published site map at the approximate survey point. The mismatch may reflect map changes after data collection, an offset in the approximate point, or differences between the study diagram and mapped road topology. The object timestamps do not establish which explanation is correct.

## Decision

Keep the Mhalgi network and signal timings isolated from production. Do not place the four published green durations on the nearby roundabout or flyover connections. Before using the field timings in SUMO, obtain a georeferenced junction plan or current signal-controller plan, identify the four stop lines and permitted movements, and document the yellow/all-red intervals. Then rerun the candidate route and signal checks against that matched geometry.

This review does not change the production network, route demand, signal configuration, or model outputs. OpenStreetMap data is © OpenStreetMap contributors and is available under the Open Database License.

## Sources

- Mattungal VS, Vanajakshi LD (2025), [An analytical delay model for multi-class and lane-free traffic condition](https://doi.org/10.1371/journal.pone.0319325), PLOS ONE 20(2): e0319325. See Figure 1 and Supporting Information S1.
- Geofabrik, [Western Zone OpenStreetMap extract](https://download.geofabrik.de/asia/india/western-zone.html), retrieved 2026-12-14. The checksum above identifies the screened PBF snapshot.

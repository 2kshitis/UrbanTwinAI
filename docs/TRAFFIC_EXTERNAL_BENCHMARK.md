# UrbanTwinAI - External Traffic Benchmark

## Objective

Assess the plausibility of simulated traffic speeds
using published real-world traffic survey measurements
from Nagpur.

## External Data Source

- Source: iRASTE Nagpur Detailed Report 2024
- Publisher source:
  https://www.inai.ai/img/docs/iraste-nagpur/iRASATE-Detailed-Report.pdf
- Survey coordinates: Table 4.4
- Observed car speeds: Table 4.8
- PDF pages: 105 and 110-112

## Dataset Summary

- Published survey locations selected: 21
- Digital twin road segments: 2811
- Passenger-access road segments: 2314
- Spatially matched locations: 2
- Unmatched locations: 19
- Candidate road segments: 48
- Geographic match rate: 9.52 percent

## Methodology

- Coordinate system: WGS84
- Projected CRS: EPSG:32644
- Matching radii: 10, 25 and 50 metres
- Independent simulation seed: 2026
- Traffic scenarios: 6
- Total descriptive comparisons: 36
- Speed aggregation: sampledSeconds-weighted mean

## Results

| Radius | MAE km/h | RMSE km/h | Bias km/h |
|--------|----------|-----------|-----------|
| 10 m   | 17.185   | 22.098    | -15.137   |
| 25 m   | 23.791   | 25.389    | -7.715    |
| 50 m   | 27.486   | 28.310    | -3.868    |

## Findings

- The 10-metre matching radius produced the lowest
  descriptive benchmark error.
- Afternoon simulation speeds were relatively close
  to published car spot speeds at both locations.
- Rush-hour scenarios exhibited very low speeds.
- Results were sensitive to spatial matching radius.
- Some configured road speed limits require review.

## Limitations

- Only two survey locations matched the pilot network.
- Spatial candidates are not confirmed survey segments.
- Observed car spot speeds and simulated segment speeds
  are different measurement types.
- Survey timestamps and directions were not matched.
- The 36 comparisons reuse two observed reference values
  and are not independent real-world observations.
- Scenario-specific ground truth is unavailable.
- The model has not been validated against real-world
  five-minute forecasting targets.

## Reproducible survey-location coverage audit

The coordinate inventory in [`iraste_survey_locations.csv`](../simulation/traffic/data/external/iraste_survey_locations.csv) transcribes the 25 survey-location rows and CTVC/PVC/spot-speed flags in iRASTE Table 4.4 ([PDF page 105](https://www.inai.ai/img/docs/iraste-nagpur/iRASATE-Detailed-Report.pdf#page=105)). Recompute each location's nearest road and 10 m, 25 m, and 50 m proximity counts with:

```bash
python simulation/traffic/scripts/audit_survey_coverage.py
```

This screening script measures point-to-LineString distances in a local equirectangular projection and prints the current network bounds. Its proximity results do not establish that the same surveyed approach or direction is represented by a mapped edge. It does not change the road network, traffic demand, or model.

A point-to-segment scan of the current 2,811-road GeoJSON against the 25 coordinate rows found two sites within 50 m: Mayo Square (about 6.2 m; CTVC available) and Jhansi Rani Square (2) (about 1.8 m; spot-speed only, no CTVC). Mhalgi Nagar Square is about 3.51 km from the nearest mapped road. Thus only one CTVC location is directly close to this network; the other CTVC-flagged locations in the coordinate inventory fall outside the 50 m screen. These are geographic proximity results, not validation of the simulated approach or direction.

## Configured road-speed audit

A read-only audit of `frontend/public/data/traffic_roads.geojson` found 2,811 mapped road segments. The exported `speed_limit_kmh` field is treated as a configured reference speed for review, not as a verified legal or observed speed.

| OSM road class | Segments | At least 80 km/h | Nonempty OSM maxspeed tag |
|---|---:|---:|---:|
| Primary | 80 | 80 | 0 |
| Secondary | 382 | 334 | 48 |
| Trunk | 94 | 61 | 33 |
| Residential | 1,295 | 0 | 0 |
| All classes | 2,811 | 475 | 89 |

The 80 km/h value is an audit threshold only, not a recommended or legal speed. The tag count includes nonempty OSM values and does not establish that each value is numeric, current, or applicable to the simulated direction. These flags identify records for manual source review; they do not validate the underlying road speeds. The audit is reproducible with [`audit_road_speeds.py`](../simulation/traffic/scripts/audit_road_speeds.py). Experimental class caps in [`calibrate_reference_speeds.py`](../simulation/traffic/scripts/calibrate_reference_speeds.py) must remain separate from the baseline until independently checked against local evidence.

## Historical traffic-volume evidence

The iRASTE report includes classified traffic-volume counts from 12-hour videography surveys (08:00–20:00) at 21 Nagpur blackspot locations. Table 4.4 lists survey coordinates, and Table 4.6 reports 12-hour vehicle-class totals and passenger-car units (PCUs) by location. Table 3.1 aggregates the survey sites: 1,208,653 vehicles and 792,091 PCUs; its reported hourly peaks are 64,359 vehicles / 73,292 PCUs from 11:00–12:00 and 76,915 vehicles / 69,861 PCUs from 19:00–20:00.

Sources: [Table 3.1](https://www.inai.ai/img/docs/iraste-nagpur/iRASATE-Detailed-Report.pdf#page=50), [Table 4.4](https://www.inai.ai/img/docs/iraste-nagpur/iRASATE-Detailed-Report.pdf#page=105), and [Table 4.6](https://www.inai.ai/img/docs/iraste-nagpur/iRASATE-Detailed-Report.pdf#page=106).

These are historical survey summaries, not a downloadable interval feed. The 12-hour totals and two aggregate peak-hour values may support a coarse demand-plausibility check after the source tables are extracted and their site coverage and counting denominators are checked. They do not provide five-minute observations, direction-specific road-segment speeds, or independent validation of the five-minute forecast.

## Local intersection field dataset for future expansion

The open-access PLOS ONE supporting spreadsheet publishes 26 observed signal-cycle rows for Approach 1 at Mhalgi Nagar Square during the 10:00–11:00 AM peak period. Each row reports approach demand in vehicles per hour and average delay in seconds per passenger-car equivalent. The signal cycle is 125 seconds, with 32 seconds of green for the selected approach. The source does not provide per-cycle wall-clock timestamps or raw vehicle counts.

The extracted rows are preserved in [`mhalgi_nagar_approach1_field_cycles.csv`](../simulation/traffic/data/external/mhalgi_nagar_approach1_field_cycles.csv), with field definitions and attribution in its [README](../simulation/traffic/data/external/README.md). The iRASTE Nagpur report lists the site at 21.10766° N, 79.11961° E (Table 4.4, [PDF page 105](https://www.inai.ai/img/docs/iraste-nagpur/iRASATE-Detailed-Report.pdf#page=105)). That point lies outside the current traffic GeoJSON extent (79.049196–79.114818° E, 21.130595–21.164306° N); its nearest mapped vertex is approximately 3.5 km away. It therefore cannot be joined to the current network as a segment-level validation target. Treat it as a reference for a future network-coverage expansion and local intersection calibration only.

Source: [Mattungal and Vanajakshi, PLOS ONE (2025)](https://doi.org/10.1371/journal.pone.0319325), [supporting spreadsheet](https://doi.org/10.1371/journal.pone.0319325.s001). The article is open access under CC BY.

## Future Calibration

- Obtain timestamped road-level traffic observations.
- Review configured road speed limits.
- Investigate excessive rush-hour congestion.
- Calibrate traffic demand and signal timings.
- Expand geographical survey coverage.
- Evaluate forecasting performance on independent
  real-world observations.

## Validation Status

External benchmark study: Completed.
Simulation calibration: Pending.
Real-world forecasting validation: Not established.

The model's real_world_validated flag remains false.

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

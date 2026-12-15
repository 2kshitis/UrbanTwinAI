# UrbanTwinAI Traffic AI Model Card

## Current Runtime Artifact

The forecast API currently loads the Random Forest `2.0.0-candidate` package identified by `models/traffic/manifest.json`. Its seed-2027 evaluation covers 342,413 held-out SUMO records, with 83.06% accuracy, 67.12% Macro F1 and 68.86% balanced accuracy. The persistence baseline reports 81.94% accuracy, 63.68% Macro F1 and 64.06% balanced accuracy. The candidate passes the simulation-only scenario quality gate.

The LightGBM 1.0 results below document the earlier seed-2026 independent test. They are a historical baseline, not metrics for the current Random Forest artifact. Neither model has established real-world forecasting accuracy.


## Model Information

- Algorithm: LightGBM
- Model version: 1.0.0
- Task: Multiclass congestion classification
- Input features: 56
- Forecast horizon: 5 minutes
- Training source: SUMO simulated traffic
- Training seed: 123
- Independent test seed: 2026

## Dataset Partitioning

| Dataset | Records |
|---|---:|
| Training | 332208 |
| Validation | 14944 |
| Independent testing | 329327 |
| Total | 676479 |

Dataset partitioning separates simulation runs
between training, validation and independent testing.

## Model Selection

| Algorithm | Validation Accuracy | Macro F1 |
|---|---:|---:|
| Random Forest | 71.24% | 69.44% |
| XGBoost | 71.33% | 69.61% |
| LightGBM | 71.63% | 69.90% |

LightGBM was selected based on validation Macro F1.

## Independent Test Performance

| Metric | Persistence Baseline | LightGBM |
|---|---:|---:|
| Accuracy | 83.23% | 83.86% |
| Macro F1 | 67.61% | 70.46% |
| Weighted F1 | 83.44% | 84.50% |
| Balanced accuracy | 68.20% | 72.56% |

Independent test Macro F1 improved by
approximately 2.85 percentage points.

## Class-Level Performance

| Class | Precision | Recall | F1 |
|---|---:|---:|---:|
| Free Flow | 0.68 | 0.74 | 0.71 |
| Moderate | 0.48 | 0.56 | 0.52 |
| Heavy | 0.61 | 0.68 | 0.64 |
| Severe | 0.98 | 0.92 | 0.95 |

## Intended Use

- Urban traffic simulation
- Congestion forecasting research
- Digital twin visualization
- Traffic scenario analysis
- Academic and engineering demonstrations

## Limitations

- Training and testing use simulated traffic.
- Real-world forecasting accuracy is not established.
- Class probabilities are not calibrated.
- Moderate congestion is harder to classify.
- Performance varies across traffic scenarios.
- The model does not outperform persistence
  in every individual scenario.
- Missing road observations do not imply free flow.
- Forecasts are conditional on available observations.
- Simulation calibration requires further research.

## External Validation

An external traffic benchmarking study was completed
using published Nagpur traffic measurements.

This study does not establish real-world forecasting
accuracy.

See TRAFFIC_EXTERNAL_BENCHMARK.md.

## Validation Status

real_world_validated: false

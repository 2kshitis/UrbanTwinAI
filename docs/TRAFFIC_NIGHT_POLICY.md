# Night-time prediction policy

The forest fell behind persistence on the seed-2029 night scenario. At night only, if the highest uncalibrated forest score is below 0.5, the forecast uses the observed current class. Forecast responses identify the method in `prediction_source`. The class scores remain forest outputs. TreeSHAP explains the forest score for the selected class and does not explain the persistence decision. Other scenarios use the forest unchanged.

The 0.5 threshold was selected after inspecting seed 2029, making that seed a development set. Seeds 2027, 2028 and 2030 had already been inspected before choosing the policy. Seed 2031 was generated after the policy was fixed and is a separate simulation check. All use the same SUMO network and model. One unseen seed is limited evidence and none establish accuracy on real traffic.

| Seed | Role | Night forest macro-F1 | Night policy macro-F1 | Night persistence macro-F1 | Policy gate |
|---|---|---:|---:|---:|---|
| 2027 | Previously inspected | 53.60% | 54.76% | 52.48% | Pass |
| 2028 | Previously inspected | See original report | 51.73% | 49.06% | Pass |
| 2029 | Threshold selection | 50.78% | 52.12% | 51.30% | Pass |
| 2030 | Previously inspected | See original report | 53.35% | 50.42% | Pass |
| 2031 | New simulation check | 52.23% | 52.06% | 50.95% | Pass |

The fresh-seed night result declined by 0.17 percentage points compared with the forest alone, although it remained above persistence. The severe class had 81 target observations, and the policy identified 18 of them (22.22% recall). The model remains unsuitable for claims of real-world forecasting performance. Per-road observations are correlated, so rows should not be treated as independent experiments.

## Reproduction

Use the pinned model and calibrated SUMO network, generate six 14,400-second scenarios with `ai_engine.traffic.generate_simulations`, then run the repository's `consolidate_dataset` and `feature_engineering` modules. The six metadata files must identify the requested seed and network digest in `models/traffic/manifest.json`. Run the policy evaluator on the resulting parquet and feature metadata.

```bash
python -m ai_engine.traffic.evaluate_policy \
  --data bench-2031/features.parquet \
  --metadata bench-2031/features.json \
  --seed 2031 \
  --output bench-2031/policy-evaluation.json
python -m ai_engine.traffic.quality_gate bench-2031/policy-evaluation.json
```

The existing compact fresh evaluation workflow checks the generated input metadata, applies the same policy, and gates its report. Its historical artifact inputs may have expired and may need regenerating. The committed evaluation corresponds to seed 2027 with the policy applied. Threshold selection and scenario checks must stay separate from future unseen evaluation seeds.

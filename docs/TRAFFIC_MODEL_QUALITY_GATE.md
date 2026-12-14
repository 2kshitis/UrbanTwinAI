# Traffic model candidate quality gate

The fresh-seed evaluation workflow runs `ai_engine.traffic.quality_gate` after producing its report. The gate blocks a candidate when any required scenario is missing, overall macro-F1 does not exceed the persistence baseline, overall balanced accuracy regresses by more than 0.001, or any required scenario's macro-F1 regresses by more than 0.001.

The tolerance allows for small floating-point variation. All six current replay scenarios are required: early morning, morning rush, afternoon, evening rush, night, and variable demand.

Run the same checks against the committed report with:

```bash
python -m ai_engine.traffic.quality_gate models/traffic/evaluation.json
```

This gate compares predictions with persistence on held-out SUMO simulations. It does not set a real-world readiness threshold, test live traffic, or certify the low-recall classes. Reports and the API must continue to state `real_world_validated: false` until field data supports that claim.

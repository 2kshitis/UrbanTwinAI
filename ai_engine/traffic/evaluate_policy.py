"""Evaluate the forecast policy on an existing engineered SUMO parquet dataset."""
import argparse
import hashlib
import json
from pathlib import Path
import joblib
import numpy as np
import pandas as pd
from sklearn.metrics import accuracy_score, balanced_accuracy_score, classification_report, confusion_matrix, f1_score
from .prediction_policy import select_predictions, NIGHT_FALLBACK_THRESHOLD
from .quality_gate import REQUIRED_SCENARIOS, evaluate_promotion

ROOT = Path(__file__).resolve().parents[2]


def run(data, metadata, seed, output):
    package = ROOT / 'models/traffic'
    manifest = json.loads((package / 'manifest.json').read_text())
    model_path = package / manifest['model_file']
    if hashlib.sha256(model_path.read_bytes()).hexdigest() != manifest['sha256']:
        raise ValueError('Model digest mismatch')
    model = joblib.load(model_path)
    model.n_jobs = 1
    features = json.loads(metadata.read_text())['model_features']
    if features != list(model.feature_names_in_) or list(model.classes_) != [0, 1, 2, 3]:
        raise ValueError('Feature order or class mismatch')
    frame = pd.read_parquet(data)
    if set(frame.seed) != {seed} or set(frame.scenario) != REQUIRED_SCENARIOS or frame.simulation_id.nunique() != 6:
        raise ValueError('Dataset must contain six scenarios from the requested seed')
    scores = model.predict_proba(frame[features].astype('float32'))
    predicted = scores.argmax(axis=1)
    fallback = np.zeros(len(frame), dtype=bool)
    for scenario in REQUIRED_SCENARIOS:
        mask = (frame.scenario == scenario).to_numpy()
        predicted[mask], fallback[mask] = select_predictions(scores[mask], frame.loc[mask, 'current_class'].to_numpy(), scenario)
    frame['prediction'] = predicted
    frame['fallback'] = fallback
    def metrics(y, p):
        return {'accuracy': float(accuracy_score(y, p)), 'macro_f1': float(f1_score(y, p, labels=[0, 1, 2, 3], average='macro', zero_division=0)), 'balanced_accuracy': float(balanced_accuracy_score(y, p))}
    def section(group):
        y, p = group.target_class, group.prediction
        return {'records': len(group), 'candidate': metrics(y, p), 'persistence': metrics(y, group.current_class),
                'confusion_matrix': confusion_matrix(y, p, labels=[0, 1, 2, 3]).tolist(),
                'class_report': classification_report(y, p, labels=[0, 1, 2, 3], output_dict=True, zero_division=0),
                'persistence_fallbacks': int(group.fallback.sum())}
    result = {'seed': seed, 'model': 'rf_60_14', 'model_sha256': manifest['sha256'],
              'network_sha256': manifest['network_sha256'], 'prediction_policy': 'night_persistence_below_0.5',
              'policy_threshold': NIGHT_FALLBACK_THRESHOLD, 'overall': section(frame),
              'scenarios': {str(k): section(v) for k, v in frame.groupby('scenario', observed=True)},
              'real_world_validated': False}
    result['beats_persistence_macro_f1'] = bool(result['overall']['candidate']['macro_f1'] > result['overall']['persistence']['macro_f1'])
    gate = evaluate_promotion(result)
    output.write_text(json.dumps(result, indent=2) + '\n')
    print(json.dumps({'seed': seed, 'status': gate['status'], 'failures': gate['failures'],
                      'overall': result['overall']['candidate'], 'night': result['scenarios']['night']['candidate'],
                      'night_persistence': result['scenarios']['night']['persistence']}, indent=2))
    return gate['status'] == 'passed'


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--data', type=Path, required=True)
    parser.add_argument('--metadata', type=Path, required=True)
    parser.add_argument('--seed', type=int, required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    return 0 if run(args.data, args.metadata, args.seed, args.output) else 1


if __name__ == '__main__':
    raise SystemExit(main())

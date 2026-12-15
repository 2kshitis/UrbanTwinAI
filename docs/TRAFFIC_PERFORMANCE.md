# UrbanTwinAI Traffic AI Performance Report

## 1. Objective

Optimize traffic forecasting for resource-constrained
deployment while preserving prediction correctness.

## 2. Benchmark Environment

- Docker container
- CPU allocation: 1 CPU
- Memory limit: 512 MiB
- Traffic model: LightGBM
- Forecast horizon: 5 minutes
- Maximum tested concurrency: 10 workers

## 3. Optimization History

| Version | Improvement |
|---|---|
| v1.0 | Original inference engine |
| v1.1 | Minute-based Parquet row groups |
| v1.2 | Numerical thread optimization |
| v1.3 | Bounded prediction caching |
| v1.4 | Serialized JSON response caching |
| v1.5 | Optimized row processing and serialization |

## 4. Mixed Workload Performance

100 requests using 10 concurrent workers.

| Version | Average latency | P95 latency | Throughput |
|---|---:|---:|---:|
| v1.3 | 573 ms | 1102 ms | 16.83 req/s |
| v1.4 | 336 ms | 684 ms | 28.62 req/s |
| v1.5 | 275 ms | 608 ms | 35.23 req/s |

The final version reduced average mixed-workload
latency by approximately 52% compared with v1.3.

## 5. Uncached Performance Validation

Three repeated tests using 10 concurrent workers
and 100 unique requests per test.

| Run | Success | Average latency | P95 latency |
|---|---:|---:|---:|
| 1 | 100/100 | 777 ms | 937 ms |
| 2 | 100/100 | 822 ms | 1484 ms |
| 3 | 100/100 | 775 ms | 1002 ms |

Combined average latency: approximately 791 ms.

All three runs recorded zero prediction cache hits.

## 6. Resource Utilization

- Container memory limit: 512 MiB
- Recorded peak cgroup memory: 394.43 MiB
- Peak memory utilization: 77.04%
- Remaining peak memory headroom: 117.57 MiB
- Out-of-memory events: 0
- Container restarts: 0

## 7. Prediction Correctness

The optimization preserved prediction outputs
across 42 scenario-minute regression comparisons,
excluding inference timing metadata.

## 8. Acceptance Criteria

| Criterion | Target | Result |
|---|---|---|
| Request success | 100% | Passed |
| Average latency | Below 1 second | Passed |
| P95 latency | Below 2 seconds | Passed |
| Peak memory | Below 90% | Passed |
| OOM events | Zero | Passed |

## 9. Limitations

Benchmarks were performed in a controlled local
Docker environment.

The mixed workload is synthetic and does not
represent measured production user behavior.

Performance above 10 concurrent workers has
not been established.

Public Render deployment performance has not
been independently load-tested.

The optimized replay package uses additional
disk storage to improve runtime efficiency.

## 10. Reproduction

Benchmark scripts are available in:

- tests/performance/traffic_load_test.py
- tests/performance/traffic_mixed_load_test.py

Original benchmark evidence is preserved in:

- docs/benchmarks/traffic/

## Low-volume production smoke check

A bounded check against the live Render deployment was run on December 15, 2026. Two concurrent workers made 12 read-only forecast requests in total, with one request for each of the six scenarios per worker at minute 60. No retries were made.

- HTTP 200 and a ready forecast payload: 12 of 12
- Total elapsed time: 68.379 seconds
- Mean per-request latency: 11.395 seconds
- P95 per-request latency: 41.929 seconds

The two afternoon requests were about 41.9 seconds each. The other ten were about 4.5–5.7 seconds. This small run is a smoke check only. It does not measure service capacity or establish representative production performance. Public load testing remains pending.

Render app logs show the forecast instance completed application startup at 14:39:22.546 UTC. The two afternoon responses completed at 14:39:27.742 UTC, and subsequent scenario responses completed about five seconds apart. This timing is consistent with the long client wait being mostly service startup or wake-up time. The logs do not record request arrival times or phase-level timings, so the startup delay cannot be quantified separately from forecast execution. The live result should not be treated as evidence that the afternoon model inference itself takes 42 seconds.

import argparse
import json
import math
import random
import statistics
import time

from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from urllib.request import urlopen

import os
BASE_URL = os.getenv("URBANTWINAI_BASE_URL", "http://127.0.0.1:8080").rstrip("/")

SCENARIOS = [
    "afternoon",
    "early_morning",
    "evening_rush",
    "morning_rush",
    "night",
    "variable_demand"
]


def build_workload(mode, requests):

    rng = random.Random(2026)

    hot = [(scenario, 60) for scenario in SCENARIOS]

    unique = [
        (scenario, minute)
        for scenario in SCENARIOS
        for minute in range(1, 236)
        if minute != 60
    ]

    rng.shuffle(unique)

    if mode == "warm":
        return [
            hot[i % len(hot)]
            for i in range(requests)
        ]

    if mode == "unique":
        if requests > len(unique):
            raise ValueError("Too many unique requests")
        return unique[:requests]

    repeated_count = int(requests * 0.7)
    unique_count = requests - repeated_count

    if unique_count > len(unique):
        raise ValueError("Too many unique requests")

    workload = [
        rng.choice(hot)
        for _ in range(repeated_count)
    ]

    workload.extend(unique[:unique_count])

    rng.shuffle(workload)

    return workload


def request_forecast(item):

    scenario, minute = item

    url = (
        f"{BASE_URL}/api/v1/traffic/ai/forecast"
        f"?scenario={scenario}&minute={minute}"
    )

    start = time.perf_counter()

    try:
        with urlopen(url, timeout=60) as response:
            data = json.load(response)

            assert response.status == 200
            assert data["status"] == "ready"
            assert data["scenario"] == scenario
            assert data["minute"] == minute
            assert data["forecast_minute"] == minute + 5

            assert data["observed_roads"] > 0

            assert (
                len(data["predictions"])
                == data["observed_roads"]
            )

            assert (
                sum(data["distribution"].values())
                == data["observed_roads"]
            )

        return {
            "success": True,
            "latency": time.perf_counter() - start,
            "cache_hit": data["inference_ms"] == 0.0,
            "error": None
        }

    except Exception as exc:

        return {
            "success": False,
            "latency": time.perf_counter() - start,
            "cache_hit": False,
            "error": f"{scenario}/{minute}: {exc!r}"
        }


def percentile(values, percent):

    ordered = sorted(values)

    index = max(
        0,
        math.ceil(percent / 100 * len(ordered)) - 1
    )

    return ordered[index]


def run_test(mode, users, requests):

    workload = build_workload(mode, requests)

    print("=" * 60)
    print("URBANTWINAI - ADVANCED LOAD BENCHMARK")
    print("=" * 60)

    print("Workload:", mode)
    print("Concurrent workers:", users)
    print("Total requests:", requests)
    print("Distinct forecast keys:", len(set(workload)))

    start = time.perf_counter()

    with ThreadPoolExecutor(max_workers=users) as pool:

        results = list(
            pool.map(request_forecast, workload)
        )

    elapsed = time.perf_counter() - start

    successful = [
        r for r in results if r["success"]
    ]

    failed = [
        r for r in results if not r["success"]
    ]

    hits = sum(r["cache_hit"] for r in successful)

    misses = len(successful) - hits

    latencies = [
        r["latency"] for r in successful
    ]

    print("\n===== RESULTS =====")

    print("Successful requests:", len(successful))
    print("Failed requests:", len(failed))
    print(f"Success rate: {len(successful)/requests*100:.2f}%")
    print(f"Duration: {elapsed:.3f}s")
    print(f"Throughput: {requests/elapsed:.2f} req/s")

    print("\n===== CACHE PERFORMANCE =====")

    print("Cache hits:", hits)
    print("Cache misses:", misses)

    if successful:

        print(f"Cache hit rate: {hits/len(successful)*100:.2f}%")

    if latencies:

        print("\n===== LATENCY =====")

        print(f"Minimum: {min(latencies):.3f}s")
        print(f"Average: {statistics.mean(latencies):.3f}s")
        print(f"Median: {statistics.median(latencies):.3f}s")
        print(f"P95: {percentile(latencies, 95):.3f}s")
        print(f"P99: {percentile(latencies, 99):.3f}s")
        print(f"Maximum: {max(latencies):.3f}s")

    if failed:

        print("\n===== ERRORS =====")

        for error, count in Counter(
            r["error"] for r in failed
        ).items():
            print(count, error)

        raise SystemExit(1)

    print("\nALL ADVANCED LOAD TESTS PASSED")


if __name__ == "__main__":

    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--mode",
        choices=["warm", "mixed", "unique"],
        default="mixed"
    )

    parser.add_argument(
        "--users",
        type=int,
        default=5
    )

    parser.add_argument(
        "--requests",
        type=int,
        default=50
    )

    args = parser.parse_args()

    if args.users < 1 or args.requests < 1:
        parser.error("Values must be positive")

    run_test(
        args.mode,
        args.users,
        args.requests
    )

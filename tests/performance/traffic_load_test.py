import argparse
import json
import math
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


def request_forecast(index):
    scenario = SCENARIOS[index % len(SCENARIOS)]

    url = (
        f"{BASE_URL}/api/v1/traffic/ai/forecast"
        f"?scenario={scenario}&minute=60"
    )

    start = time.perf_counter()

    try:
        with urlopen(url, timeout=60) as response:
            data = json.load(response)

            if response.status != 200:
                raise RuntimeError(
                    f"HTTP {response.status}"
                )

            if data.get("status") != "ready":
                raise RuntimeError(
                    "Forecast not ready"
                )

            if data.get("observed_roads", 0) <= 0:
                raise RuntimeError(
                    "No observed roads"
                )

        return {
            "success": True,
            "scenario": scenario,
            "latency": time.perf_counter() - start,
            "error": None
        }

    except Exception as exc:
        return {
            "success": False,
            "scenario": scenario,
            "latency": time.perf_counter() - start,
            "error": str(exc)
        }


def percentile(values, percent):
    ordered = sorted(values)

    index = max(
        0,
        math.ceil(percent / 100 * len(ordered)) - 1
    )

    return ordered[index]


def run_test(users, requests):
    print("=" * 65)
    print("URBANTWINAI - CONCURRENT LOAD TEST")
    print("=" * 65)

    print("Concurrent workers:", users)
    print("Total requests:", requests)

    start = time.perf_counter()

    with ThreadPoolExecutor(
        max_workers=users
    ) as executor:
        results = list(
            executor.map(
                request_forecast,
                range(requests)
            )
        )

    elapsed = time.perf_counter() - start

    successful = [
        result for result in results
        if result["success"]
    ]

    failed = [
        result for result in results
        if not result["success"]
    ]

    latencies = [
        result["latency"]
        for result in successful
    ]

    print("\n===== TEST RESULTS =====")
    print("Successful requests:", len(successful))
    print("Failed requests:", len(failed))
    print(
        f"Success rate: "
        f"{100 * len(successful) / requests:.2f}%"
    )
    print(f"Total duration: {elapsed:.3f}s")
    print(
        f"Requests per second: "
        f"{requests / elapsed:.2f}"
    )
    print(
        f"Successful requests per second: "
        f"{len(successful) / elapsed:.2f}"
    )

    if latencies:
        print("\n===== SUCCESSFUL REQUEST LATENCY =====")
        print(f"Minimum: {min(latencies):.3f}s")
        print(
            f"Average: "
            f"{statistics.mean(latencies):.3f}s"
        )
        print(
            f"Median: "
            f"{statistics.median(latencies):.3f}s"
        )
        print(f"P95: {percentile(latencies, 95):.3f}s")
        print(f"P99: {percentile(latencies, 99):.3f}s")
        print(f"Maximum: {max(latencies):.3f}s")

    if failed:
        print("\n===== ERRORS =====")

        errors = Counter(
            result["error"]
            for result in failed
        )

        for error, count in errors.items():
            print(f"{count} | {error}")

    print("\n===== FINAL STATUS =====")

    if failed:
        print("LOAD TEST FAILED")
        raise SystemExit(1)

    print("ALL REQUESTS PASSED")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()

    parser.add_argument(
        "--users",
        type=int,
        default=1
    )

    parser.add_argument(
        "--requests",
        type=int,
        default=10
    )

    args = parser.parse_args()

    if args.users < 1 or args.requests < 1:
        parser.error("Values must be positive")

    run_test(args.users, args.requests)

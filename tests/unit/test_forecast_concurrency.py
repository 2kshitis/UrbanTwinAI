from concurrent.futures import ThreadPoolExecutor
from threading import Event

from ai_engine.traffic import inference as ai


def test_cached_forecast_does_not_wait_for_unrelated_inference(monkeypatch):
    started, release = Event(), Event()

    def build(scenario, minute):
        if minute == 61:
            started.set()
            assert release.wait(5)
        return str(minute).encode(), None

    monkeypatch.setattr(ai, "_build_forecast", build)
    ai.clear_forecast_cache()
    try:
        with ThreadPoolExecutor(2) as pool:
            ai.predict_frame_json("morning_rush", 60)
            cold = pool.submit(ai.predict_frame_json, "morning_rush", 61)
            try:
                assert started.wait(2)
                warm = pool.submit(ai.predict_frame_json, "morning_rush", 60)
                assert warm.result(timeout=2) == b"60"
            finally:
                release.set()
            assert cold.result() == b"61"
    finally:
        ai.clear_forecast_cache()

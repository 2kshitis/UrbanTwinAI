"""Offline checks for the SUMO simulation orchestration helpers."""
import threading
import unittest
from pathlib import Path
from unittest.mock import patch

from ai_engine.traffic import generate_simulations as generator


class SimulationGeneratorTests(unittest.TestCase):
    def test_import_does_not_require_a_local_sumo_installation(self):
        self.assertTrue(callable(generator.generate))

    def test_missing_sumo_components_are_reported_at_runtime(self):
        with patch.object(Path, "is_file", return_value=False):
            with self.assertRaisesRegex(FileNotFoundError, "Required SUMO component"):
                generator.validate_sumo_installation()

    def test_parallel_scenarios_run_independently(self):
        barrier = threading.Barrier(2)

        def finish_together(*_args):
            barrier.wait(timeout=3)

        selected = [("morning_rush", 1.5), ("evening_rush", 1.2)]
        with patch.object(generator, "generate", side_effect=finish_together) as generate:
            generator.run_scenarios(selected, seed=123, duration=60, workers=2)

        self.assertEqual(generate.call_count, 2)
        self.assertEqual(
            [call.args for call in generate.call_args_list],
            [("morning_rush", 1.5, 123, 60), ("evening_rush", 1.2, 123, 60)],
        )

    def test_default_scenario_execution_is_sequential(self):
        selected = [("early_morning", 8.0), ("night", 12.0)]
        with patch.object(generator, "generate") as generate:
            generator.run_scenarios(selected, seed=42, duration=60)

        self.assertEqual(
            [call.args for call in generate.call_args_list],
            [("early_morning", 8.0, 42, 60), ("night", 12.0, 42, 60)],
        )


if __name__ == "__main__":
    unittest.main()

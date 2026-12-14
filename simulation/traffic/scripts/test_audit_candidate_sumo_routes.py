"""Offline tests for directed SUMO route validation."""
import tempfile
import unittest
from pathlib import Path

from audit_candidate_sumo_routes import audit_routes


class CandidateRouteAuditTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        self.network = self.root / "candidate.net.xml"
        self.routes = self.root / "candidate.rou.xml"
        self.network.write_text(
            """<net>
              <edge id="e1" from="n1" to="n2"/>
              <edge id="e2" from="n2" to="n3"/>
              <edge id="e3" from="n4" to="n5"/>
              <edge id=":i0" function="internal" from="n2" to="n2"/>
              <connection from="e1" to="e2" via=":i0"/>
            </net>""",
            encoding="utf-8",
        )

    def tearDown(self):
        self.temp.cleanup()

    def test_routed_vehicle_passes_when_edges_and_turn_are_valid(self):
        self.routes.write_text(
            '<routes><vehicle id="v1"><route edges="e1 e2"/></vehicle></routes>',
            encoding="utf-8",
        )
        result = audit_routes(self.network, self.routes, expected_vehicles=1)
        self.assertEqual(result["status"], "pass")
        self.assertEqual(result["valid_vehicles"], 1)
        self.assertEqual(result["route_coverage"], 1.0)
        self.assertEqual(result["network_edges"], 3)

    def test_disconnected_turn_fails(self):
        self.routes.write_text(
            '<routes><vehicle id="v1"><route edges="e1 e3"/></vehicle></routes>',
            encoding="utf-8",
        )
        result = audit_routes(self.network, self.routes)
        self.assertEqual(result["status"], "fail")
        self.assertEqual(result["disconnected_turns"], 1)
        self.assertEqual(result["invalid_vehicles"], 1)

    def test_unknown_edge_and_missing_route_are_reported(self):
        self.routes.write_text(
            '<routes><vehicle id="v1"><route edges="e1 missing"/></vehicle>'
            '<vehicle id="v2"/></routes>',
            encoding="utf-8",
        )
        result = audit_routes(self.network, self.routes, expected_vehicles=2)
        self.assertEqual(result["status"], "fail")
        self.assertEqual(result["missing_edge_references"], 1)
        self.assertEqual(result["missing_routes"], 1)
        self.assertEqual(result["valid_vehicles"], 0)

    def test_route_distribution_is_supported(self):
        self.routes.write_text(
            '<routes><vehicle id="v1"><routeDistribution>'
            '<route edges="e1 e2" probability="1"/>'
            '</routeDistribution></vehicle></routes>',
            encoding="utf-8",
        )
        self.assertEqual(audit_routes(self.network, self.routes)["status"], "pass")

    def test_expected_vehicle_mismatch_fails(self):
        self.routes.write_text(
            '<routes><vehicle id="v1"><route edges="e1"/></vehicle></routes>',
            encoding="utf-8",
        )
        result = audit_routes(self.network, self.routes, expected_vehicles=2)
        self.assertEqual(result["status"], "fail")
        self.assertEqual(result["valid_vehicles"], 1)


if __name__ == "__main__":
    unittest.main()

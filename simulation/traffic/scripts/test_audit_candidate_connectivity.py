"""Offline regression tests for candidate topology screening."""
import unittest

from audit_candidate_connectivity import components


class ConnectivityTests(unittest.TestCase):
    def test_shared_junction_connects_ways(self):
        nodes = {str(i): (0, i) for i in range(1, 5)}
        roads = [("a", ["1", "2"]), ("b", ["2", "3", "4"])]
        self.assertEqual(components(nodes, roads), [set(nodes)])

    def test_disconnected_roads(self):
        nodes = {str(i): (0, i) for i in range(1, 5)}
        roads = [("a", ["1", "2"]), ("b", ["3", "4"])]
        self.assertEqual(components(nodes, roads), [{"1", "2"}, {"3", "4"}])

    def test_missing_node_does_not_bridge_segments(self):
        nodes = {"1": (0, 1), "3": (0, 3)}
        self.assertEqual(
            components(nodes, [("a", ["1", "2", "3"])]),
            [{"1"}, {"3"}],
        )

    def test_unused_nodes_excluded(self):
        nodes = {"1": (0, 1), "2": (0, 2), "3": (0, 3)}
        self.assertEqual(components(nodes, [("a", ["1", "2"])]), [{"1", "2"}])

    def test_empty_network(self):
        self.assertEqual(components({}, []), [])


if __name__ == "__main__":
    unittest.main()

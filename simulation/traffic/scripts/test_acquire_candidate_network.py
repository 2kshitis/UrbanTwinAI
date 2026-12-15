"""Offline tests for configurable candidate-network acquisition."""
import argparse
import unittest
from urllib.parse import parse_qs

from acquire_candidate_network import (
    build_request,
    parse_candidate_response,
    parse_endpoint,
)


class EndpointTests(unittest.TestCase):
    def test_accepts_https_overpass_endpoint_and_removes_trailing_slash(self):
        self.assertEqual(
            parse_endpoint("https://overpass.example/api/interpreter/"),
            "https://overpass.example/api/interpreter",
        )

    def test_rejects_non_https_or_ambiguous_urls(self):
        for endpoint in (
            "http://overpass.example/api/interpreter",
            "https://user:pass@overpass.example/api/interpreter",
            "https://overpass.example/api/interpreter?token=secret",
            "https://overpass.example/api/interpreter#fragment",
        ):
            with self.subTest(endpoint=endpoint):
                with self.assertRaises(argparse.ArgumentTypeError):
                    parse_endpoint(endpoint)

    def test_request_uses_selected_endpoint_and_contact_user_agent(self):
        request = build_request(
            "https://overpass.example/api/interpreter",
            '[out:xml];way["highway"](0,0,1,1);out body;',
            "https://github.com/samyak1hub/UrbanTwinAI",
        )

        self.assertEqual(request.full_url, "https://overpass.example/api/interpreter")
        self.assertIn("UrbanTwinAI candidate network research", request.get_header("User-agent"))
        self.assertIn("data", parse_qs(request.data.decode()))


class ResponseTests(unittest.TestCase):
    def test_parses_osm_roads_and_nodes(self):
        raw = b'<osm><node id="1"/><way id="2"><tag k="highway" v="residential"/></way></osm>'

        root, ways, nodes = parse_candidate_response(raw)

        self.assertEqual(root.tag, "osm")
        self.assertEqual(len(ways), 1)
        self.assertEqual(len(nodes), 1)

    def test_includes_overpass_remark_in_incomplete_response_error(self):
        raw = b"<osm><remark>Query timed out in the server.</remark></osm>"

        with self.assertRaisesRegex(ValueError, "Query timed out in the server"):
            parse_candidate_response(raw)

    def test_reports_non_osm_response_detail(self):
        with self.assertRaisesRegex(ValueError, "quota limit"):
            parse_candidate_response(b"<html>quota limit</html>")

    def test_reports_invalid_xml(self):
        with self.assertRaisesRegex(ValueError, "invalid XML"):
            parse_candidate_response(b"<osm>")


if __name__ == "__main__":
    unittest.main()

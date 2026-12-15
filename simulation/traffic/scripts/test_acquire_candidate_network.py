"""Offline tests for configurable candidate-network acquisition."""
import argparse
import unittest
from urllib.parse import parse_qs

from acquire_candidate_network import build_request, parse_endpoint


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


if __name__ == "__main__":
    unittest.main()

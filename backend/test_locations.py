"""Offline contract tests. All numerical fixtures are synthetic and test-only."""

import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import locations
import server
import stations


class Places(unittest.TestCase):
    def setUp(self):
        locations.CACHE.clear()

    @patch("locations.fetch_json")
    def test_duplicate_places_and_country_filter(self, fetch):
        row = dict(name="Example", country_code="IN", feature_code="PPL", latitude=18, longitude=80)
        fetch.return_value = {"results": [
            dict(row, id=1, admin1="A", admin2="North"),
            dict(row, id=2, admin1="B", admin2="South"),
            dict(row, id=3, country_code="BD"),
        ]}
        matches = locations.search("Example")["results"]
        self.assertEqual([p["district"] for p in matches], ["North", "South"])
        self.assertEqual(fetch.call_args.args[1]["countryCode"], "IN")
        self.assertEqual(locations.search("Example")["results"], matches)
        fetch.assert_called_once()

    @patch("locations.fetch_json", return_value={})
    def test_empty_and_invalid(self, fetch):
        self.assertEqual(locations.search("zzzznoresult")["results"], [])
        for invalid in ("", "x", "!!"):
            with self.assertRaises(ValueError):
                locations.search(invalid)
        with self.assertRaises(ValueError):
            locations.coordinates("NaN", "80")

    @patch("locations.fetch_json", side_effect=TimeoutError)
    def test_provider_failure(self, fetch):
        result = locations.search("Wayanad district")
        self.assertTrue(result["limited"])
        self.assertEqual(result["results"][0]["state"], "Kerala")
        with self.assertRaises(locations.Unavailable):
            locations.search("zzzznoresult")
        with self.assertRaises(locations.Unavailable):
            locations.estimate(18, 80)

    @patch("locations.fetch_json")
    def test_weather_preserves_missing_fields_and_zero(self, fetch):
        fetch.return_value = {
            "current_units": {"time": "unixtime", "temperature_2m": "°C", "surface_pressure": "Pa"},
            "current": {"time": 1740000000, "temperature_2m": 0, "surface_pressure": 100000},
        }
        result = locations.estimate(18, 80)
        self.assertEqual(result["temperature"], 0)
        self.assertIsNone(result["humidity"])
        self.assertIsNone(result["pressure"])
        self.assertEqual(fetch.call_args.args[1]["latitude"], 18)

    def test_grid_and_unverified_uploads_never_get_fault_scores(self):
        now = datetime.now(timezone.utc)
        histories = server.simulation(now, "mixed")
        for kw in ({"sites": server.STATIONS}, {"times": [now] * 24}):
            result = server.dashboard(histories, now, **kw)
            self.assertIsNone(result["investigation"])
            self.assertIsNone(result["evidence"])
            self.assertEqual(result["alerts"], [])
            self.assertIsNone(result["stations"][0]["health"])
        self.assertTrue(server.dashboard(histories, now)["alerts"])


class StationFeed(unittest.TestCase):
    now = datetime(2026, 1, 1, tzinfo=timezone.utc)

    def record(self, number, lag=0):
        return {
            "id": str(number), "name": "Test fixture", "comparison_group": "test",
            "lat": 18 + number / 100, "lng": 80, "pressure_basis": "msl",
            "units": {"temperature": "F", "pressure": "Pa", "humidity": "fraction"},
            "observations": [
                {"time": (self.now - timedelta(minutes=i * 10 + lag)).isoformat(),
                 "temperature": 77, "pressure": 100000, "humidity": 0.5}
                for i in range(16)
            ],
        }

    @patch.dict(os.environ, {}, clear=True)
    def test_disabled_provider(self):
        self.assertEqual(stations.nearby(18, 80), {"source": None, "stations": []})

    def test_units_missing_and_stale(self):
        record = self.record(1, 61)
        item = stations.normalize(record, self.now)
        self.assertEqual((item["temperature"], item["pressure"], item["humidity"]), (25, 1000, 50))
        self.assertEqual(item["status"], "Stale")
        self.assertIsNone(stations.assessment(item, []))
        record["observations"] = [{"time": "invalid"}]
        self.assertEqual(stations.normalize(record, self.now)["status"], "Missing")
        record = self.record(1)
        record["units"]["temperature"] = "unknown"
        self.assertEqual(stations.normalize(record, self.now)["status"], "Partial")

    def test_time_alignment_and_peer_requirements(self):
        target, first, second, late = [stations.normalize(self.record(i, lag), self.now)
                                       for i, lag in enumerate((0, 1, 2, 4))]
        self.assertIsNone(stations.assessment(target, [first, late]))
        self.assertIsNotNone(stations.assessment(target, [first, second]))
        second["group"] = "incompatible"
        self.assertIsNone(stations.assessment(target, [first, second]))
        target["samples"].pop(self.now)
        self.assertIsNone(stations.assessment(target, [first, late]))

    @patch.dict(os.environ, {"SKYGUARD_STATION_SOURCE":"Fixture", "SKYGUARD_STATION_URL":"https://example.invalid"})
    @patch("stations.fetch_feed")
    def test_requires_identity_and_coordinates(self, fetch):
        locations.CACHE.clear()
        fetch.return_value = [dict(self.record(1), name=""), dict(self.record(2), lat=None), self.record(3)]
        result = stations.nearby(18, 80)
        self.assertEqual([s["id"] for s in result["stations"]], ["3"])
        self.assertNotIn("samples", result["stations"][0])

"""Read-only interface for a permissioned, normalized station feed."""

import json
import math
import os
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, Request, build_opener

from engine import CHANNELS, detect
from locations import Unavailable, cached, coordinates

RADIUS_KM = 50
FRESH = timedelta(minutes=60)
WINDOW = 16
CONVERSIONS = {
    "temperature": {"C": lambda v: v, "°C": lambda v: v, "K": lambda v: v - 273.15,
                    "F": lambda v: (v - 32) / 1.8},
    "humidity": {"%": lambda v: v, "fraction": lambda v: v * 100},
    "pressure": {"hPa": lambda v: v, "Pa": lambda v: v / 100, "kPa": lambda v: v * 10},
}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, *args):
        return None


def fetch_feed(url):
    endpoint = urlsplit(url)
    if endpoint.scheme != "https" or not endpoint.hostname or endpoint.username or endpoint.query:
        raise Unavailable
    request = Request(url, headers={"Accept": "application/json"})
    token = os.getenv("SKYGUARD_STATION_TOKEN")
    if token:
        request.add_header("Authorization", "Bearer " + token)
    with build_opener(NoRedirect).open(request, timeout=8) as response:
        payload = json.load(response)
    if not isinstance(payload, dict) or not isinstance(payload.get("stations"), list):
        raise Unavailable
    return payload["stations"]


def distance(a, b):
    lat, lng, other_lat, other_lng = map(math.radians, (*a, *b))
    h = (math.sin((lat - other_lat) / 2) ** 2 +
         math.cos(lat) * math.cos(other_lat) * math.sin((lng - other_lng) / 2) ** 2)
    return 12742 * math.asin(math.sqrt(h))


def measurement(row, key, units):
    value = row.get(key)
    convert = CONVERSIONS[key].get(units.get(key))
    if type(value) not in (int, float) or not convert or not math.isfinite(value):
        return None
    value = convert(value)
    low, high = {"temperature": (-100, 65), "pressure": (200, 1100), "humidity": (0, 100)}[key]
    return round(value, 3) if low <= value <= high else None


def normalize(record, now):
    identity = record["id"].strip()
    name = record["name"].strip()
    point = coordinates(record["lat"], record["lng"])
    if not identity or not name:
        raise ValueError
    units = record.get("units", {})
    basis = record.get("pressure_basis")
    samples = {}
    for row in record.get("observations", []):
        try:
            stamp = datetime.fromisoformat(row["time"].replace("Z", "+00:00"))
            if not stamp.tzinfo or stamp > now or now - stamp > timedelta(hours=24):
                continue
        except (ValueError, KeyError, AttributeError, TypeError):
            continue
        values = {key: measurement(row, key, units) for key in CHANNELS}
        if basis not in ("surface", "msl"):
            values["pressure"] = None
        samples[stamp.astimezone(timezone.utc)] = values
    latest = max(samples, default=None)
    values = samples.get(latest, dict.fromkeys(CHANNELS))
    status = "Current"
    if not latest or all(v is None for v in values.values()):
        status = "Missing"
    elif now - latest > FRESH:
        status = "Stale"
    elif None in values.values():
        status = "Partial"
    group = record.get("comparison_group")
    return {
        "id": identity, "name": name, "lat": point[0], "lng": point[1],
        "time": latest.isoformat() if latest else None, "status": status,
        "pressure_basis": basis, **values, "group": group.strip() if isinstance(group, str) else None,
        "samples": samples,
    }


def assessment(target, stations):
    # Only compare sites explicitly assigned to the same comparable instrument/site group.
    samples = target["samples"]
    if target["status"] != "Current" or not target["group"] or len(samples) < WINDOW:
        return None
    stamps = sorted(samples)[-WINDOW:]
    history = [samples[t] for t in stamps]
    if any(None in row.values() for row in history):
        return None
    gaps = [b - a for a, b in zip(stamps, stamps[1:])]
    cadence = sorted(gaps)[len(gaps) // 2]
    tolerance = min(timedelta(minutes=2), cadence / 4)
    if any(abs(gap - cadence) > tolerance for gap in gaps):
        return None
    neighbours = []
    for peer in stations:
        if (peer is target or peer["status"] != "Current" or peer["group"] != target["group"]
                or peer["pressure_basis"] != target["pressure_basis"]):
            continue
        km = distance((target["lat"], target["lng"]), (peer["lat"], peer["lng"]))
        if not 0 < km <= RADIUS_KM:
            continue
        aligned = []
        for stamp in stamps:
            closest = min(peer["samples"], key=lambda t: abs(t - stamp))
            row = peer["samples"][closest]
            if abs(closest - stamp) > tolerance or None in row.values():
                break
            aligned.append(row)
        if len(aligned) == WINDOW:
            neighbours.append(aligned)
    if len(neighbours) < 2:
        return None
    finding = detect(history, neighbours)
    return {"label": finding.fault, "reason": finding.reason,
            "severity_estimate": finding.score, "confidence_estimate": finding.confidence}


def nearby(lat, lng):
    source = os.getenv("SKYGUARD_STATION_SOURCE", "").strip()
    url = os.getenv("SKYGUARD_STATION_URL", "").strip()
    if not source or not url:
        return {"source": None, "stations": []}
    records = cached(("stations", url), 120, lambda: fetch_feed(url))
    now = datetime.now(timezone.utc)
    stations = {}
    for record in records:
        try:
            if distance((lat, lng), coordinates(record["lat"], record["lng"])) > 2 * RADIUS_KM:
                continue
            station = normalize(record, now)
        except (ValueError, KeyError, TypeError, AttributeError, OverflowError):
            continue
        stations[station["id"]] = station
    results = []
    for station in stations.values():
        km = distance((lat, lng), (station["lat"], station["lng"]))
        if km <= RADIUS_KM:
            public = {k: v for k, v in station.items() if k not in ("samples", "group")}
            public.update(distance_km=round(km, 1), assessment=assessment(station, stations.values()))
            results.append(public)
    return {"source": source, "stations": sorted(results, key=lambda s: s["distance_km"])}

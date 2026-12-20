"""India place search and single-point model estimates. No station identities here."""

import csv
import json
import math
from collections import OrderedDict
from datetime import datetime, timezone
from http.client import HTTPException
from pathlib import Path
from threading import Lock
from time import monotonic
from urllib.parse import urlencode
from urllib.request import urlopen

from cities import CITIES
from weather import FIELDS, FORECAST_URL

SEARCH_URL = "https://geocoding-api.open-meteo.com/v1/search"
CACHE = OrderedDict()
LOCK = Lock()


class Unavailable(Exception):
    """A remote service failed or returned unusable data."""


def cached(key, ttl, load):
    with LOCK:
        if key in CACHE:
            expires, value = CACHE[key]
            if expires > monotonic():
                CACHE.move_to_end(key)
                return value
    try:
        value = load()
    except (OSError, HTTPException, ValueError, KeyError, TypeError, OverflowError, AttributeError) as exc:
        raise Unavailable from exc
    with LOCK:
        CACHE[key] = (monotonic() + ttl, value)
        CACHE.move_to_end(key)
        if len(CACHE) > 256:
            CACHE.popitem(last=False)
    return value


def fetch_json(url, params):
    with urlopen(url + "?" + urlencode(params), timeout=8) as response:
        return json.load(response)


def coordinates(lat, lng):
    # Regional sanity bounds. The geocoder's IN filter determines country.
    lat, lng = float(lat), float(lng)
    if not (6 <= lat <= 38 and 68 <= lng <= 98):
        raise ValueError("Invalid coordinates")
    return lat, lng


CENTRES = [{"id": name, "name": name, "state": city["state"],
            "lat": city["lat"], "lng": city["lng"], "district": "", "kind": "City"}
           for name, city in CITIES.items()]

# GeoNames ADM2 representative points. Open-Meteo indexes populated places
# but the name of an administrative district may have no populated-place match.
with Path(__file__).with_name("districts.csv").open(encoding="utf-8", newline="") as file:
    DISTRICTS = [dict(row, lat=float(row["lat"]), lng=float(row["lng"]),
                      kind="District", district="") for row in csv.DictReader(file)]


def search(query):
    if query is None:
        return {"results": CENTRES}
    query = " ".join(query.split())
    name, _, state = query.casefold().partition(",")
    if len(query) > 100 or len(name.strip()) < 2 or not any(c.isalnum() for c in name):
        raise ValueError("Enter a place name with 2 to 100 characters")

    district = name.strip().removesuffix(" district")
    local = [item for item in DISTRICTS if item["name"].casefold().startswith(district)
             and (not state.strip() or item["state"].casefold() == state.strip())]

    def lookup():
        payload = fetch_json(SEARCH_URL, {"name": query, "countryCode": "IN", "count": 50,
                                          "language": "en", "format": "json"})
        if not isinstance(payload, dict) or payload.get("error"):
            raise Unavailable
        results = {}
        for row in payload.get("results", []):
            code = row.get("feature_code", "")
            if row.get("country_code") != "IN" or not code.startswith(("PPL", "ADM")):
                continue
            try:
                lat, lng = coordinates(row.get("latitude"), row.get("longitude"))
            except (TypeError, ValueError):
                continue
            if not row.get("id") or not row.get("name"):
                continue
            results[row["id"]] = {
                "id": str(row["id"]), "name": row["name"], "state": row.get("admin1") or "",
                "district": row.get("admin2") or "", "lat": lat, "lng": lng,
                "kind": "District" if code == "ADM2" else "Region" if code.startswith("ADM") else "Locality",
            }
        return list(results.values())

    try:
        places = cached(("search", query.casefold()), 3600, lookup)
    except Unavailable:
        places = [city for city in CENTRES if city["name"].casefold().startswith(name.strip())
                  and (not state.strip() or city["state"].casefold() == state.strip())]
        if not places and not local:
            raise
        return {"results": places + local, "limited": True}
    found = {place["id"]: place for place in places + local}
    # Keep provider ranking, including local names with diacritics.
    return {"results": list(found.values())}


def estimate(lat, lng):
    def load():
        payload = fetch_json(FORECAST_URL, {"latitude": lat, "longitude": lng,
                                           "current": ",".join(FIELDS), "timeformat": "unixtime"})
        current, units = payload["current"], payload["current_units"]
        if units.get("time") != "unixtime":
            raise Unavailable
        timestamp = datetime.fromtimestamp(current["time"], timezone.utc)
        result = {"source": "Open-Meteo", "time": timestamp.isoformat()}
        for name, field, unit in zip(("temperature", "pressure", "humidity"), FIELDS, ("°C", "hPa", "%")):
            value = current.get(field)
            valid = units.get(field) == unit and type(value) in (float, int) and math.isfinite(value)
            result[name] = value if valid else None
        return result

    return cached(("estimate", lat, lng), 120, load)

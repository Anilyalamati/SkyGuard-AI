"""Fetch aligned Open-Meteo model estimates for five regional grid points."""

import json
import math
import threading
from datetime import datetime, timezone
from time import monotonic
from urllib.parse import urlencode
from urllib.request import urlopen

from cities import CITIES
from engine import CHANNELS

FIELDS = ("temperature_2m", "surface_pressure", "relative_humidity_2m")
CACHE = {}
LOCKS = {city: threading.Lock() for city in CITIES}


def regional_sites(city):
    lat, lng, *_ = CITIES[city]
    offsets = [("North", .17, 0), ("West", 0, -.17), ("East", 0, .17),
               ("Central", 0, 0), ("South", -.17, 0)]
    return [(f"AWS-{i:02}", f"{city} {label}", round(lat+y, 4), round(lng+x, 4))
            for i, (label, y, x) in enumerate(offsets, 1)]


def fetch(city):
    sites = regional_sites(city)
    query = urlencode({
        "latitude": ",".join(str(site[2]) for site in sites),
        "longitude": ",".join(str(site[3]) for site in sites),
        "minutely_15": ",".join(FIELDS),
        "past_minutely_15": 24, "forecast_minutely_15": 1,
        "timeformat": "unixtime", "cell_selection": "nearest",
    })
    with urlopen("https://api.open-meteo.com/v1/forecast?" + query, timeout=4) as response:
        payload = json.load(response)
    if not isinstance(payload, list) or len(payload) != len(sites):
        raise ValueError("Missing weather locations")
    now = datetime.now(timezone.utc).timestamp()
    times = payload[0]["minutely_15"]["time"]
    indices = [i for i, stamp in enumerate(times) if stamp <= now][-24:]
    if len(indices) != 24 or now - times[indices[-1]] > 1800:
        raise ValueError("Incomplete or expired weather")
    histories = {}
    for site, item in zip(sites, payload):
        series = item["minutely_15"]
        if series["time"] != times:
            raise ValueError("Misaligned weather")
        rows = [dict(zip(CHANNELS, (series[field][i] for field in FIELDS))) for i in indices]
        if not all(math.isfinite(v) for row in rows for v in row.values()):
            raise ValueError("Incomplete measurements")
        histories[site[0]] = rows
    return histories, datetime.fromtimestamp(times[indices[-1]], timezone.utc), sites


def current_weather(city):
    with LOCKS[city]:
        expires, weather = CACHE.get(city, (0, None))
        if monotonic() >= expires:
            try:
                weather = fetch(city)
            except (OSError, ValueError, TypeError, KeyError, IndexError):
                weather = None
            CACHE[city] = monotonic() + (120 if weather else 30), weather
        return weather

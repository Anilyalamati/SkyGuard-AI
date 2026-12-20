"""HTTP API for the SkyGuard React dashboard and external AWS telemetry."""

import json
import math
import random
import threading
from datetime import datetime, timedelta, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from statistics import median
from time import perf_counter
from urllib.parse import parse_qs, urlparse

from engine import CHANNELS, detect
from locations import Unavailable, coordinates, estimate, search
from stations import nearby
from cities import CITIES, network
from evidence import explain, fit
from weather import current_weather

STATIONS = network("Hyderabad")
SCENARIOS = ("mixed", "normal", "storm", "dropout", "spike", "drift", "frozen")
LOCK = threading.Lock()
LIVE = {}
RECEIVED = []


def simulation(now, scenario, city="Hyderabad"):
    info = CITIES[city]
    temp, pressure, humidity = info["temp"], info["pressure"], info["humidity"]
    tick = int(now.timestamp()) // 10
    histories = {station[0]: [] for station in STATIONS}
    for i in range(24):
        sample = tick - 23 + i
        rng = random.Random(f"{city}-{sample}")
        common = [temp + 1.2 * math.sin(sample / 5), pressure + 1.5 * math.cos(sample / 7),
                  humidity + 5 * math.sin(sample / 6)]
        if scenario == "storm" and i >= 21:
            common = [common[0] - 5, common[1] - 4, common[2] + 13]
        for station_id in histories:
            values = [round(value + rng.uniform(-noise, noise), 2) for value, noise in zip(common, (.12, .12, .4))]
            histories[station_id].append(dict(zip(CHANNELS, values)))
    if scenario in ("mixed", "drift"):
        for i in range(12, 24):
            histories["AWS-02"][i]["pressure"] += (i - 11) * .32
    if scenario in ("mixed", "spike"):
        histories["AWS-03"][-1]["temperature"] += 9
    if scenario in ("mixed", "frozen"):
        for row in histories["AWS-04"][-9:]:
            row["humidity"] = histories["AWS-04"][-10]["humidity"]
    if scenario == "dropout":
        histories["AWS-03"][-1] = dict.fromkeys(CHANNELS)
    return histories


REFERENCE = [
    sample
    for city_name in ("Hyderabad", "Mumbai", "Delhi", "Kochi")
    for sample in fit(simulation(datetime(2024, 1, 1, tzinfo=timezone.utc), "normal", city_name))
]


def dashboard(histories, now, city="Hyderabad", selected=None, sites=None, times=None):
    started = perf_counter()
    # Grid estimates and legacy uploads lack verified station provenance.
    demo = sites is None and times is None
    findings = {
        sid: detect(rows, [other for key, other in histories.items() if key != sid])
        if demo else None
        for sid, rows in histories.items()
    }
    stations, alerts = [], []
    names = {sid: (name, lat, lng) for sid, name, lat, lng in (sites or network(city, STATIONS))}
    if times is None:
        interval = 900 if sites else 10
        times = [now - timedelta(seconds=interval*i) for i in reversed(range(len(next(iter(histories.values())))))]
    for sid, finding in findings.items():
        name, lat, lng = names[sid]
        if finding is None:
            stations.append(dict(id=sid, name=name if sites else sid,
                                 lat=lat if sites else None, lng=lng if sites else None,
                                 kind="model point" if sites else "upload channel",
                                 health=None, status="Unverified", anomaly="Insufficient data",
                                 readings=histories[sid][-1], last_seen=now.strftime("%H:%M:%S UTC")))
            continue
        fault = finding.score > 0 and not finding.weather_event
        status = "Critical" if fault and finding.score >= 85 else "Watch" if fault else "Healthy"
        stations.append(dict(id=sid, name=name, health=100 - finding.score if fault else 100, status=status,
                             anomaly=finding.fault if finding.score else "—", last_seen="Now", lat=lat, lng=lng))
        if finding.score:
            alerts.append(dict(station=sid, time=now.strftime("%H:%M"), type="Weather event" if finding.weather_event else "Sensor fault",
                               title=finding.fault, severity="Critical" if finding.score >= 85 else "High" if finding.score >= 70 else "Medium",
                               detail=finding.reason, score=finding.score))
        stations[-1]["readings"] = histories[sid][-1]
        stations[-1]["last_seen"] = now.strftime("%H:%M:%S UTC")
    alerts.sort(key=lambda alert: alert["score"], reverse=True)
    for alert in alerts:
        del alert["score"]
    sid = selected or (max(findings, key=lambda key: findings[key].score) if demo else next(iter(histories)))
    finding = findings[sid]
    series = []
    imputed = []
    for i in range(len(histories[sid])):
        row = {"time": times[i].strftime("%H:%M" if sites else "%H:%M:%S")}
        row["nearby"] = {}
        for key in CHANNELS:
            value = histories[sid][i][key]
            peers = [other[i][key] for other in histories.values() if other[i][key] is not None]
            nearby = [rows[i][key] for station, rows in histories.items()
                      if station != sid and rows[i][key] is not None]
            row["nearby"][key] = round(median(nearby), 2) if nearby else None
            if value is None:
                fallback = [sample[key] for sample in histories[sid][:i] if sample[key] is not None]
                value = median(peers) if peers else fallback[-1] if fallback else None
                imputed.append({"time": row["time"], "channel": key, "available": value is not None})
            # Keep the frontend's chart contract numeric; an unavailable value is flagged in metadata.
            row[key] = round(value, 2) if value is not None else (0 if demo else None)
        series.append(row)
    healthy = sum(station["status"] == "Healthy" for station in stations)
    result = dict(city=city, selected=sid, evidence=explain(histories, sid, REFERENCE) if demo else None,
                cities=[
                    dict(name=name, lat=info["lat"], lng=info["lng"], state=info["state"])
                    for name, info in CITIES.items()
                ],
                updated_at=now.strftime("%d %b %Y, %H:%M:%S UTC"),
                summary=dict(stations=len(stations), healthy=healthy, attention=len(stations)-healthy, anomalies=len(alerts), edge_latency=round((perf_counter() - started)*1000, 2)),
                readings={key: series[-1][key] for key in CHANNELS}, series=series, stations=stations, alerts=alerts, imputed=imputed,
                investigation=None)
    if finding is None:
        result.update(investigation=None, assessment="Insufficient data")
        result["summary"].update(healthy=None, attention=None, anomalies=None)
        return result
    classification = "Genuine weather event" if finding.weather_event else "Likely sensor fault" if finding.score else "Normal conditions"
    maintenance = "Monitor weather conditions" if finding.weather_event else "No maintenance needed" if not finding.score else f"Inspect {finding.channel or 'station communications'} within {'4' if finding.score >= 85 else '24'} hours"
    result["investigation"] = dict(station=f"{sid} · {names[sid][0]}", classification=classification, fault=finding.fault,
                                   severity=finding.score, confidence=finding.confidence, reason=finding.reason,
                                   contributions=finding.contributions, maintenance=maintenance, weather_event=finding.weather_event)
    return result


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, data):
        body = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        url = urlparse(self.path)
        if url.path == "/api/health":
            return self.send_json(200, {"status": "ok"})
        if url.path in ("/api/locations", "/api/weather", "/api/stations"):
            params = parse_qs(url.query, keep_blank_values=True)
            try:
                if url.path == "/api/locations":
                    return self.send_json(200, search(params.get("q", [None])[0]))
                point = coordinates(params["lat"][0], params["lng"][0])
                load = estimate if url.path == "/api/weather" else nearby
                return self.send_json(200, load(*point))
            except (KeyError, ValueError):
                return self.send_json(400, {"error": "Invalid location or search term"})
            except Unavailable:
                return self.send_json(503, {"error": "Provider unavailable"})
        if url.path != "/api/dashboard":
            return self.send_json(404, {"error": "Unknown endpoint"})
        query = parse_qs(url.query)
        scenario = query.get("scenario", ["auto"])[0]
        city = query.get("city", ["Hyderabad"])[0]
        selected = query.get("station", [None])[0]
        if city not in CITIES or (selected and selected not in {s[0] for s in STATIONS}):
            return self.send_json(400, {"error": "Unknown city or station"})
        now = datetime.now(timezone.utc)
        sites = times = None
        unavailable = False
        if scenario == "auto":
            with LOCK:
                ready = len(RECEIVED) >= 9 and (now - RECEIVED[-1]).total_seconds() < 900
            scenario = "live" if ready and city == "Hyderabad" else "weather"
        if scenario == "weather":
            result = current_weather(city)
            if result:
                histories, now, sites = result
            else:
                unavailable = True
                scenario = "normal"
        if scenario == "live":
            if city != "Hyderabad":
                return self.send_json(400, {"error": "Telemetry is configured for Hyderabad"})
            with LOCK:
                histories = {sid: list(rows) for sid, rows in LIVE.items()}
                times = RECEIVED.copy()
                if times:
                    now = times[-1]
            if len(histories) != len(STATIONS) or min(map(len, histories.values())) < 9:
                return self.send_json(409, {"error": "Live mode requires at least nine aligned samples for all five stations"})
            length = min(map(len, histories.values()))
            histories = {sid: rows[-length:] for sid, rows in histories.items()}
        elif scenario in SCENARIOS:
            now = now.replace(second=now.second // 10 * 10, microsecond=0)
            histories = simulation(now, scenario, city)
        elif scenario != "weather":
            return self.send_json(400, {"error": "Unknown scenario"})
        result = dashboard(histories, now, city, selected, sites, times)
        result["weather_unavailable"] = unavailable
        result["scenario"] = scenario
        result["data_source"] = scenario if scenario in ("live", "weather") else "simulation"
        return self.send_json(200, result)

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Methods", "GET, POST, OPTIONS")
        self.send_header("Access-Control-Allow-Headers", "Content-Type")
        self.end_headers()

    def do_POST(self):
        if self.path != "/api/telemetry":
            return self.send_json(404, {"error": "Unknown endpoint"})
        try:
            size = int(self.headers.get("Content-Length", 0))
            if not 0 < size <= 65536:
                raise ValueError("Invalid payload size")
            data = json.loads(self.rfile.read(size))
            if not isinstance(data, dict) or set(data) != {station[0] for station in STATIONS}:
                raise ValueError("Send one aligned reading for each of the five stations")
            for row in data.values():
                if not isinstance(row, dict) or set(row) != set(CHANNELS):
                    raise ValueError("Each reading must contain temperature, pressure and humidity")
                for value in row.values():
                    if value is not None and (type(value) not in (int, float) or not math.isfinite(value)):
                        raise ValueError("Readings must contain finite numbers or null")
            with LOCK:
                RECEIVED.append(datetime.now(timezone.utc))
                del RECEIVED[:-24]
                for sid, row in data.items():
                    LIVE.setdefault(sid, []).append(row)
                    LIVE[sid] = LIVE[sid][-24:]
            return self.send_json(201, {"status": "accepted"})
        except (ValueError, TypeError, OverflowError) as error:
            return self.send_json(400, {"error": str(error)})


if __name__ == "__main__":
    print("SkyGuard backend: http://127.0.0.1:8000")
    ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()

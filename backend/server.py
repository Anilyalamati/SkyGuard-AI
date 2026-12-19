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

STATIONS = [
    ("AWS-01", "Kondapur", 17.464, 78.367),
    ("AWS-02", "Gachibowli", 17.440, 78.348),
    ("AWS-03", "Madhapur", 17.448, 78.391),
    ("AWS-04", "HITEC City", 17.443, 78.377),
    ("AWS-05", "Manikonda", 17.411, 78.374),
]
SCENARIOS = ("mixed", "normal", "storm", "dropout")
LOCK = threading.Lock()
LIVE = {}


def simulation(now, scenario):
    rng = random.Random(int(now.timestamp()) // 300)
    histories = {station[0]: [] for station in STATIONS}
    for i in range(24):
        common = [29 + 1.2 * math.sin(i / 5), 1008 + 1.5 * math.cos(i / 7), 65 + 5 * math.sin(i / 6)]
        if scenario == "storm" and i >= 21:
            common = [common[0] - 5, common[1] - 4, common[2] + 13]
        for station_id in histories:
            values = [round(value + rng.uniform(-noise, noise), 2) for value, noise in zip(common, (.12, .12, .4))]
            histories[station_id].append(dict(zip(CHANNELS, values)))
    if scenario == "mixed":
        for i in range(12, 24):
            histories["AWS-02"][i]["pressure"] += (i - 11) * .32
        histories["AWS-03"][-1]["temperature"] += 9
        for row in histories["AWS-04"][-9:]:
            row["humidity"] = 70.0
    if scenario == "dropout":
        histories["AWS-03"][-1] = dict.fromkeys(CHANNELS)
    return histories


def dashboard(histories, now):
    started = perf_counter()
    findings = {sid: detect(rows, [other for key, other in histories.items() if key != sid]) for sid, rows in histories.items()}
    stations, alerts = [], []
    names = {sid: (name, lat, lng) for sid, name, lat, lng in STATIONS}
    for sid, finding in findings.items():
        name, lat, lng = names[sid]
        fault = finding.score > 0 and not finding.weather_event
        status = "Critical" if fault and finding.score >= 85 else "Watch" if fault else "Healthy"
        stations.append(dict(id=sid, name=name, health=100 - finding.score if fault else 100, status=status,
                             anomaly=finding.fault if finding.score else "—", last_seen="Now", lat=lat, lng=lng))
        if finding.score:
            alerts.append(dict(station=sid, time=now.strftime("%H:%M"), type="Weather event" if finding.weather_event else "Sensor fault",
                               title=finding.fault, severity="Critical" if finding.score >= 85 else "High" if finding.score >= 70 else "Medium",
                               detail=finding.reason, score=finding.score))
    alerts.sort(key=lambda alert: alert["score"], reverse=True)
    for alert in alerts:
        del alert["score"]
    sid, finding = max(findings.items(), key=lambda item: item[1].score)
    series = []
    imputed = []
    for i in range(len(histories[sid])):
        row = {"time": (now - timedelta(minutes=5 * (len(histories[sid]) - 1 - i))).strftime("%H:%M")}
        for key in CHANNELS:
            value = histories[sid][i][key]
            peers = [other[i][key] for other in histories.values() if other[i][key] is not None]
            if value is None:
                fallback = [sample[key] for sample in histories[sid][:i] if sample[key] is not None]
                value = median(peers) if peers else fallback[-1] if fallback else None
                imputed.append({"time": row["time"], "channel": key, "available": value is not None})
            # Keep the frontend's chart contract numeric; an unavailable value is flagged in metadata.
            row[key] = round(value, 2) if value is not None else 0
        series.append(row)
    healthy = sum(station["status"] == "Healthy" for station in stations)
    classification = "Genuine weather event" if finding.weather_event else "Likely sensor fault" if finding.score else "Normal conditions"
    maintenance = "Monitor weather conditions" if finding.weather_event else "No maintenance needed" if not finding.score else f"Inspect {finding.channel or 'station communications'} within {'4' if finding.score >= 85 else '24'} hours"
    return dict(updated_at=now.strftime("%d %b %Y, %H:%M UTC"),
                summary=dict(stations=len(stations), healthy=healthy, attention=len(stations)-healthy, anomalies=len(alerts), edge_latency=round((perf_counter() - started)*1000, 2)),
                readings={key: series[-1][key] for key in CHANNELS}, series=series, stations=stations, alerts=alerts, imputed=imputed,
                investigation=dict(station=f"{sid} · {names[sid][0]}", classification=classification, fault=finding.fault,
                                   severity=finding.score, confidence=finding.confidence, reason=finding.reason,
                                   contributions=finding.contributions, maintenance=maintenance, weather_event=finding.weather_event))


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
        if url.path != "/api/dashboard":
            return self.send_json(404, {"error": "Unknown endpoint"})
        scenario = parse_qs(url.query).get("scenario", ["auto"])[0]
        now = datetime.now(timezone.utc)
        if scenario == "auto":
            with LOCK:
                ready = len(LIVE) == len(STATIONS) and min(map(len, LIVE.values())) >= 9
            scenario = "live" if ready else "mixed"
        if scenario == "live":
            with LOCK:
                histories = {sid: list(rows) for sid, rows in LIVE.items()}
            if len(histories) != len(STATIONS) or min(map(len, histories.values())) < 9:
                return self.send_json(409, {"error": "Live mode requires at least nine aligned samples for all five stations"})
            length = min(map(len, histories.values()))
            histories = {sid: rows[-length:] for sid, rows in histories.items()}
        elif scenario in SCENARIOS:
            histories = simulation(now, scenario)
        else:
            return self.send_json(400, {"error": "Unknown scenario"})
        result = dashboard(histories, now)
        result["data_source"] = "live" if scenario == "live" else "simulation"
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
                for sid, row in data.items():
                    LIVE.setdefault(sid, []).append(row)
                    LIVE[sid] = LIVE[sid][-24:]
            return self.send_json(201, {"status": "accepted"})
        except (ValueError, TypeError, OverflowError) as error:
            return self.send_json(400, {"error": str(error)})


if __name__ == "__main__":
    print("SkyGuard backend: http://127.0.0.1:8000")
    ThreadingHTTPServer(("127.0.0.1", 8000), Handler).serve_forever()

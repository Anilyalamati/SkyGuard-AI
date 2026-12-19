"""SkyGuard AI demo server — dependency-free local dashboard and simulated inference API."""
from __future__ import annotations

import json
import math
import random
from datetime import datetime, timedelta, timezone
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

ROOT = Path(__file__).parent
STATIONS = [
    ("AWS-01", "Kondapur", 17.464, 78.367),
    ("AWS-02", "Gachibowli", 17.440, 78.348),
    ("AWS-03", "Madhapur", 17.448, 78.391),
    ("AWS-04", "HITEC City", 17.443, 78.377),
    ("AWS-05", "Manikonda", 17.411, 78.374),
]


def clamp(value, low, high):
    return round(max(low, min(high, value)), 1)


def generate_series(now: datetime):
    points = []
    for i in range(24):
        t = now - timedelta(minutes=(23 - i) * 5)
        phase = i / 5
        points.append({
            "time": t.strftime("%H:%M"),
            "temperature": clamp(29.2 + math.sin(phase) * 1.2 + random.uniform(-.25, .25), 20, 45),
            "pressure": clamp(1007.4 + math.cos(phase * .65) * 1.8 + random.uniform(-.35, .35), 990, 1030),
            "humidity": clamp(66 + math.sin(phase * .8 + 1) * 5 + random.uniform(-1, 1), 10, 100),
        })
    points[-1]["temperature"] = 37.8
    return points


def generate_dashboard():
    now = datetime.now(timezone.utc)
    series = generate_series(now)
    station_rows = [
        {"id": "AWS-01", "name": "Kondapur", "health": 96, "status": "Healthy", "anomaly": "—", "last_seen": "Now", "lat": 17.464, "lng": 78.367},
        {"id": "AWS-02", "name": "Gachibowli", "health": 92, "status": "Watch", "anomaly": "Pressure drift", "last_seen": "Now", "lat": 17.440, "lng": 78.348},
        {"id": "AWS-03", "name": "Madhapur", "health": 41, "status": "Critical", "anomaly": "Temperature spike", "last_seen": "Now", "lat": 17.448, "lng": 78.391},
        {"id": "AWS-04", "name": "HITEC City", "health": 88, "status": "Watch", "anomaly": "Frozen humidity", "last_seen": "2 min ago", "lat": 17.443, "lng": 78.377},
        {"id": "AWS-05", "name": "Manikonda", "health": 97, "status": "Healthy", "anomaly": "—", "last_seen": "Now", "lat": 17.411, "lng": 78.374},
    ]
    alerts = [
        {"station": "AWS-03", "time": "09:42", "type": "Sensor fault", "title": "Temperature spike detected", "severity": "Critical", "detail": "37.8°C deviates from local pattern by +8.1°C."},
        {"station": "AWS-02", "time": "09:38", "type": "Sensor fault", "title": "Gradual pressure drift", "severity": "High", "detail": "Pressure slope has persisted for 46 minutes."},
        {"station": "AWS-04", "time": "09:31", "type": "Sensor fault", "title": "Humidity signal frozen", "severity": "Medium", "detail": "No variance across 9 consecutive readings."},
    ]
    return {
        "updated_at": now.strftime("%d %b %Y, %H:%M UTC"),
        "summary": {"stations": 5, "healthy": 2, "attention": 3, "anomalies": 3, "edge_latency": 82},
        "readings": {"temperature": series[-1]["temperature"], "pressure": series[-1]["pressure"], "humidity": series[-1]["humidity"]},
        "series": series,
        "stations": station_rows,
        "alerts": alerts,
        "investigation": {
            "station": "AWS-03 · Madhapur", "classification": "Likely sensor fault", "fault": "Temperature spike", "severity": 91, "confidence": 96,
            "reason": "A sharp temperature jump is isolated to this station; pressure and humidity remain consistent with nearby stations.",
            "contributions": [{"label": "Temperature deviation", "value": 87}, {"label": "Neighbour mismatch", "value": 74}, {"label": "Rate of change", "value": 68}, {"label": "Pressure consistency", "value": -32}],
            "maintenance": "Inspect temperature probe within 4 hours", "weather_event": False,
        },
    }


class SkyGuardHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT / "web"), **kwargs)

    def do_GET(self):
        if urlparse(self.path).path == "/api/dashboard":
            payload = json.dumps(generate_dashboard()).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
            return
        return super().do_GET()

    def log_message(self, fmt, *args):
        print(f"[{datetime.now().strftime('%H:%M:%S')}] {args[0]}")


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", 8000), SkyGuardHandler)
    print("SkyGuard AI running at http://localhost:8000")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nSkyGuard AI stopped.")

# SkyGuard AI

SkyGuard AI is a demo-ready monitoring dashboard for Automatic Weather Stations (AWS). It detects multivariate anomalies in temperature, atmospheric pressure, and relative humidity, then separates likely sensor faults from genuine weather events.

## Run locally

```powershell
python server.py
```

Open `http://localhost:8000`.

## Hackathon coverage

- Live multivariate anomaly scoring and confidence
- Fault categories: spike, frozen sensor, drift, communication dropout
- Weather-event vs sensor-fault decisioning
- Lightweight, explainable feature contributions
- Station-health overview and predicted maintenance windows

This repository uses a dependency-free Python server and vanilla web UI so it can run immediately on a laptop or edge gateway. The analytics are simulated for demo use; replace `generate_dashboard()` in `server.py` with live AWS / model inference data for deployment.

# SkyGuard AI

SkyGuard AI is an Automatic Weather Station (AWS) monitoring application for SHORE Hackathon CH-29. It analyzes temperature, atmospheric pressure and relative humidity to distinguish sensor faults from coherent weather events.

## Project structure

```text
SkyGuard-AI/
├── backend/       Python telemetry API and anomaly detection
├── frontend/      React and TypeScript monitoring dashboard
└── README.md      Setup and collaboration guide
```

## Run locally

Requirements include Python 3.10+, Node.js 22.13+ and npm.

1. Start the backend from the repository root.

   ```powershell
   python backend/server.py
   ```

2. Open another terminal and start the frontend.

   ```powershell
   cd frontend
   npm ci
   npm run dev
   ```

3. Open the local URL printed by Vite (normally `http://localhost:5173`). The frontend proxies API requests to port 8000.

The dashboard begins with simulated weather telemetry and switches to uploaded readings when sufficient data is available. See the [backend API guide](backend/README.md) and [frontend guide](frontend/README.md).

## Features

- Temporal and spatial anomaly detection across the three weather variables.
- Temperature spikes, sensor drift, frozen readings and communication dropouts.
- Coherent weather-event identification, severity and confidence scoring, explainable rule contributions, and maintenance recommendations.
- Station health, historical telemetry charts and incident investigation.

The current detector uses statistical rules and heuristic confidence scores. Calibration on real AWS data and a trained ML model are future work.

## Collaboration

- `main` contains the integrated application.
- `frontend` is the frontend development branch.
- `backend` is the backend development branch.

Keep changes focused in the appropriate directory, pull the latest branch before editing and merge completed work into `main` after verifying the combined application. Both development branches share the same project structure.

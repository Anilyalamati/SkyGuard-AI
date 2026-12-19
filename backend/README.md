# SkyGuard AI backend

This Python backend integrates with the React frontend on the `frontend` branch. It requires Python 3.10+ and no third-party packages.

From the repository root:

```sh
python backend/server.py
```

The API listens at `http://127.0.0.1:8000`, matching the frontend Vite proxy. Start the frontend separately with `npm ci` and `npm run dev` from its directory after merging both branches.

## API

| Endpoint | Description |
| --- | --- |
| `GET /api/health` | Backend health |
| `GET /api/dashboard` | Dashboard, using uploaded telemetry when at least nine batches are available, otherwise a simulated mixed fault scenario |
| `GET /api/dashboard?scenario=normal` | Normal stations |
| `GET /api/dashboard?scenario=mixed` | Temperature spike, pressure drift and frozen humidity |
| `GET /api/dashboard?scenario=storm` | Coherent multivariate weather change |
| `GET /api/dashboard?scenario=dropout` | Missing telemetry and imputation metadata |
| `GET /api/dashboard?scenario=live` | Uploaded telemetry only |
| `POST /api/telemetry` | Ingest an aligned batch of all five stations |

The dashboard preserves the frontend JSON fields from `frontend/src/services/sample.json`. `data_source` and `imputed` are additional metadata. The chart displays values from the investigated station.

An example upload body (send nine or more sequential batches, ideally spaced five minutes apart):

```json
{
  "AWS-01": {"temperature": 29, "pressure": 1008, "humidity": 65},
  "AWS-02": {"temperature": 29.1, "pressure": 1008.2, "humidity": 65.5},
  "AWS-03": {"temperature": 29.2, "pressure": 1008, "humidity": 65.2},
  "AWS-04": {"temperature": 29.1, "pressure": 1008.1, "humidity": 66},
  "AWS-05": {"temperature": 29, "pressure": 1008, "humidity": 65}
}
```

Use `null` for missing readings. The server retains the latest 24 batches in memory, assuming aligned station samples. Live data is lost on restart. Imputation uses neighbouring medians or the last available reading, and is flagged in the response.

## Detection

The detector combines rolling medians, rate-of-change, signal variance, persistent spatial residuals, and cross-station agreement across the three weather channels. Spatial agreement over two or more channels identifies coherent weather changes. Severity and confidence estimates are heuristic scores. Contributions explain the rules that fired; they are not calibrated probabilities or SHAP values. Thresholds require calibration on actual AWS data before operational deployment.

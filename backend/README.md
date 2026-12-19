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
| `GET /api/dashboard` | Auto uses recent Hyderabad uploads (nine batches, latest within 15 minutes), then Open-Meteo regional model estimates, then a labeled simulation on failure |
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

Select a network with `?city=Visakhapatnam&scenario=drift&station=AWS-02`. Each city has five illustrative station locations. The additional single-fault scenarios are `spike`, `drift` and `frozen`. Simulations advance every ten seconds. Uploaded batches belong to Hyderabad. Each chart point includes the median of the other available stations.

Weather mode uses [Open-Meteo](https://open-meteo.com/) 15-minute model data at five regional points per city. Estimates may be interpolated. The server caches successful requests for two minutes. These grid points are distinct from physical stations. Elevation and terrain can affect surface pressure and the rule-based labels are exploratory.

The independent five-nearest-neighbour score uses 320 simulated normal windows. It measures spatial disagreement, step size and variability across three channels. The score is 100 × (1 − exp(−mean distance / 2)). The model evaluates all eight combinations of observed channel features and median reference features to compute exact grouped Shapley contributions. Missing windows skip this calculation. The model score measures unusual behaviour, including weather changes. The rule engine below provides fault labels.

The detector combines rolling medians, rate-of-change, signal variance, persistent spatial residuals, and cross-station agreement across the three weather channels. Spatial agreement over two or more channels identifies coherent weather changes. Severity and confidence estimates are heuristic scores. Contributions explain the rules that fired; they are not calibrated probabilities or SHAP values. Thresholds require calibration on actual AWS data before operational deployment.

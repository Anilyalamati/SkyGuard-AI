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
| `GET /api/locations` | Built-in city centres for the India map |
| `GET /api/locations?q=Rampur` | India-filtered localities and districts. An empty results list means no matches. `limited: true` indicates local results during a geocoder outage |
| `GET /api/weather?lat=17.385&lng=78.4867` | Open-Meteo current model estimate with ISO UTC valid time, °C, relative humidity (%) and surface pressure (hPa). Unavailable values are null |
| `GET /api/stations?lat=17.385&lng=78.4867` | Authorised observations within 50 km, sorted by distance. Returns a null source and empty list when disabled |
| `GET /api/health` | Backend health |
| `GET /api/dashboard` | Auto uses recent Hyderabad uploads (nine batches, latest within 15 minutes), then Open-Meteo regional model estimates, then a labeled simulation on failure |
| `GET /api/dashboard?scenario=normal` | Normal stations |
| `GET /api/dashboard?scenario=mixed` | Temperature spike, pressure drift and frozen humidity |
| `GET /api/dashboard?scenario=storm` | Coherent multivariate weather change |
| `GET /api/dashboard?scenario=dropout` | Missing telemetry and imputation metadata |
| `GET /api/dashboard?scenario=live` | Uploaded telemetry only |
| `POST /api/telemetry` | Ingest an aligned batch of all five stations |

The demo requests explicit simulation scenarios. The legacy auto, weather and live endpoints remain available for API clients. Model points and unverified uploaded channels have no sensor assessments, health scores or investigations. Uploaded channel IDs lack verified coordinates. Only simulated scenarios use the demo scoring and imputation display. The legacy telemetry upload endpoint is independent of the authorised station interface.

Invalid place queries and coordinates return HTTP 400. Upstream failures return 503 when there is no local fallback. The application polls estimates and station availability every five minutes. It labels estimates older than 30 minutes stale and displays times in IST.

## Location sources and terms

The [Open-Meteo geocoder](https://open-meteo.com/en/docs/geocoding-api) uses GeoNames. Two characters request an exact name, three or more allow prefix matching. We request up to 50 matches with `countryCode=IN`, keep populated places and administrative areas, and retain distinct IDs. District search also uses [GeoNames IN.zip](https://download.geonames.org/export/dump/IN.zip) under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The bundled `districts.csv` is a reduced extract of 763 ADM2 records from the 20 December 2026 archive with English ASCII names, simplified ADM1 labels and representative coordinates. Boundaries, spellings and availability may change.

[Current weather](https://open-meteo.com/en/docs) comes from model grids. The timestamp is the model value's valid time. Search results are cached for one hour and estimates for two minutes. Under the [Open-Meteo terms](https://open-meteo.com/en/terms) the free endpoint is for non-commercial use below 600 calls per minute, 5,000 per hour and 10,000 per day. Keep attribution visible. Commercial use requires appropriate [licensed access](https://open-meteo.com/en/pricing).

## Enabling an authorised station provider

There is no default station feed. First obtain permission for the specific station network, including API retrieval, temporary caching, display to your intended audience and derived analysis. Confirm the station roster, coverage, coordinate accuracy, units, missing codes, quality flags, cadence, timestamp timezone, retention limits and refresh quota.

For IMD, [register with IMD](https://api.imd.gov.in/public/) and [request product access](https://api.imd.gov.in/public/contact.php) to AWS/ARG observations and station mapping. The [official reference](https://api.imd.gov.in/public/api_reference.html) lists `/api/v1/aws_data` and `/api/v1/aws_data_mapping`, with station and state filters. Confirm the granted endpoints, permitted uses, credentials and any required public egress IP allowlisting with IMD. Its published examples include ID, station name, coordinates, date, time, CURR_TEMP, RH and MSLP. MSLP is sea-level pressure. Verify the exact time convention and sentinel values in the approved product. A state filter does not guarantee any particular locality has reporting stations.

The adapter consumes a normalized HTTPS JSON feed. Use an authorised provider endpoint in this format or a server-side translator for the granted schema. Raw IMD responses require translation. Configure the backend process environment before starting Python. Export these variables through the server environment or secret manager, never through Vite. Python reads the environment directly.

| Variable | Required value |
| --- | --- |
| `SKYGUARD_STATION_SOURCE` | Public provider name, only after permission and identity verification |
| `SKYGUARD_STATION_URL` | Approved HTTPS GET endpoint returning the feed below, without credentials in the URL or redirects |
| `SKYGUARD_STATION_TOKEN` | Optional secret for HTTP Bearer authentication. For other authentication methods use an authorised server-side translator |

The response must have a `stations` array. Each station supplies a unique string `id`, `name`, numeric WGS84 `lat` and `lng`, `pressure_basis` (`surface` or `msl`), `units` and an `observations` array. Each observation supplies `time` (ISO 8601 with UTC offset), `temperature`, `pressure` and `humidity`. Use JSON numbers or null. Map provider missing codes, estimates and rejected readings to null upstream. The units object uses the same three keys and supports C/°C, F or K, Pa/hPa/kPa, and % or fraction respectively. Only confirmed physical sites should be included. Feed responses are cached in memory for two minutes.

The adapter discards unidentifiable sites and ignores future, timezone-free or older-than-24-hour samples. The latest observation is marked missing, partial, stale (over 60 minutes) or current. For optional fault analysis supply the same nonempty `comparison_group` string only for stations with comparable instrumentation, siting and elevation. Analysis requires 16 regular, complete readings per target, at least two current peers within 50 km, the same pressure basis and matching timestamps within one quarter of cadence capped at two minutes. Otherwise the UI reports **Insufficient data**. Confidence and severity are rule-based estimates, not calibrated probabilities.

Run offline checks from the repo root with `python -B -m unittest discover -s backend -v`.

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

Legacy weather mode uses [Open-Meteo](https://open-meteo.com/) 15-minute model data at five regional points per city. Estimates may be interpolated. These grid points are distinct from physical stations.

The independent five-nearest-neighbour score uses 320 simulated normal windows. It measures spatial disagreement, step size and variability across three channels. The score is 100 × (1 − exp(−mean distance / 2)). The model evaluates all eight combinations of observed channel features and median reference features to compute exact grouped Shapley contributions. Missing windows skip this calculation. The model score measures unusual behaviour, including weather changes. The rule engine below provides fault labels.

The detector combines rolling medians, rate-of-change, signal variance, persistent spatial residuals, and cross-station agreement across the three weather channels. Spatial agreement over two or more channels identifies coherent weather changes. Severity and confidence estimates are heuristic scores. Contributions explain the rules that fired; they are not calibrated probabilities or SHAP values. Thresholds require calibration on actual AWS data before operational deployment.

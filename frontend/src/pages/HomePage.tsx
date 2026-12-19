import { useState } from 'react'
import { Link, useOutletContext, useSearchParams } from 'react-router-dom'
import {
  ArrowRight,
  ChevronRight,
  RadioTower,
  Search,
  ShieldCheck,
  TriangleAlert,
} from 'lucide-react'
import type { Workspace } from '../layouts/AppLayout'
import { AlertList } from '../components/Details'
import { Chart } from '../components/Chart'
import { CityMap, CountUp, Diagnosis } from '../components/Network'

function Stations({ data, inspect }: Workspace) {
  const [query, search] = useState('')
  const [params, setParams] = useSearchParams()
  const statuses = new Set(data.stations.map((s) => s.status))
  const requested = params.get('status') || ''
  const status = statuses.has(requested) ? requested : ''
  const filter = (value: string) =>
    setParams(value ? { status: value } : {}, { replace: true })
  const rows = data.stations.filter(
    (s) =>
      (!status || s.status === status) &&
      [s.name, s.id, s.anomaly]
        .join(' ')
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  )
  return (
    <section className="panel stations">
      <div className="heading">
        <h2>Station health</h2>
        <label className="search">
          <Search />
          <input
            type="search"
            placeholder="Search stations"
            aria-label="Search stations"
            value={query}
            onChange={(e) => search(e.target.value)}
          />
        </label>
        <select
          aria-label="Station status"
          value={status}
          onChange={(e) => filter(e.target.value)}
        >
          <option value="">All statuses</option>
          {[...statuses].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
      </div>
      <table>
        <thead>
          <tr>
            {[
              'Station',
              'Status',
              'Health score',
              'Anomaly',
              'Last seen',
              '',
            ].map((h) => (
              <th key={h}>{h || <span className="sr-only">Details</span>}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((s) => (
            <tr key={s.id} onClick={() => inspect(s)}>
              <td>
                <button>
                  <RadioTower />
                  <span>
                    {s.name}
                    <small>{s.id}</small>
                    {s.readings && (
                      <small className="station-values">
                        {s.readings.temperature?.toFixed(1) ?? '—'}°C ·{' '}
                        {s.readings.pressure?.toFixed(1) ?? '—'} hPa ·{' '}
                        {s.readings.humidity?.toFixed(1) ?? '—'}%
                      </small>
                    )}
                  </span>
                </button>
              </td>
              <td>
                <span className={'status ' + s.status}>{s.status}</span>
              </td>
              <td>
                <div className={'score ' + s.status}>
                  <meter
                    aria-label={s.name + ' health'}
                    key={s.health}
                    min="0"
                    max="100"
                    value={s.health}
                  />
                  {s.health}%
                </div>
              </td>
              <td>{s.anomaly}</td>
              <td>{s.last_seen}</td>
              <td>
                <ChevronRight />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {!data.stations.length ? (
        <p className="empty">No stations available</p>
      ) : (
        !rows.length && (
          <p className="empty">
            No matching stations.{' '}
            <button
              onClick={() => {
                search('')
                filter('')
              }}
            >
              Clear filters
            </button>
          </p>
        )
      )}
    </section>
  )
}

export function HomePage({ page = 'Overview' }: { page?: string }) {
  const workspace = useOutletContext<Workspace>()
  const { data } = workspace
  const overview = page === 'Overview'
  const { summary } = data

  return (
    <div className="content">
      {overview && (
        <section className="hero">
          {data.cities && <CityMap data={data} choose={workspace.chooseCity} />}
          <div className="eyeline">
            India / {data.cities?.length ?? 1} city networks
          </div>
          <h2>{data.city ?? 'Hyderabad'}</h2>
          <p>Sample · {data.updated_at}</p>
          {data.data_source === 'weather' ? (
            <a
              className="provider"
              href="https://open-meteo.com/"
              target="_blank"
              rel="noreferrer"
            >
              Open-Meteo ↗ · 15 min regional estimates
            </a>
          ) : (
            <p>
              {data.weather_unavailable ? 'Weather unavailable · ' : ''}
              {data.data_source === 'live'
                ? 'Uploaded station readings'
                : 'Simulation · 10 s updates'}
            </p>
          )}
          <div className="stats">
            <Link to="/stations">
              <span>
                <RadioTower />
                Stations
              </span>
              <strong className="reading" key={summary.stations}>
                <CountUp to={summary.stations} />
              </strong>
            </Link>
            <Link to="/stations?status=Healthy">
              <span>
                <ShieldCheck />
                Healthy
              </span>
              <strong className="reading" key={summary.healthy}>
                <CountUp to={summary.healthy} />
              </strong>
            </Link>
            <Link to="/anomalies">
              <span>
                <TriangleAlert />
                Open anomalies
              </span>
              <strong className="reading" key={summary.anomalies}>
                <CountUp to={summary.anomalies} />
              </strong>
            </Link>
          </div>
        </section>
      )}
      <div className={overview ? 'pair' : 'single'}>
        {(overview || page === 'Telemetry') && (
          <Chart
            key={[data.city, data.selected, data.scenario].join('/')}
            data={data}
            expanded={!overview}
          />
        )}
        {(overview || page === 'Anomalies') && (
          <Anomalies {...workspace} overview={overview} />
        )}
      </div>
      {(overview || page === 'Telemetry') && <Diagnosis data={data} />}
      {(overview || page === 'Stations') && <Stations {...workspace} />}
    </div>
  )
}

function Anomalies({
  data,
  inspect,
  overview,
  chooseStation,
}: Workspace & { overview: boolean }) {
  const [severity, setSeverity] = useState('')
  const [station, setStation] = useState('')
  if (overview && !data.alerts.length && data.stations[0]?.readings)
    return (
      <section className="panel comparison">
        <div className="heading">
          <h2>Regional readings</h2>
          <Link to="/stations">
            All stations <ArrowRight />
          </Link>
        </div>
        {data.stations.map((s) => (
          <button
            key={s.id}
            aria-pressed={data.selected === s.id}
            onClick={() => chooseStation?.(s.id)}
          >
            <span>{s.name}</span>
            <b>{s.readings?.temperature?.toFixed(1) ?? '—'}°C</b>
            <small>{s.readings?.humidity ?? '—'}% RH</small>
          </button>
        ))}
      </section>
    )
  const alerts = overview
    ? data.alerts.slice(0, 3)
    : data.alerts.filter(
        (a) =>
          (!severity || a.severity === severity) &&
          (!station || station === a.station),
      )
  return (
    <section className="panel alerts">
      <div className="heading">
        <h2>{overview ? 'Recent anomalies' : 'Open anomalies'}</h2>
        {overview ? (
          <Link to="/anomalies">
            View all <ArrowRight />
          </Link>
        ) : (
          <>
            <select
              aria-label="Station"
              value={station}
              onChange={(e) => setStation(e.target.value)}
            >
              <option value="">All stations</option>
              {data.stations.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
            <select
              aria-label="Severity"
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
            >
              <option value="">All severities</option>
              {[
                ...new Set(
                  [...data.alerts.map((a) => a.severity), severity].filter(
                    Boolean,
                  ),
                ),
              ].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </>
        )}
      </div>
      {!overview && !alerts.length && (station || severity) ? (
        <p className="empty">
          No matching anomalies.{' '}
          <button
            onClick={() => {
              setSeverity('')
              setStation('')
            }}
          >
            Clear filters
          </button>
        </p>
      ) : (
        <AlertList
          alerts={alerts}
          data={data}
          inspect={inspect}
          expanded={!overview}
        />
      )}
    </section>
  )
}

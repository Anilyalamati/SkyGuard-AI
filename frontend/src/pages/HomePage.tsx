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

function formatLocalIst(lastSeen: string, updatedAt?: string) {
  if (!updatedAt) return { primary: lastSeen, secondary: '' }
  const parsed = Date.parse(updatedAt)
  if (Number.isNaN(parsed)) return { primary: lastSeen, secondary: '' }
  const ist = new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).format(parsed)
  return { primary: `${ist} IST`, secondary: lastSeen }
}

function Stations({
  data,
  inspect,
  chooseStation,
  overview = false,
}: Workspace & { overview?: boolean }) {
  const [query, search] = useState('')
  const [params, setParams] = useSearchParams()
  const requested = params.get('status') || ''
  const statuses = new Set(
    [...data.stations.map((s) => s.status), requested].filter(Boolean),
  )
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
          {rows.map((s) => {
            const stamp = formatLocalIst(s.last_seen, data.updated_at)
            const active = data.selected === s.id
            return (
              <tr
                key={s.id}
                className={active ? 'selected-row' : ''}
                onClick={() => {
                  chooseStation?.(s.id)
                  if (overview) {
                    document
                      .querySelector('.chart')
                      ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                  } else {
                    inspect(s)
                  }
                }}
              >
                <td>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={(e) => {
                      e.stopPropagation()
                      chooseStation?.(s.id)
                      if (overview) {
                        document
                          .querySelector('.chart')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' })
                      } else {
                        inspect(s)
                      }
                    }}
                  >
                    <RadioTower />
                    <span>
                      <strong>{s.name}</strong>
                      <small>
                        {s.id} · {s.lat.toFixed(2)}°N, {s.lng.toFixed(2)}°E
                      </small>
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
                    <div
                      className={'health-track ' + s.status}
                      role="meter"
                      aria-label={s.name + ' health'}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={s.health}
                    >
                      <i style={{ width: `${s.health}%` }} />
                    </div>
                    <b>{s.health}%</b>
                  </div>
                </td>
                <td>{s.anomaly}</td>
                <td className="timestamp-cell">
                  <span>{stamp.primary}</span>
                  {stamp.secondary && <small>{stamp.secondary}</small>}
                </td>
                <td>
                  <button
                    type="button"
                    className="row-inspect"
                    aria-label={`Inspect ${s.name}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      inspect(s)
                    }}
                  >
                    <ChevronRight />
                  </button>
                </td>
              </tr>
            )
          })}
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
  const avgHealth = data.stations.length
    ? Math.round(
        data.stations.reduce((sum, station) => sum + station.health, 0) /
          data.stations.length,
      )
    : 100
  const healthyRatio = Math.round(
    (summary.healthy / Math.max(1, summary.stations)) * 100,
  )
  const attentionCount = Math.max(0, summary.stations - summary.healthy)
  const darkSeg = Math.max(8, Math.round((avgHealth / 100) * 36))
  const yellowSeg = Math.max(
    summary.healthy ? 14 : 3,
    Math.round((summary.healthy / Math.max(1, summary.stations)) * 44),
  )
  const hatchSeg = Math.max(
    attentionCount ? 12 : 4,
    Math.round((attentionCount / Math.max(1, summary.stations)) * 32),
  )
  const outlineSeg = Math.max(4, Math.min(28, summary.anomalies * 6 + 4))

  return (
    <div className="content">
      {overview && (
        <section className="hero">
          <div className="hero-left">
            <div className="hero-summary">
              <div className="eyeline">
                India / {data.cities?.length ?? 1} city networks
              </div>
              <h2>{data.city ?? 'Hyderabad'}</h2>
              <div className="hero-meta">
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
              </div>
            </div>
            <div className="metrics-bento">
              <div className="health-gauge-row">
                <div className="health-gauge-copy">
                  <span>Network health</span>
                  <strong>
                    {summary.healthy}/{summary.stations} healthy
                  </strong>
                  <small>
                    {summary.anomalies === 0
                      ? 'All regional sensors nominal'
                      : `${summary.anomalies} open anomal${summary.anomalies === 1 ? 'y' : 'ies'} active`}
                  </small>
                </div>
                <div
                  className="arc-gauge"
                  role="img"
                  aria-label={`Average station health ${avgHealth}%`}
                >
                  <svg viewBox="0 0 132 76" aria-hidden="true">
                    <path
                      d="M 14 66 A 52 52 0 0 1 118 66"
                      fill="none"
                      stroke="#25292E"
                      strokeWidth="12"
                      strokeLinecap="round"
                    />
                    <path
                      d="M 14 66 A 52 52 0 0 1 118 66"
                      fill="none"
                      stroke="#F4EE22"
                      strokeWidth="12"
                      strokeLinecap="round"
                      pathLength={100}
                      strokeDasharray={`${avgHealth} 100`}
                    />
                  </svg>
                  <b>{avgHealth}%</b>
                </div>
              </div>
              <div className="segmented-wrap">
                <div className="segmented-labels">
                  <span>Stations {summary.stations}</span>
                  <span>Healthy {healthyRatio}%</span>
                  <span>Anomalies {summary.anomalies}</span>
                </div>
                <div className="segmented-pill" aria-hidden="true">
                  <div className="seg-dark" style={{ flex: darkSeg }} />
                  <div className="seg-yellow" style={{ flex: yellowSeg }} />
                  <div className="seg-hatch" style={{ flex: hatchSeg }} />
                  <div className="seg-outline" style={{ flex: outlineSeg }} />
                </div>
              </div>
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
            </div>
          </div>
          {data.cities && (
            <CityMap
              data={data}
              choose={workspace.chooseCity}
              chooseStation={workspace.chooseStation}
            />
          )}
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
      {(overview || page === 'Stations') && (
        <Stations {...workspace} overview={overview} />
      )}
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
            <span className="station-locality">
              {s.name}
              <span className="station-code">{s.id}</span>
            </span>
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

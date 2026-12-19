import { Link } from 'react-router-dom'
import { useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'
import { Thermometer, Gauge, Droplets } from 'lucide-react'
import type { Dashboard } from '../hooks/useDashboard'

const metrics = [
  ['temperature', 'Temperature', '°C', Thermometer],
  ['pressure', 'Pressure', ' hPa', Gauge],
  ['humidity', 'Humidity', '%', Droplets],
] as const

export function Chart({
  data,
  expanded,
}: {
  data: Dashboard
  expanded: boolean
}) {
  const duration = useReducedMotion() ? 0 : 0.35
  const fault = data.investigation?.fault.toLowerCase() ?? ''
  const [active, select] = useState(
    fault.includes('pressure') ? 1 : fault.includes('humidity') ? 2 : 0,
  )
  const [count, range] = useState(24)
  const [hover, focus] = useState<number>()
  const series = data.series.slice(-count)
  const [key, label, unit] = metrics[active]
  const values = series.map((row) => row[key])
  const peers = series.map(
    (row) =>
      (row as typeof row & { nearby?: Partial<typeof data.readings> }).nearby?.[
        key
      ],
  )
  const scale = [
    ...values,
    ...peers.filter((v): v is number => typeof v === 'number'),
  ]
  const step = Math.max(
    1,
    Math.ceil((Math.max(...scale) - Math.min(...scale) + 1) / 4),
  )
  const bottom =
    Math.floor(Math.min(...scale)) -
    Math.floor((step * 4 - Math.max(...scale) + Math.min(...scale)) / 2)
  const x = (i: number) => (i * 100) / Math.max(1, series.length - 1)
  const y = (value: number) => 100 - ((value - bottom) * 25) / step
  const path = values
    .map((v, i) => (i ? 'L' : 'M') + x(i) + ' ' + y(v))
    .join(' ')
  const index = Math.min(hover ?? values.length - 1, values.length - 1)
  const current = series[index]
  const selectedStation = data.stations.find((s) => s.id === data.selected)
  return (
    <section className="panel chart">
      <div className="heading">
        <div className="chart-title">
          <h2>
            Sensor trends{' '}
            {data.selected && (
              <small className="sensor-id">
                {selectedStation
                  ? `${data.selected} · ${selectedStation.name}`
                  : data.selected}
              </small>
            )}
          </h2>
          <p className="chart-subtitle">
            {data.city ?? 'Hyderabad'}
            {selectedStation ? ` · ${selectedStation.name}` : ''} ·{' '}
            {series.length} samples · UTC
          </p>
        </div>
        {!expanded && <Link to="/telemetry">Compare</Link>}
        <select
          aria-label="Time range"
          value={count}
          onChange={(e) => {
            range(Number(e.target.value))
            focus(undefined)
          }}
        >
          {[24, 12, 6].map((n) => (
            <option key={n} value={n}>
              {n} samples
            </option>
          ))}
        </select>
      </div>
      <div className="metrics">
        {metrics.map(([metric, name, suffix, Icon], i) => (
          <button
            key={metric}
            aria-pressed={active === i}
            onClick={() => select(i)}
          >
            <span>
              <Icon />
              {name}
            </span>
            <strong className="reading" key={data.readings[metric]}>
              {data.readings[metric]}
              <small>{suffix}</small>
            </strong>
            {active === i && (
              <motion.i layoutId="reading" transition={{ duration: 0.2 }} />
            )}
          </button>
        ))}
      </div>
      {current ? (
        <div
          className="plot"
          role="slider"
          tabIndex={0}
          aria-label={label + ' trend in UTC'}
          aria-valuemin={0}
          aria-valuemax={values.length - 1}
          aria-valuenow={index}
          aria-valuetext={current.time + ' UTC, ' + values[index] + unit}
          onFocus={() => focus(index)}
          onBlur={() => focus(undefined)}
          onKeyDown={(e) => {
            const positions: Record<string, number> = {
              ArrowLeft: index - 1,
              ArrowDown: index - 1,
              ArrowRight: index + 1,
              ArrowUp: index + 1,
              Home: 0,
              End: values.length - 1,
            }
            if (Object.hasOwn(positions, e.key)) {
              e.preventDefault()
              focus(Math.max(0, Math.min(values.length - 1, positions[e.key])))
            }
          }}
          onPointerMove={(e) => {
            const box = e.currentTarget.getBoundingClientRect()
            focus(
              Math.round(
                Math.min(1, Math.max(0, (e.clientX - box.left) / box.width)) *
                  (values.length - 1),
              ),
            )
          }}
          onPointerLeave={() => focus(undefined)}
        >
          {[0, 1, 2, 3, 4].map((i) => (
            <div className="gridline" style={{ bottom: i * 25 + '%' }} key={i}>
              <span>{bottom + i * step}</span>
            </div>
          ))}
          <svg
            key={key + series.length}
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            <defs>
              <linearGradient id="fill" x2="0" y2="1">
                <stop stopColor="currentColor" stopOpacity=".16" />
                <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
              </linearGradient>
            </defs>
            <motion.path
              initial={{ opacity: 0 }}
              animate={{ opacity: 1, d: path + ' L100 100 L0 100 Z' }}
              transition={{ duration }}
              fill="url(#fill)"
            />
            <motion.path
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1, d: path }}
              transition={{ duration }}
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              vectorEffect="non-scaling-stroke"
            />
            <path
              d={peers
                .map((v, i) =>
                  v == null
                    ? ''
                    : (peers[i - 1] == null ? 'M' : 'L') + x(i) + ' ' + y(v),
                )
                .join(' ')}
              fill="none"
              stroke="#68737B"
              strokeWidth="2"
              strokeDasharray="5 4"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          {series.map(
            (p, i) =>
              (i % Math.ceil(series.length / 4) === 0 ||
                i === series.length - 1) && (
                <time key={p.time} style={{ left: x(i) + '%' }}>
                  {p.time}
                </time>
              ),
          )}
          <motion.i
            key={
              key +
              ':' +
              series.length +
              (hover === undefined ? 'latest' : 'cursor')
            }
            className="point"
            initial={false}
            transition={{ duration: hover === undefined ? duration : 0 }}
            animate={{ left: x(index) + '%', top: y(values[index]) + '%' }}
          />
          {hover !== undefined && (
            <output
              style={{ left: Math.min(85, Math.max(15, x(index))) + '%' }}
            >
              {current.time} · {values[index]}
              {unit}
            </output>
          )}
        </div>
      ) : (
        <p className="empty">No readings available</p>
      )}
      {data.selected && (
        <div className="legend">
          <span>
            {data.selected} · {selectedStation?.name ?? data.selected} ·{' '}
            {values[index]}
            {unit}
          </span>
          {peers[index] != null && (
            <span>
              Nearby median · {peers[index]}
              {unit}
            </span>
          )}
          <small>UTC</small>
        </div>
      )}
      {expanded && series.length > 0 && (
        <table className="readings">
          <caption>
            Network readings <span>Updated {data.updated_at}</span>
          </caption>
          <thead>
            <tr>
              <th>UTC</th>
              {metrics.map(([metric, name, suffix]) => (
                <th key={metric} className={key === metric ? 'selected' : ''}>
                  <span>{name}</span> {suffix}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {series.toReversed().map((point, i) => (
              <tr
                key={point.time}
                className={hover === series.length - 1 - i ? 'highlight' : ''}
                onPointerEnter={() => focus(series.length - 1 - i)}
                onPointerLeave={() => focus(undefined)}
              >
                <td>{point.time}</td>
                {metrics.map(([metric]) => (
                  <td key={metric} className={key === metric ? 'selected' : ''}>
                    {point[metric]}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

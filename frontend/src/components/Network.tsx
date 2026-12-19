import { useEffect, useRef, useState, useLayoutEffect } from 'react'
import { animate, cubicBezier, useReducedMotion } from 'framer-motion'
import { Download, MapPin, ScanLine, SlidersHorizontal } from 'lucide-react'
import type { Dashboard } from '../hooks/useDashboard'
import land from '../assets/land.json'

// Count-only adaptation of David Haz's React Bits CountUp. See /react-bits-license.txt.
export function CountUp({ to }: { to: number }) {
  const textRef = useRef<HTMLSpanElement>(null)
  const reduced = useReducedMotion()
  useEffect(() => {
    if (reduced) return
    const controls = animate(0, to, {
      duration: 0.85,
      ease: cubicBezier(0.33, 1, 0.68, 1),
      onUpdate(value) {
        if (textRef.current)
          textRef.current.textContent = String(Math.round(value))
      },
    })
    return () => controls.stop()
  }, [to, reduced])
  return <span ref={textRef}>{to}</span>
}

type Filters = { city: string; scenario: string; station: string }
const scenarios = {
  auto: 'Auto · live data',
  mixed: 'Mixed faults',
  normal: 'Normal conditions',
  spike: 'Temperature spike',
  drift: 'Pressure drift',
  frozen: 'Frozen humidity',
  dropout: 'Signal dropout',
  storm: 'Regional storm',
}

function download(data: Dashboard) {
  const file = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  })
  const anchor = document.createElement('a')
  anchor.href = URL.createObjectURL(file)
  anchor.download =
    ['SkyGuard', data.city, data.selected, data.scenario].join('-') + '.json'
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(anchor.href), 1000)
}

export function NetworkControls({
  data,
  filters,
  update,
}: {
  data: Dashboard
  filters: Filters
  update: (filters: Filters) => void
}) {
  if (!data.cities) return null
  return (
    <div className="network-controls">
      <label>
        <MapPin />
        <select
          aria-label="City"
          value={filters.city}
          onChange={(e) =>
            update({ ...filters, city: e.target.value, station: '' })
          }
        >
          {data.cities.map((c) => (
            <option key={c.name}>{c.name}</option>
          ))}
        </select>
      </label>
      <label>
        <SlidersHorizontal />
        <select
          aria-label="Scenario"
          value={filters.scenario}
          onChange={(e) =>
            update({ ...filters, scenario: e.target.value, station: '' })
          }
        >
          {Object.entries(scenarios).map(([key, name]) => (
            <option key={key} value={key}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <label>
        <ScanLine />
        <select
          aria-label="Investigate station"
          value={filters.station}
          onChange={(e) => update({ ...filters, station: e.target.value })}
        >
          <option value="">Priority station</option>
          {data.stations.map((s) => (
            <option key={s.id} value={s.id}>
              {s.id} · {s.name}
            </option>
          ))}
        </select>
      </label>
      <button onClick={() => download(data)}>
        <Download />
        Export report
      </button>
    </div>
  )
}

// Rasterised from Natural Earth 1:110m land via world-atlas. Each cell spans 0.4°.
export function CityMap({
  data,
  choose,
}: {
  data: Dashboard
  choose?: (city: string) => void
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const { lat, lng } = data.cities?.find((c) => c.name === data.city) ?? {}
  useLayoutEffect(() => {
    const box = viewport.current
    if (!box || lat == null || lng == null) return
    box.scrollTo({
      left: box.clientWidth * ((zoom * (lng - 54)) / 52 - 0.5),
      top: box.clientHeight * ((zoom * (39 - lat)) / 34.4 - 0.5),
    })
  }, [zoom, lat, lng])
  useEffect(() => {
    const ctx = canvas.current?.getContext('2d')
    if (!ctx) return
    ctx.clearRect(0, 0, 1300, 860)
    land.forEach((row, y) =>
      [...row].forEach((pixel, x) => {
        if (pixel === '0') return
        ctx.fillStyle =
          'rgba(99,215,212,' +
          (0.32 + 0.26 * Math.sin(x * 0.07 + y * 0.035) ** 2) +
          ')'
        ctx.beginPath()
        ctx.arc(x * 10, y * 10, 2.45, 0, Math.PI * 2)
        ctx.fill()
      }),
    )
  }, [])
  return (
    <div className="city-map" aria-label="City networks">
      <div
        className="map-window"
        ref={viewport}
        onPointerDown={(e) => {
          if (
            zoom === 1 ||
            e.pointerType !== 'mouse' ||
            e.target !== canvas.current
          )
            return
          e.currentTarget.setPointerCapture(e.pointerId)
          drag.current = {
            x: e.clientX + e.currentTarget.scrollLeft,
            y: e.clientY + e.currentTarget.scrollTop,
          }
        }}
        onPointerMove={(e) => {
          if (drag.current)
            e.currentTarget.scrollTo(
              drag.current.x - e.clientX,
              drag.current.y - e.clientY,
            )
        }}
        onLostPointerCapture={() => {
          drag.current = null
        }}
      >
        <div
          style={{
            position: 'relative',
            width: zoom * 100 + '%',
            height: zoom * 100 + '%',
          }}
        >
          <canvas width="1300" height="860" ref={canvas} aria-hidden="true" />
          {data.cities?.map((c) => (
            <button
              key={c.name}
              aria-label={'Select ' + c.name}
              title={c.name}
              aria-pressed={data.city === c.name}
              onClick={() => choose?.(c.name)}
              style={{
                left: ((c.lng - 54) / 52) * 100 + '%',
                top: ((39 - c.lat) / 34.4) * 100 + '%',
              }}
            >
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="zoom-tools">
        <button
          aria-label="Zoom in"
          disabled={zoom >= 4}
          onClick={() => setZoom(zoom + 0.5)}
        >
          +
        </button>
        <button aria-label="Reset zoom" onClick={() => setZoom(1)}>
          {zoom}×
        </button>
        <button
          aria-label="Zoom out"
          disabled={zoom <= 1}
          onClick={() => setZoom(zoom - 0.5)}
        >
          −
        </button>
      </div>
    </div>
  )
}

export function Diagnosis({ data }: { data: Dashboard }) {
  const inv = data.investigation
  const model = data.evidence
  if (!inv) return null
  return (
    <section className="panel diagnostic">
      <div>
        <div className="eyeline">
          {inv.station} / {inv.classification}
        </div>
        <h2>{inv.fault}</h2>
        <p>{inv.reason}</p>
        <strong>{inv.maintenance}</strong>
        {!!data.imputed?.length && (
          <p>
            Estimated channels ·{' '}
            {data.imputed.map((i) => i.channel + ' ' + i.time).join(', ')}
          </p>
        )}
      </div>
      {inv.severity > 0 && (
        <div>
          <h3>Signal contributions</h3>
          {inv.contributions.map((c) => (
            <div className="signal" key={c.label}>
              <span>{c.label}</span>
              <meter min={0} max={100} value={Math.abs(c.value)} />
              {c.value}%
            </div>
          ))}
        </div>
      )}
      <div className="scores">
        <span>
          Severity <b>{inv.severity}/100</b>
        </span>
        <span>
          Rule confidence <b>{inv.confidence ? inv.confidence + '%' : '—'}</b>
        </span>
      </div>
      {model && (
        <div className="model">
          <div>
            <h3>Nearest-neighbour anomaly score</h3>
            <b>{model.score} / 100</b>
            <p>Compared with {model.reference_size} simulated normal windows</p>
          </div>
          <div>
            <h3>
              Shapley contributions · points above baseline {model.baseline}
            </h3>
            {Object.entries(model.effects).map(([name, v]) => (
              <div className="effect" key={name}>
                <span>{name}</span>
                <div>
                  <i style={{ width: Math.min(100, Math.abs(v)) + '%' }} />
                </div>
                <b>
                  {v > 0 ? '+' : ''}
                  {v}
                </b>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}

import { useEffect, useMemo, useRef, useState, useLayoutEffect } from 'react'
import { animate, cubicBezier, useReducedMotion } from 'framer-motion'
import { Download, MapPin, ScanLine, SlidersHorizontal } from 'lucide-react'
import { geoMercator, geoPath, type GeoPermissibleObjects } from 'd3-geo'
import type { Dashboard } from '../hooks/useDashboard'
import india from '../assets/india.json'

const indiaGeo = india as GeoPermissibleObjects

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
              {s.name} ({s.id})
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

// GeoJSON India silhouette projected via d3-geo Mercator on a matte dotted grid.
export function CityMap({
  data,
  choose,
  chooseStation,
  weather = false,
}: {
  data: Pick<Dashboard, 'city' | 'cities' | 'selected'> & {
    stations: Pick<
      Dashboard['stations'][number],
      'id' | 'name' | 'lat' | 'lng'
    >[]
  }
  choose?: (city: string) => void
  chooseStation?: (station: string) => void
  weather?: boolean
}) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const [box, setBox] = useState({ width: 620, height: 430 })
  const drag = useRef<{ x: number; y: number } | null>(null)
  const { lat, lng } = data.cities?.find((c) => c.name === data.city) ?? {}

  useLayoutEffect(() => {
    const el = viewport.current
    if (!el) return
    const sync = () => {
      if (el.clientWidth > 0 && el.clientHeight > 0) {
        setBox({ width: el.clientWidth, height: el.clientHeight })
      }
    }
    sync()
    const observer = new ResizeObserver(sync)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const stageW = Math.round(box.width * zoom)
  const stageH = Math.round(box.height * zoom)

  const localView = weather && zoom > 1 && data.stations.length > 0
  const projection = useMemo(() => {
    if (localView && lat != null && lng != null) {
      // Zoom to the surrounding 50 km without displacing station coordinates.
      const dx = 0.5 / Math.cos((lat * Math.PI) / 180)
      return geoMercator().fitExtent(
        [
          [40, 40],
          [stageW - 70, stageH - 40],
        ],
        {
          type: 'MultiPoint',
          coordinates: [
            [lng - dx, lat - 0.5],
            [lng + dx, lat + 0.5],
          ],
        },
      )
    }
    return geoMercator().fitExtent(
      [
        [22 * zoom, 16 * zoom],
        [Math.max(80, stageW - 64 * zoom), Math.max(80, stageH - 20 * zoom)],
      ],
      indiaGeo,
    )
  }, [stageW, stageH, zoom, localView, lat, lng])

  const activePoint = useMemo(
    () => (lat != null && lng != null ? projection([lng, lat]) : null),
    [projection, lat, lng],
  )

  const stationPoints = useMemo(() => {
    if (!activePoint || (!weather && zoom < 1.5)) return []
    if (weather)
      return data.stations.map((station) => {
        const [x, y] = projection([station.lng, station.lat])!
        return { station, x, y }
      })
    const raw = data.stations.map((s) => {
      const p = projection([s.lng, s.lat]) ?? activePoint
      return {
        station: s,
        dx: p[0] - activePoint[0],
        dy: p[1] - activePoint[1],
      }
    })
    const maxR = Math.max(1, ...raw.map((r) => Math.hypot(r.dx, r.dy)))
    const scale = Math.max(1, (26 + zoom * 10) / maxR)
    return raw.map(({ station, dx, dy }) => ({
      station,
      x: activePoint[0] + dx * scale,
      y: activePoint[1] + dy * scale,
    }))
  }, [zoom, activePoint, data.stations, projection, weather])

  useLayoutEffect(() => {
    const boxEl = viewport.current
    if (!boxEl || !activePoint) return
    boxEl.scrollTo({
      left: Math.max(0, activePoint[0] - boxEl.clientWidth / 2),
      top: Math.max(0, activePoint[1] - boxEl.clientHeight / 2),
    })
  }, [zoom, activePoint])

  useEffect(() => {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx || stageW < 10 || stageH < 10) return

    const dpr = Math.min(
      2,
      window.devicePixelRatio || 1,
      4096 / Math.max(stageW, stageH),
    )
    el.width = Math.round(stageW * dpr)
    el.height = Math.round(stageH * dpr)
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, stageW, stageH)

    const mask = document.createElement('canvas')
    mask.width = stageW
    mask.height = stageH
    const mctx = mask.getContext('2d')
    if (!mctx) return
    mctx.fillStyle = '#000'
    mctx.beginPath()
    geoPath(projection, mctx)(indiaGeo)
    mctx.fill()

    const pixels = mctx.getImageData(0, 0, stageW, stageH).data
    const step = zoom >= 2 ? 7 : 6
    const activeRadius = 28 * Math.sqrt(zoom)
    for (let y = Math.floor(step / 2); y < stageH; y += step) {
      for (let x = Math.floor(step / 2); x < stageW; x += step) {
        if (pixels[(y * stageW + x) * 4 + 3] < 128) {
          ctx.fillStyle = 'rgba(201, 209, 214, 0.13)'
          ctx.beginPath()
          ctx.arc(x, y, 1.15, 0, Math.PI * 2)
          ctx.fill()
          continue
        }
        const nearActive =
          activePoint != null &&
          Math.hypot(x - activePoint[0], y - activePoint[1]) <= activeRadius
        ctx.fillStyle = nearActive ? '#1E2226' : 'rgba(201, 209, 214, 0.92)'
        ctx.beginPath()
        ctx.arc(x, y, nearActive ? 2.45 : 2.1, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    if (!weather && activePoint && stationPoints.length > 0) {
      ctx.strokeStyle = 'rgba(244, 238, 34, 0.55)'
      ctx.lineWidth = 1.4
      ctx.setLineDash([3, 3])
      for (const sp of stationPoints) {
        ctx.beginPath()
        ctx.moveTo(activePoint[0], activePoint[1])
        ctx.lineTo(sp.x, sp.y)
        ctx.stroke()
      }
      ctx.setLineDash([])
    }
  }, [stageW, stageH, zoom, projection, activePoint, stationPoints, weather])

  return (
    <div
      className={weather ? 'city-map weather-map' : 'city-map'}
      role="group"
      aria-label={weather ? 'India locations' : 'Demo city networks'}
    >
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
            width: stageW + 'px',
            height: stageH + 'px',
          }}
        >
          <canvas
            ref={canvas}
            style={{ width: stageW + 'px', height: stageH + 'px' }}
            aria-hidden="true"
          />
          {data.cities?.map((c) => {
            if (localView && c.name !== data.city) return null
            const point = projection([c.lng, c.lat])
            if (!point) return null
            const expandedCity = !weather && zoom >= 1.5 && data.city === c.name
            return (
              <button
                key={c.name}
                className={expandedCity ? 'city-pin expanded' : 'city-pin'}
                aria-label={'Select ' + c.name}
                title={c.state ? `${c.name}, ${c.state}` : c.name}
                data-count={weather ? undefined : data.stations.length}
                data-flip={weather && point[0] > stageW * 0.55}
                aria-pressed={data.city === c.name}
                onClick={() => choose?.(c.name)}
                style={{
                  left: point[0] + 'px',
                  top: point[1] + 'px',
                }}
              >
                <span>{c.name}</span>
              </button>
            )
          })}
          {stationPoints.map(({ station: s, x, y }) => (
            <button
              key={s.id}
              className="station-pin"
              aria-label={`${s.name} · ${s.id}`}
              title={`${s.name} · ${s.id}`}
              aria-pressed={data.selected === s.id}
              onClick={() => chooseStation?.(s.id)}
              style={{
                left: x + 'px',
                top: y + 'px',
              }}
            >
              <span>
                {s.name} · {s.id}
              </span>
            </button>
          ))}
        </div>
      </div>
      <div className="map-corner-pill">
        {weather ? (
          data.stations.length ? (
            '● Location · ■ Station'
          ) : (
            'Location pins'
          )
        ) : (
          <>
            {data.city ?? 'Hyderabad'} ·{' '}
            <b>{data.stations.length} demo stations</b>
          </>
        )}
        {!weather && data.selected && (
          <>
            {' · '}
            {data.stations.find((s) => s.id === data.selected)?.name ??
              data.selected}{' '}
            ({data.selected})
          </>
        )}
      </div>
      <div className="zoom-tools">
        <button
          aria-label="Zoom in"
          disabled={zoom >= 4}
          onClick={() => setZoom(zoom + 0.5)}
        >
          +
        </button>
        <button aria-label={zoom + '× · Reset zoom'} onClick={() => setZoom(1)}>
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
          {data.city ? `${inv.station}, ${data.city}` : inv.station} /{' '}
          {inv.classification}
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
              <div className="health-track" aria-hidden="true">
                <i style={{ width: `${Math.min(100, Math.abs(c.value))}%` }} />
              </div>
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
          Heuristic confidence estimate{' '}
          <b>{inv.confidence ? inv.confidence + '/100' : '—'}</b>
        </span>
      </div>
      {model && (
        <div className="model">
          <div>
            <h3>
              {inv.severity === 0
                ? 'Normality similarity score'
                : 'Nearest-neighbour anomaly score'}
            </h3>
            <b>
              {inv.severity === 0
                ? `${(100 - model.score).toFixed(1)} / 100`
                : `${model.score} / 100`}
            </b>
            <p>
              {inv.severity === 0 ? `Anomaly index ${model.score}/100 · ` : ''}
              Compared with {model.reference_size} simulated normal windows
            </p>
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

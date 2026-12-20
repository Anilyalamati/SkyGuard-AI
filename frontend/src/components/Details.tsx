import { Link } from 'react-router-dom'
import { useEffect, useRef } from 'react'
import {
  ChevronRight,
  Droplets,
  Gauge,
  Thermometer,
  TriangleAlert,
  Wrench,
  X,
} from 'lucide-react'
import {
  AnimatePresence,
  motion,
  useIsPresent,
  useReducedMotion,
} from 'framer-motion'
import type { Alert, Station } from '../hooks/useDashboard'
import type { Workspace } from '../layouts/AppLayout'

export function AlertList({
  alerts,
  expanded = false,
  data,
  inspect,
}: Workspace & { alerts: Alert[]; expanded?: boolean }) {
  if (!alerts.length) return <p className="empty">No open anomalies</p>
  return (
    <div className="list">
      {alerts.map((a) => {
        const station = data.stations.find((s) => s.id === a.station)
        const Icon = /temperature/i.test(a.title)
          ? Thermometer
          : /humidity/i.test(a.title)
            ? Droplets
            : /pressure/i.test(a.title)
              ? Gauge
              : TriangleAlert
        return (
          <button key={a.station + a.time + a.title} onClick={() => inspect(a)}>
            <span className={'symbol ' + a.severity} title={a.severity}>
              <Icon />
            </span>
            <span>
              <strong>{a.title}</strong>
              <small>
                {station?.name ?? a.station} · {a.time}
              </small>
            </span>
            {expanded && <span className="classification">{a.type}</span>}
            {expanded && (
              <span className={'status ' + a.severity}>{a.severity}</span>
            )}
            <ChevronRight />
          </button>
        )
      })}
    </div>
  )
}

type Props = Workspace & {
  detail: Station | Alert | 'alerts' | null
  close: () => void
}

function Window({ detail, data, close, inspect, chooseStation }: Props) {
  const present = useIsPresent()
  const reduced = useReducedMotion()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const dialog = ref.current!
    dialog.showModal()
    return () => dialog.close()
  }, [])
  useEffect(() => {
    ref.current?.querySelector('button')?.focus()
  }, [detail])
  if (!detail) return null
  const station = detail !== 'alerts' && 'id' in detail ? detail : null
  const alert = detail !== 'alerts' && 'title' in detail ? detail : null
  const inv = data.investigation
  const location = data.stations.find((s) => s.id === alert?.station)
  return (
    <motion.dialog
      ref={ref}
      data-closing={!present}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
      aria-labelledby="dialog-title"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: 8 }}
      transition={{ duration: reduced ? 0 : 0.2, ease: 'easeOut' }}
    >
      <article key={station?.id ?? alert?.title ?? 'notifications'}>
        <div className="heading">
          <h2 id="dialog-title">
            {station?.name ?? alert?.title ?? 'Notifications'}
          </h2>
          <button aria-label="Close" onClick={close}>
            <X />
          </button>
        </div>
        {station && (
          <>
            <p>
              {station.id} · {station.lat}° N, {station.lng}° E
            </p>
            <p>
              <span className={'status ' + station.status}>
                {station.status}
              </span>{' '}
              · {station.health}% health · Last seen {station.last_seen}
            </p>
            {station.anomaly !== '—' && <h3>{station.anomaly}</h3>}
          </>
        )}
        {alert ? (
          <>
            <p>
              {location?.name}{' '}
              <span className={'status ' + alert.severity}>
                {alert.severity}
              </span>{' '}
              · {alert.station} · {alert.time}
            </p>
            <p>{alert.detail}</p>
            {location && (
              <button className="drill" onClick={() => inspect(location)}>
                View station health <ChevronRight />
              </button>
            )}
            {inv?.station.split(' ')[0] === alert.station ? (
              <>
                <h3>{inv.classification}</h3>
                <p>{inv.reason}</p>
                <strong>
                  Demo severity {inv.severity}/100 · Heuristic confidence
                  estimate {inv.confidence}/100
                </strong>
                <h3>Signal contributions</h3>
                {inv.contributions.map((c) => (
                  <div className="bar" key={c.label}>
                    {c.label}
                    <div>
                      <i
                        style={{
                          width: Math.abs(c.value) + '%',
                          background: c.value < 0 ? '#E2F3D5' : '#F4EE22',
                        }}
                      />
                    </div>
                    {c.value > 0 ? '+' : ''}
                    {c.value}%
                  </div>
                ))}
                <div className="maintenance">
                  <Wrench />
                  {inv.maintenance}
                </div>
              </>
            ) : (
              <h3>{alert.type}</h3>
            )}
            <Link
              className="drill"
              to="/telemetry"
              onClick={() => {
                chooseStation?.(alert.station)
                close()
              }}
            >
              Investigate {alert.station} <ChevronRight />
            </Link>
          </>
        ) : (
          <AlertList
            alerts={data.alerts.filter(
              (a) => !station || station.id === a.station,
            )}
            data={data}
            inspect={inspect}
          />
        )}
      </article>
    </motion.dialog>
  )
}

export function Details(props: Props) {
  return (
    <AnimatePresence>{props.detail && <Window {...props} />}</AnimatePresence>
  )
}

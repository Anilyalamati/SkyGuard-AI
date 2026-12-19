import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  Activity,
  Bell,
  CloudSun,
  LayoutDashboard,
  Menu,
  PanelLeft,
  RadioTower,
  RefreshCw,
  TriangleAlert,
  X,
} from 'lucide-react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { useDashboard, type Alert, type Station } from '../hooks/useDashboard'
import { Details } from '../components/Details'

const items = [
  ['Overview', '/', LayoutDashboard],
  ['Stations', '/stations', RadioTower],
  ['Telemetry', '/telemetry', Activity],
  ['Anomalies', '/anomalies', TriangleAlert],
] as const

export type Workspace = {
  data: NonNullable<ReturnType<typeof useDashboard>['data']>
  inspect: (item: Station | Alert) => void
}

export function AppLayout() {
  const reduced = useReducedMotion()
  const { pathname } = useLocation()
  const { data, source, loading, refresh, notice } = useDashboard()
  const [collapsed, collapse] = useState(false)
  const [open, showMenu] = useState(false)
  const [detail, inspect] = useState<Station | Alert | 'alerts' | null>(null)
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 961px)')
    const resetMenu = () => showMenu(false)
    desktop.addEventListener('change', resetMenu)
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') showMenu(false)
    }
    window.addEventListener('keydown', close)
    return () => {
      window.removeEventListener('keydown', close)
      desktop.removeEventListener('change', resetMenu)
    }
  }, [])
  return (
    <div
      className={
        'shell' + (collapsed ? ' compact' : '') + (open ? ' open' : '')
      }
    >
      <AnimatePresence>
        {open && (
          <motion.button
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: reduced ? 0 : 0.22 }}
            className="shade"
            aria-label="Close navigation"
            onClick={() => showMenu(false)}
          />
        )}
      </AnimatePresence>
      <aside id="sidebar">
        <div className="brand">
          <CloudSun size={34} />
          <span>SkyGuard</span>
          <button
            className="mobile"
            aria-label="Close menu"
            onClick={() => showMenu(false)}
          >
            <X />
          </button>
        </div>
        <nav aria-label="Workspace">
          {items.map(([label, path, Icon]) => (
            <NavLink
              key={path}
              title={label}
              aria-label={label}
              to={path}
              onClick={() => showMenu(false)}
            >
              {pathname === path && (
                <motion.i layoutId="selected" transition={{ duration: 0.22 }} />
              )}
              <Icon />
              <span>{label}</span>
              {path === '/anomalies' && !!data?.summary.anomalies && (
                <b>{data.summary.anomalies}</b>
              )}
            </NavLink>
          ))}
        </nav>
        <button
          className="collapse"
          aria-expanded={!collapsed}
          onClick={() => collapse(!collapsed)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          <PanelLeft />
          <span>Collapse sidebar</span>
        </button>
      </aside>
      <main inert={open}>
        <header>
          <button
            className="mobile"
            aria-controls="sidebar"
            aria-expanded={open}
            aria-label="Open navigation"
            onClick={() => showMenu(true)}
          >
            <Menu />
          </button>
          <h1>
            {items.find((item) => item[1] === pathname)?.[0] ?? 'SkyGuard'}
          </h1>
          <div className="source" title={data?.updated_at}>
            <i className={source === 'Connected' ? 'Healthy' : ''} />
            {source}
          </div>
          <button
            aria-label="Refresh dashboard"
            disabled={loading}
            onClick={() => refresh(true)}
          >
            <RefreshCw className={loading ? 'spin' : ''} />
          </button>
          <button
            disabled={!data}
            aria-label="Notifications"
            onClick={() => inspect('alerts')}
          >
            <Bell />
            {!!data?.alerts.length && <i />}
          </button>
        </header>
        {data && source !== 'Connected' && (
          <div className="offline" role="status">
            <span>
              {source === 'Demo snapshot'
                ? 'API unavailable. Using demo data.'
                : 'Connection lost. Showing the last update.'}{' '}
              Automatic retry every 30 seconds.
            </span>
            <button disabled={loading} onClick={() => refresh(true)}>
              {loading ? 'Connecting...' : 'Retry now'}
            </button>
          </div>
        )}
        {data ? (
          <motion.div
            key={pathname}
            initial={reduced ? false : { opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.32, ease: 'easeOut' }}
          >
            <Outlet context={{ data, inspect }} />
          </motion.div>
        ) : (
          <div
            className="content skeleton"
            role="status"
            aria-label="Loading station data"
          >
            {pathname === '/' && <div className="placeholder banner" />}
            <div className={pathname === '/' ? 'pair' : 'single'}>
              <div className="placeholder">
                <i />
                <i />
                <i />
                <i />
              </div>
              {pathname === '/' && (
                <div className="placeholder">
                  <i />
                  <i />
                  <i />
                  <i />
                </div>
              )}
            </div>
            <div className="placeholder">
              <i />
              <i />
              <i />
            </div>
          </div>
        )}
        <AnimatePresence>
          {notice && (
            <motion.div
              key={notice}
              role="status"
              className="toast"
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 4 }}
              transition={{ duration: reduced ? 0 : 0.18 }}
            >
              {notice}
            </motion.div>
          )}
        </AnimatePresence>
      </main>
      {data && (
        <Details
          detail={detail}
          data={data}
          close={() => inspect(null)}
          inspect={inspect}
        />
      )}
    </div>
  )
}
